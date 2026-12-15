import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LogIn,
  LogOut,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickEntrySheet } from './components/QuickEntrySheet';
import { RecordsTable, SortDirection, SortField } from './components/RecordsTable';
import { StandardsGuideView } from './components/StandardsGuideView';
import { auth, googleProvider } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  createInspection,
  deleteInspection,
  resetAllJumlahRodToZero,
  seedSampleInspections,
  subscribeInspections,
  updateInspection,
} from './services/inspectionsService';
import {
  ConnectionStatus,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  STANDAR_OHM,
  SyncMetadata,
  compareInspectionRecords,
  extractGroupCode,
  formatKendalaDisplay,
  getRecordMetrics,
  matchesGroupOrLokasiFilter,
  normalizeSearchText,
} from './types/grounding';
import { exportRecordsToExcel } from './utils/exportExcel';
import { exportRecordsToPdf } from './utils/exportPdf';

type ActiveTab = 'rekap' | 'analitik' | 'laporan' | 'panduan';
type StatusFilter = 'semua' | ConnectionStatus;
type ComplianceFilter = 'semua' | 'memenuhi' | 'melebihi' | 'belum_diukur';
type KendalaFilter = 'semua' | IssueCategory;
type GroupFilter = string;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [authErrorCode, setAuthErrorCode] = useState<string>('');
  const [copiedDomain, setCopiedDomain] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);

  const [records, setRecords] = useState<GroundingRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);
  const [syncMeta, setSyncMeta] = useState<SyncMetadata>({
    fromCache: false,
    hasPendingWrites: false,
    pendingCount: 0,
  });

  const isOnline = useOnlineStatus();
  const wasPendingRef = useRef<boolean>(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('rekap');
  const [isSheetOpen, setIsSheetOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<GroundingRecord | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // Filter & Sort states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [complianceFilter, setComplianceFilter] = useState<ComplianceFilter>('semua');
  const [kendalaFilter, setKendalaFilter] = useState<KendalaFilter>('semua');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('semua');
  const [sortField, setSortField] = useState<SortField>('kodeJembatan');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const [toastMessage, setToastMessage] = useState<string>('');

  // Throw Firestore errors to ErrorBoundary cleanly
  if (firestoreError) {
    throw firestoreError;
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setRecords([]);
        setLoadingRecords(false);
        setSyncMeta({ fromCache: false, hasPendingWrites: false, pendingCount: 0 });
        wasPendingRef.current = false;
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoadingRecords(true);
    const unsubscribe = subscribeInspections(
      user.uid,
      (items, meta) => {
        setRecords(items);
        setSyncMeta(meta);
        setLoadingRecords(false);

        if (wasPendingRef.current && !meta.hasPendingWrites && !meta.fromCache) {
          setToastMessage('Sinkronisasi otomatis selesai — seluruh data tersimpan ke database.');
        }
        wasPendingRef.current = meta.hasPendingWrites;
      },
      (err) => {
        setLoadingRecords(false);
        setFirestoreError(err);
      },
    );
    return unsubscribe;
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const handleSignIn = async () => {
    setAuthError('');
    setAuthErrorCode('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      setAuthErrorCode(code);

      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Domain "${window.location.hostname}" belum diizinkan di Firebase Authentication.`,
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Pop-up login diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.',
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Jendela login ditutup sebelum selesai. Silakan coba lagi.');
      } else {
        const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleCopyHostname = async () => {
    try {
      await navigator.clipboard.writeText(window.location.hostname);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsSheetOpen(false);
    setEditingRecord(null);
  };

  const groupLokasiOptions = useMemo(() => {
    const groupCounts = new Map<string, number>([
      ['G1', 0],
      ['G2', 0],
      ['G3', 0],
      ['G5', 0],
    ]);
    const otherLokasiSet = new Set<string>();
    let noGroupCount = 0;

    records.forEach((rec) => {
      const grp = extractGroupCode(rec.lokasi);
      if (grp) {
        groupCounts.set(grp, (groupCounts.get(grp) ?? 0) + 1);
      } else {
        noGroupCount += 1;
        const prefix = rec.lokasi.split('·')[0]?.trim();
        if (prefix) {
          otherLokasiSet.add(prefix);
        }
      }
    });

    const groups = Array.from(groupCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([code, count]) => ({ code, count }));

    const locations = Array.from(otherLokasiSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
    );

    return { groups, locations, noGroupCount };
  }, [records]);

  // Filtered + Sorted records
  const filteredRecords = useMemo(() => {
    const qRaw = searchQuery.trim().toLowerCase();
    const qCompact = normalizeSearchText(searchQuery);

    const filtered = records.filter((rec) => {
      if (statusFilter !== 'semua' && rec.status !== statusFilter) {
        return false;
      }

      if (kendalaFilter !== 'semua') {
        if (rec.status !== ConnectionStatus.DISCONNECTED || rec.kendala !== kendalaFilter) {
          return false;
        }
      }

      if (groupFilter !== 'semua') {
        if (!matchesGroupOrLokasiFilter(rec.lokasi, groupFilter)) {
          return false;
        }
      }

      if (complianceFilter !== 'semua') {
        const { compliance } = getRecordMetrics(rec);
        if (compliance !== complianceFilter) {
          return false;
        }
      }

      if (qCompact) {
        const kendalaText = formatKendalaDisplay(rec);
        const fields = [rec.kodeJembatan, rec.lokasi, rec.catatan, kendalaText];
        const match = fields.some(
          (field) =>
            field.toLowerCase().includes(qRaw) ||
            normalizeSearchText(field).includes(qCompact),
        );
        if (!match) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'kodeJembatan') {
        return compareInspectionRecords(a, b) * dir;
      }
      if (sortField === 'bentang') {
        const diff = a.bentang - b.bentang;
        return diff !== 0 ? diff * dir : compareInspectionRecords(a, b);
      }
      if (sortField === 'jumlahRod') {
        const diff = a.jumlahRod - b.jumlahRod;
        return diff !== 0 ? diff * dir : compareInspectionRecords(a, b);
      }
      if (sortField === 'status') {
        const diff = a.status.localeCompare(b.status);
        return diff !== 0 ? diff * dir : compareInspectionRecords(a, b);
      }
      if (sortField === 'tanggalUkur') {
        const diff = a.tanggalUkur.localeCompare(b.tanggalUkur);
        return diff !== 0 ? diff * dir : compareInspectionRecords(a, b);
      }
      if (sortField === 'maxOhm') {
        const maxA = getRecordMetrics(a).maxOhm ?? -1;
        const maxB = getRecordMetrics(b).maxOhm ?? -1;
        const diff = maxA - maxB;
        return diff !== 0 ? diff * dir : compareInspectionRecords(a, b);
      }
      return compareInspectionRecords(a, b);
    });
  }, [records, searchQuery, statusFilter, complianceFilter, kendalaFilter, groupFilter, sortField, sortDirection]);

  const summaryStats = useMemo(() => {
    const totalJembatan = records.length;
    const totalBentang = records.reduce((sum, r) => sum + (Number(r.bentang) || 0), 0);
    const totalRod = records.reduce((sum, r) => sum + (Number(r.jumlahRod) || 0), 0);
    const connected = records.filter((r) => r.status === ConnectionStatus.CONNECTED).length;
    const disconnected = totalJembatan - connected;
    const connectedPct = totalJembatan > 0 ? Math.round((connected / totalJembatan) * 100) : 0;

    let compliant = 0;
    let nonCompliant = 0;
    let unmeasured = 0;
    records.forEach((r) => {
      const { compliance } = getRecordMetrics(r);
      if (compliance === 'memenuhi') compliant += 1;
      else if (compliance === 'melebihi') nonCompliant += 1;
      else unmeasured += 1;
    });

    const kendalaCounts = KENDALA_OPTIONS.map((opt) => ({
      opt,
      count: records.filter(
        (r) => r.status === ConnectionStatus.DISCONNECTED && r.kendala === opt,
      ).length,
    })).sort((a, b) => b.count - a.count);

    const topKendala =
      kendalaCounts[0] && kendalaCounts[0].count > 0
        ? `${kendalaCounts[0].opt} (${kendalaCounts[0].count})`
        : 'Tidak ada kendala';

    return {
      totalJembatan,
      totalBentang,
      totalRod,
      connected,
      disconnected,
      connectedPct,
      compliant,
      nonCompliant,
      unmeasured,
      topKendala,
    };
  }, [records]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleSaveRecord = async (
    data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
    existingId?: string,
    keepOpen = false,
  ) => {
    if (!user?.uid) return;
    setSaving(true);
    try {
      if (existingId) {
        const { queuedOffline } = await updateInspection(existingId, data);
        setEditingRecord(null);
        setIsSheetOpen(false);
        showToast(
          queuedOffline
            ? `Perubahan ${data.kodeJembatan} disimpan lokal (offline) — sinkron otomatis saat online.`
            : `Data ${data.kodeJembatan} diperbarui di Firestore.`,
        );
      } else {
        const { queuedOffline } = await createInspection(user.uid, data);
        if (!keepOpen) {
          setIsSheetOpen(false);
          setActiveTab('rekap');
        }
        showToast(
          queuedOffline
            ? `Data ${data.kodeJembatan} disimpan lokal (offline) — sinkron otomatis saat online.`
            : `Data ${data.kodeJembatan} tersimpan ke Firestore.`,
        );
      }
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleInlineUpdate = async (
    id: string,
    data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
  ) => {
    try {
      const { queuedOffline } = await updateInspection(id, data);
      showToast(
        queuedOffline
          ? `${data.kodeJembatan} disimpan offline — akan sinkron otomatis saat online.`
          : `Perubahan ${data.kodeJembatan} disimpan.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteRecord = async (id: string) => {
    const target = records.find((r) => r.id === id);
    try {
      const { queuedOffline } = await deleteInspection(id);
      if (editingRecord?.id === id) {
        setEditingRecord(null);
        setIsSheetOpen(false);
      }
      showToast(
        queuedOffline
          ? `Data ${target?.kodeJembatan ?? ''} dihapus lokal — sinkron otomatis saat online.`
          : `Data ${target?.kodeJembatan ?? ''} dihapus.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleSeedSamples = async () => {
    if (!user?.uid) return;
    setSaving(true);
    try {
      const { queuedOffline } = await seedSampleInspections(user.uid);
      showToast(
        queuedOffline
          ? '8 data contoh disimpan lokal (offline) — akan sinkron otomatis saat online.'
          : '8 data contoh lapangan berhasil disimpan ke Firestore.',
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const nonZeroRodCount = useMemo(
    () => records.filter((r) => r.jumlahRod !== 0).length,
    [records],
  );

  const handleResetAllRodZero = async () => {
    if (nonZeroRodCount === 0) {
      showToast('Seluruh data jumlah rod sudah bernilai 0.');
      return;
    }
    setSaving(true);
    try {
      const { updated, queuedOffline } = await resetAllJumlahRodToZero(records);
      showToast(
        queuedOffline
          ? `${updated} data diubah ke rod = 0 (offline) — sinkron otomatis saat online.`
          : `${updated} data jembatan berhasil diubah jumlah rod menjadi 0.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const openNewSheet = () => {
    setEditingRecord(null);
    setIsSheetOpen(true);
  };

  const openFullEdit = (record: GroundingRecord) => {
    setEditingRecord(record);
    setIsSheetOpen(true);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('semua');
    setComplianceFilter('semua');
    setKendalaFilter('semua');
    setGroupFilter('semua');
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    statusFilter !== 'semua' ||
    complianceFilter !== 'semua' ||
    kendalaFilter !== 'semua' ||
    groupFilter !== 'semua';

  const exportScopeLabel = hasActiveFilter
    ? `Data Terfilter (${filteredRecords.length} dari ${records.length})`
    : `Semua Data (${records.length} Jembatan)`;

  const handleExportExcel = () => {
    if (filteredRecords.length === 0) {
      showToast('Tidak ada data untuk diekspor ke Excel.');
      return;
    }
    exportRecordsToExcel(filteredRecords, exportScopeLabel);
    showToast(`Laporan Excel (${filteredRecords.length} jembatan) berhasil diunduh.`);
  };

  const handleExportPdf = () => {
    if (filteredRecords.length === 0) {
      showToast('Tidak ada data untuk diekspor ke PDF.');
      return;
    }
    exportRecordsToPdf(filteredRecords, exportScopeLabel);
    showToast(`Laporan PDF (${filteredRecords.length} jembatan) berhasil diunduh.`);
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900">
      {/* Android Compact Top App Bar (48px mobile) / Desktop 3-Zone Top Bar (64px) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6 md:h-16 lg:px-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('rekap')}
            className="font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 md:text-lg"
          >
            Grounding 20kV
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => setActiveTab('rekap')}
              className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'rekap'
                  ? 'border-blue-700 font-semibold text-blue-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Data Lapangan
            </button>
            <button
              type="button"
              onClick={openNewSheet}
              disabled={!user}
              className="border-b-2 border-transparent py-5 transition-colors hover:text-slate-900 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Input Cepat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analitik')}
              className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'analitik'
                  ? 'border-blue-700 font-semibold text-blue-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Analitik Kendala
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('panduan')}
              className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'panduan'
                  ? 'border-blue-700 font-semibold text-blue-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Panduan Standar
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={openNewSheet}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Input Data
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={!authReady || signingIn}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {signingIn ? 'Masuk...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container (pb-20 on mobile for Android Bottom Nav clearance) */}
      <main className="mx-auto max-w-[1360px] space-y-5 px-4 pb-20 pt-4 sm:px-6 md:pb-10 md:pt-6 lg:px-8">
        {/* Auth Gate Loading */}
        {!authReady && (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-600">Menghubungkan ke Firebase...</p>
          </div>
        )}

        {/* Auth Gate: Android Sign-In Card */}
        {authReady && !user && (
          <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
              <Database className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
              Pendataan Grounding Jembatan Kabel 20kV
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Masuk dengan akun Google untuk menyimpan dan menyinkronkan data lapangan ke database Firestore secara real-time.
            </p>
            <div className="mt-3 text-xs text-slate-500">
              Project <span className="font-mono font-semibold text-slate-700">grounding-f8642</span> · Database{' '}
              <span className="font-mono font-semibold text-slate-700">grounding</span>
            </div>

            {authError && (
              <div
                role="alert"
                className="mt-4 space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-left text-xs text-rose-900"
              >
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{authError}</span>
                </div>

                {authErrorCode === 'auth/unauthorized-domain' && (
                  <div className="space-y-2 border-t border-rose-200/80 pt-2.5 text-slate-700">
                    <p className="leading-relaxed">
                      Tambahkan domain Vercel Anda ke daftar <strong>Authorized domains</strong> di Firebase Console:
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2">
                      <code className="truncate font-mono text-xs font-semibold text-slate-900">
                        {typeof window !== 'undefined' ? window.location.hostname : ''}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyHostname()}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 shrink-0"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        {copiedDomain ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                    <a
                      href="https://console.firebase.google.com/project/grounding-f8642/authentication/settings"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-blue-700 hover:underline"
                    >
                      <span>Buka Authentication Settings (grounding-f8642)</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={signingIn || !isOnline}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-transform hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {!isOnline
                ? 'Butuh Koneksi untuk Masuk Pertama Kali'
                : signingIn
                  ? 'Memproses Masuk...'
                  : 'Masuk dengan Akun Google'}
            </button>

            <div className="mt-3">
              <PWAInstallButton variant="card" />
            </div>
          </section>
        )}

        {/* Authenticated Android & Desktop Workspace */}
        {authReady && user && (
          <>
            {/* PWA Install Banner (auto-hides once installed) */}
            <PWAInstallButton
              variant="banner"
              onInstalled={() => showToast('Aplikasi Grounding 20kV berhasil dipasang!')}
            />

            {/* Offline & Auto-Sync Banner */}
            {(!isOnline || syncMeta.hasPendingWrites) && (
              <div
                role="status"
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
                  !isOnline
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-blue-200 bg-blue-50 text-blue-950'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {!isOnline ? (
                    <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-blue-700" aria-hidden="true" />
                  )}
                  <span>
                    {!isOnline
                      ? syncMeta.pendingCount > 0
                        ? `Mode Offline — ${syncMeta.pendingCount} perubahan tersimpan lokal & akan sinkron otomatis saat online.`
                        : 'Mode Offline — Anda tetap dapat membaca, menambah, mengubah data, & ekspor PDF/Excel. Sinkronisasi berjalan otomatis saat online.'
                      : `Menyinkronkan ${syncMeta.pendingCount > 0 ? syncMeta.pendingCount : ''} perubahan lokal ke database Firestore...`}
                  </span>
                </div>
              </div>
            )}

            {/* Workspace Header + Export & Account Strip */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                  Pendataan Rod Grounding 20kV
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span>Standar ≤ {STANDAR_OHM.toFixed(2)} Ω</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate font-medium text-slate-700">{user.email}</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-rose-700"
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    Keluar
                  </button>
                </div>
              </div>

              {/* Export & Install Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <PWAInstallButton
                  variant="compact"
                  onInstalled={() => showToast('Aplikasi berhasil dipasang di perangkat!')}
                />
                {nonZeroRodCount > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleResetAllRodZero()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-600/30 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50 sm:flex-none whitespace-nowrap"
                  >
                    Set Rod = 0 ({nonZeroRodCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-700/20 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:flex-none whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Excel ({filteredRecords.length})
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:flex-none whitespace-nowrap"
                >
                  <FileText className="h-4 w-4 text-rose-700" aria-hidden="true" />
                  PDF ({filteredRecords.length})
                </button>
              </div>
            </div>

            {/* Toast Feedback */}
            {toastMessage && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-md"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{toastMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToastMessage('')}
                  className="text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Tutup
                </button>
              </div>
            )}

            {/* Tab: Rekapitulasi / Data Lapangan */}
            {activeTab === 'rekap' && (
              <div className="space-y-4">
                {/* Android 2-col Metric Grid / Desktop 4-col Strip */}
                <section
                  aria-label="Ringkasan Data Grounding"
                  className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
                >
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-semibold text-slate-500">Total Jembatan</div>
                    <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
                      {summaryStats.totalJembatan}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                      {summaryStats.totalBentang} m · {summaryStats.totalRod} rod
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-semibold text-slate-500">Terkoneksi (Finish)</div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-emerald-700 sm:text-3xl">
                        {summaryStats.connected}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600">
                        {summaryStats.connectedPct}%
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">Terminasi selesai</div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-semibold text-slate-500">Tidak Terkoneksi</div>
                    <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-700 sm:text-3xl">
                      {summaryStats.disconnected}
                    </div>
                    <div className="mt-1 truncate text-[11px] text-slate-500">
                      {summaryStats.topKendala}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-semibold text-slate-500">
                      Standar ≤ {STANDAR_OHM} Ω
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
                        {summaryStats.compliant}
                      </span>
                      {summaryStats.nonCompliant > 0 && (
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700">
                          {summaryStats.nonCompliant} &gt; {STANDAR_OHM} Ω
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                      {summaryStats.unmeasured} belum diukur
                    </div>
                  </div>
                </section>

                {/* Android Search & Filter Chips */}
                <section
                  aria-label="Pencarian dan Filter"
                  className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4"
                >
                  <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <div className="relative flex-1 xl:max-w-sm">
                      <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari kode (J2 / J 2 / J2A), lokasi, atau kendala..."
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Filter lokasi atau group jembatan"
                        value={groupFilter}
                        onChange={(e) => setGroupFilter(e.target.value)}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-blue-700 focus:outline-none sm:flex-none"
                      >
                        <option value="semua">Semua Group &amp; Lokasi</option>
                        <optgroup label="Filter Group">
                          {groupLokasiOptions.groups.map(({ code, count }) => (
                            <option key={code} value={code}>
                              Group {code} ({count})
                            </option>
                          ))}
                        </optgroup>
                        {groupLokasiOptions.locations.length > 0 && (
                          <optgroup label="Lokasi / Penyulang">
                            {groupLokasiOptions.locations.map((loc) => (
                              <option key={loc} value={`lok:${loc}`}>
                                {loc}
                              </option>
                            ))}
                            {groupLokasiOptions.noGroupCount > 0 && (
                              <option value="tanpa_group">
                                Tanpa Group ({groupLokasiOptions.noGroupCount})
                              </option>
                            )}
                          </optgroup>
                        )}
                      </select>

                      <select
                        aria-label="Filter standar tahanan"
                        value={complianceFilter}
                        onChange={(e) => setComplianceFilter(e.target.value as ComplianceFilter)}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-blue-700 focus:outline-none sm:flex-none"
                      >
                        <option value="semua">Semua Hasil Ukur</option>
                        <option value="memenuhi">Memenuhi (≤ {STANDAR_OHM} Ω)</option>
                        <option value="melebihi">Melebihi (&gt; {STANDAR_OHM} Ω)</option>
                        <option value="belum_diukur">Belum Diukur</option>
                      </select>

                      <select
                        aria-label="Filter kendala"
                        value={kendalaFilter}
                        onChange={(e) => {
                          const next = e.target.value as KendalaFilter;
                          setKendalaFilter(next);
                          if (next !== 'semua') {
                            setStatusFilter(ConnectionStatus.DISCONNECTED);
                          }
                        }}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-blue-700 focus:outline-none sm:flex-none"
                      >
                        <option value="semua">Semua Kendala</option>
                        {KENDALA_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            Kendala: {opt}
                          </option>
                        ))}
                      </select>

                      {hasActiveFilter && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Interactive Status & Group Segmented Chips */}
                  <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('semua');
                          setKendalaFilter('semua');
                        }}
                        className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === 'semua'
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        Semua ({records.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter(ConnectionStatus.CONNECTED);
                          setKendalaFilter('semua');
                        }}
                        className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === ConnectionStatus.CONNECTED
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        Terkoneksi ({summaryStats.connected})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusFilter(ConnectionStatus.DISCONNECTED)}
                        className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === ConnectionStatus.DISCONNECTED
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        Tidak Terkoneksi ({summaryStats.disconnected})
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <span className="mr-0.5 text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                        Group:
                      </span>
                      <button
                        type="button"
                        onClick={() => setGroupFilter('semua')}
                        className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          groupFilter === 'semua'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        Semua
                      </button>
                      {groupLokasiOptions.groups.map(({ code, count }) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setGroupFilter(groupFilter === code ? 'semua' : code)}
                          className={`min-h-[36px] rounded-xl px-3 font-mono text-xs font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                            groupFilter === code
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                          }`}
                        >
                          {code} ({count})
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Records Feed (Android Cards on Mobile / Table on Desktop) */}
                <RecordsTable
                  records={filteredRecords}
                  totalRecordsCount={records.length}
                  loading={loadingRecords}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  onInlineUpdate={handleInlineUpdate}
                  onOpenFullEdit={openFullEdit}
                  onDelete={handleDeleteRecord}
                  onOpenNewForm={openNewSheet}
                  onSeedSamples={handleSeedSamples}
                  onResetFilters={resetFilters}
                />
              </div>
            )}

            {/* Tab: Analitik Kendala */}
            {activeTab === 'analitik' && (
              <AnalyticsView
                records={records}
                onFilterByKendala={(kendala) => {
                  setStatusFilter(ConnectionStatus.DISCONNECTED);
                  setKendalaFilter(kendala);
                  setActiveTab('rekap');
                }}
                onEditRecord={openFullEdit}
              />
            )}

            {/* Tab: Laporan & Ekspor Mobile Center */}
            {activeTab === 'laporan' && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="text-base font-bold text-slate-900">
                    Ekspor Laporan Lapangan
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Unduh laporan hasil ukur F1a–F2b dan rekap kendala ({filteredRecords.length} jembatan). Berjalan penuh meskipun sedang offline.
                  </p>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                      Unduh Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPdf}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      <FileText className="h-5 w-5" aria-hidden="true" />
                      Unduh Laporan PDF
                    </button>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-4 space-y-2.5">
                    <PWAInstallButton
                      variant="card"
                      onInstalled={() => showToast('Aplikasi Grounding 20kV berhasil dipasang!')}
                    />

                    {nonZeroRodCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleResetAllRodZero()}
                        disabled={saving}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-600/30 bg-amber-50 px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                      >
                        Ubah Semua Jumlah Rod ke 0 ({nonZeroRodCount} Jembatan)
                      </button>
                    )}

                    {records.length === 0 && (
                      <button
                        type="button"
                        onClick={() => void handleSeedSamples()}
                        disabled={saving}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Muat 8 Data Contoh ke Firestore
                      </button>
                    )}
                  </div>
                </section>

                <StandardsGuideView />
              </div>
            )}

            {/* Tab: Panduan Standar (Desktop) */}
            {activeTab === 'panduan' && <StandardsGuideView />}
          </>
        )}
      </main>

      {/* Android Material 3 Bottom Sheet for Input & Edit Cepat */}
      <QuickEntrySheet
        isOpen={isSheetOpen}
        editingRecord={editingRecord}
        saving={saving}
        onSave={handleSaveRecord}
        onClose={() => {
          setIsSheetOpen(false);
          setEditingRecord(null);
        }}
      />

      {/* Android Bottom Navigation Bar (Fixed on mobile, 56px tall, <= 15% sticky cap with 48px top bar) */}
      {authReady && user && (
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
        >
          <div className="grid h-14 grid-cols-4 items-center">
            <button
              type="button"
              onClick={() => setActiveTab('rekap')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'rekap' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">Data</span>
            </button>

            <button
              type="button"
              onClick={openNewSheet}
              className="flex h-full flex-col items-center justify-center gap-0.5 text-blue-700"
            >
              <PlusCircle className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-bold tracking-tight">Input</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('analitik')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'analitik' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">Analitik</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('laporan')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'laporan' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <BookOpen className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">Laporan</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
