import React, { useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  LogIn,
  LogOut,
  Plus,
  PlusCircle,
  Search,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { QuickEntrySheet } from './components/QuickEntrySheet';
import { RecordsTable, SortDirection, SortField } from './components/RecordsTable';
import { StandardsGuideView } from './components/StandardsGuideView';
import { auth, googleProvider } from './firebase';
import {
  createInspection,
  deleteInspection,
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
  formatKendalaDisplay,
  getRecordMetrics,
} from './types/grounding';
import { exportRecordsToExcel } from './utils/exportExcel';
import { exportRecordsToPdf } from './utils/exportPdf';

type ActiveTab = 'rekap' | 'analitik' | 'laporan' | 'panduan';
type StatusFilter = 'semua' | ConnectionStatus;
type ComplianceFilter = 'semua' | 'memenuhi' | 'melebihi' | 'belum_diukur';
type KendalaFilter = 'semua' | IssueCategory;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [signingIn, setSigningIn] = useState<boolean>(false);

  const [records, setRecords] = useState<GroundingRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('rekap');
  const [isSheetOpen, setIsSheetOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<GroundingRecord | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // Filter & Sort states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [complianceFilter, setComplianceFilter] = useState<ComplianceFilter>('semua');
  const [kendalaFilter, setKendalaFilter] = useState<KendalaFilter>('semua');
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
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoadingRecords(true);
    const unsubscribe = subscribeInspections(
      user.uid,
      (items) => {
        setRecords(items);
        setLoadingRecords(false);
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
    const timer = window.setTimeout(() => setToastMessage(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsSheetOpen(false);
    setEditingRecord(null);
  };

  // Filtered + Sorted records
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = records.filter((rec) => {
      if (statusFilter !== 'semua' && rec.status !== statusFilter) {
        return false;
      }

      if (kendalaFilter !== 'semua') {
        if (rec.status !== ConnectionStatus.DISCONNECTED || rec.kendala !== kendalaFilter) {
          return false;
        }
      }

      if (complianceFilter !== 'semua') {
        const { compliance } = getRecordMetrics(rec);
        if (compliance !== complianceFilter) {
          return false;
        }
      }

      if (q) {
        const kendalaText = formatKendalaDisplay(rec).toLowerCase();
        const match =
          rec.kodeJembatan.toLowerCase().includes(q) ||
          rec.lokasi.toLowerCase().includes(q) ||
          rec.catatan.toLowerCase().includes(q) ||
          kendalaText.includes(q);
        if (!match) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'kodeJembatan') {
        return a.kodeJembatan.localeCompare(b.kodeJembatan) * dir;
      }
      if (sortField === 'bentang') {
        return (a.bentang - b.bentang) * dir;
      }
      if (sortField === 'jumlahRod') {
        return (a.jumlahRod - b.jumlahRod) * dir;
      }
      if (sortField === 'status') {
        return a.status.localeCompare(b.status) * dir;
      }
      if (sortField === 'tanggalUkur') {
        return a.tanggalUkur.localeCompare(b.tanggalUkur) * dir;
      }
      if (sortField === 'maxOhm') {
        const maxA = getRecordMetrics(a).maxOhm ?? -1;
        const maxB = getRecordMetrics(b).maxOhm ?? -1;
        return (maxA - maxB) * dir;
      }
      return 0;
    });
  }, [records, searchQuery, statusFilter, complianceFilter, kendalaFilter, sortField, sortDirection]);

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
        await updateInspection(existingId, data);
        setEditingRecord(null);
        setIsSheetOpen(false);
        showToast(`Data ${data.kodeJembatan} diperbarui di Firestore.`);
      } else {
        await createInspection(user.uid, data);
        if (!keepOpen) {
          setIsSheetOpen(false);
          setActiveTab('rekap');
        }
        showToast(`Data ${data.kodeJembatan} tersimpan ke Firestore.`);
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
      await updateInspection(id, data);
      showToast(`Perubahan ${data.kodeJembatan} disimpan.`);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleDeleteRecord = async (id: string) => {
    const target = records.find((r) => r.id === id);
    try {
      await deleteInspection(id);
      if (editingRecord?.id === id) {
        setEditingRecord(null);
        setIsSheetOpen(false);
      }
      showToast(`Data ${target?.kodeJembatan ?? ''} dihapus.`);
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleSeedSamples = async () => {
    if (!user?.uid) return;
    setSaving(true);
    try {
      await seedSampleInspections(user.uid);
      showToast('8 data contoh lapangan berhasil disimpan ke Firestore.');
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
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    statusFilter !== 'semua' ||
    complianceFilter !== 'semua' ||
    kendalaFilter !== 'semua';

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
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={signingIn}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-transform hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {signingIn ? 'Memproses Masuk...' : 'Masuk dengan Akun Google'}
            </button>
          </section>
        )}

        {/* Authenticated Android & Desktop Workspace */}
        {authReady && user && (
          <>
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

              {/* Export Buttons (Desktop + Mobile quick access) */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                        placeholder="Cari kode jembatan, lokasi, atau kendala..."
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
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

                  {/* Interactive Status Segmented Chips */}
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
                    Unduh laporan hasil ukur F1a–F2b dan rekap kendala ({filteredRecords.length} jembatan).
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

                  {records.length === 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <button
                        type="button"
                        onClick={() => void handleSeedSamples()}
                        disabled={saving}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Muat 8 Data Contoh ke Firestore
                      </button>
                    </div>
                  )}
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
