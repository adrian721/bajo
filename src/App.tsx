import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LogOut,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Users,
  WifiOff,
} from 'lucide-react';
import { AccountAuthModal } from './components/AccountAuthModal';
import { AnalyticsView } from './components/AnalyticsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickEntrySheet } from './components/QuickEntrySheet';
import { RecordsTable, SortDirection, SortField } from './components/RecordsTable';
import { StandardsGuideView } from './components/StandardsGuideView';
import { UserDashboardView } from './components/UserDashboardView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  createInspection,
  deleteInspection,
  seedSampleInspections,
  subscribeInspections,
  updateInspection,
  updateWorkerInspection,
} from './services/inspectionsService';
import {
  clearLoginLogs,
  recordLoginEvent,
  subscribeLoginLogs,
} from './services/loginLogsService';
import {
  createAppUser,
  deleteAppUser,
  seedDefaultUsersWithPasswords,
  setUserPassword,
  subscribeUsers,
  updateAppUser,
  verifyStoredUserPassword,
} from './services/usersService';
import {
  ConnectionStatus,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  STANDAR_OHM,
  SyncMetadata,
  compareInspectionRecords,
  evaluateRodRule,
  extractGroupCode,
  formatKendalaDisplay,
  getRecordMetrics,
  matchesGroupOrLokasiFilter,
  normalizeSearchText,
} from './types/grounding';
import {
  AppUserProfile,
  DEFAULT_PRESET_USERS,
  LoginLogAction,
  LoginLogEntry,
  ROLE_META,
  UserRole,
} from './types/user';
import { exportRecordsToExcel } from './utils/exportExcel';
import { exportRecordsToPdf } from './utils/exportPdf';

type ActiveTab = 'rekap' | 'analitik' | 'laporan' | 'users' | 'panduan';
const LAST_USER_ID_KEY = 'grounding_last_user_id';

function getStoredLastUserId(): string {
  try {
    return window.localStorage.getItem(LAST_USER_ID_KEY) ?? '';
  } catch {
    return '';
  }
}
type StatusFilter = 'semua' | ConnectionStatus;
type ComplianceFilter = 'semua' | 'memenuhi' | 'melebihi' | 'belum_diukur';
type KendalaFilter = 'semua' | IssueCategory;
type RodRuleFilter = 'semua' | 'tidak_sesuai' | 'sesuai';
type GroupFilter = string;

export default function App() {
  const [records, setRecords] = useState<GroundingRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(true);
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
  const [rodRuleFilter, setRodRuleFilter] = useState<RodRuleFilter>('semua');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('semua');
  const [sortField, setSortField] = useState<SortField>('kodeJembatan');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const [users, setUsers] = useState<AppUserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [loginLogs, setLoginLogs] = useState<LoginLogEntry[]>([]);
  const [loadingLoginLogs, setLoadingLoginLogs] = useState<boolean>(false);
  const [savingUser, setSavingUser] = useState<boolean>(false);
  const [verifiedUserId, setVerifiedUserId] = useState<string | null>(null);
  const [lastUserId, setLastUserId] = useState<string>(() => getStoredLastUserId());
  const [switchTargetUser, setSwitchTargetUser] = useState<AppUserProfile | null>(null);

  const [toastMessage, setToastMessage] = useState<string>('');

  // Throw Firestore errors to ErrorBoundary cleanly
  if (firestoreError) {
    throw firestoreError;
  }

  useEffect(() => {
    setLoadingRecords(true);
    const unsubscribe = subscribeInspections(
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
  }, []);

  useEffect(() => {
    setLoadingUsers(true);
    const unsubscribe = subscribeUsers(
      (items) => {
        setUsers(items);
        setLoadingUsers(false);
      },
      (err) => {
        setLoadingUsers(false);
        setFirestoreError(err);
      },
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const hasPasswordProtectedUsers = useMemo(
    () => users.some((u) => u.aktif && u.hasPassword),
    [users],
  );

  const verifiedUser = useMemo(() => {
    if (!verifiedUserId) return null;
    return users.find((u) => u.id === verifiedUserId && u.aktif) ?? null;
  }, [users, verifiedUserId]);

  const needsLoginLock = !loadingUsers && hasPasswordProtectedUsers && !verifiedUser;

  const activeUser: AppUserProfile = useMemo(() => {
    if (verifiedUser) return verifiedUser;

    // Initial setup / legacy users without password yet
    const legacyMatch = users.find((u) => u.id === lastUserId && u.aktif);
    if (legacyMatch) return legacyMatch;

    const firstActive = users.find((u) => u.aktif);
    if (firstActive) return firstActive;

    return {
      ...DEFAULT_PRESET_USERS[0],
      hasPassword: false,
      createdAt: '',
      updatedAt: '',
    };
  }, [verifiedUser, users, lastUserId]);

  const activeRole = activeUser.role;
  const roleMeta = ROLE_META[activeRole];
  const isAdmin = activeRole === UserRole.ADMIN;
  const canViewSummary = roleMeta.canViewSummary;
  const canViewAnalytics = roleMeta.canViewAnalytics;
  const canExportExcel = roleMeta.canExportExcel;
  const canExportPdf = roleMeta.canExportPdf;
  const canViewLaporan = canExportExcel || canExportPdf;
  const canViewUserDashboard = activeRole !== UserRole.USER;

  useEffect(() => {
    if (
      (!canViewAnalytics && activeTab === 'analitik') ||
      (!canViewLaporan && activeTab === 'laporan') ||
      (!canViewUserDashboard && activeTab === 'users')
    ) {
      setActiveTab('rekap');
    }
  }, [canViewAnalytics, canViewLaporan, canViewUserDashboard, activeTab]);

  useEffect(() => {
    if (!isAdmin || needsLoginLock) {
      setLoginLogs([]);
      setLoadingLoginLogs(false);
      return;
    }
    setLoadingLoginLogs(true);
    const unsubscribe = subscribeLoginLogs(
      (items) => {
        setLoginLogs(items);
        setLoadingLoginLogs(false);
      },
      (err) => {
        setLoadingLoginLogs(false);
        setFirestoreError(err);
      },
    );
    return unsubscribe;
  }, [isAdmin, needsLoginLock]);

  const handleAuthenticatedUser = (
    nextUser: AppUserProfile,
    aksi: LoginLogAction = 'login',
  ) => {
    setVerifiedUserId(nextUser.id);
    setLastUserId(nextUser.id);
    try {
      window.localStorage.setItem(LAST_USER_ID_KEY, nextUser.id);
    } catch {
      // ignore storage errors
    }
    void recordLoginEvent({
      userId: nextUser.id,
      nama: nextUser.nama,
      role: nextUser.role,
      aksi,
    });
    setSwitchTargetUser(null);
    setIsSheetOpen(false);
    setEditingRecord(null);
    showToast(`Masuk sebagai ${nextUser.nama} (${ROLE_META[nextUser.role].label}).`);
  };

  const handleLogFailedAttempt = (failedUser: AppUserProfile) => {
    void recordLoginEvent({
      userId: failedUser.id,
      nama: failedUser.nama,
      role: failedUser.role,
      aksi: 'gagal_password',
    });
  };

  const handleClearLoginLogs = async () => {
    if (!isAdmin || loginLogs.length === 0) return;
    setSavingUser(true);
    try {
      await clearLoginLogs(loginLogs.map((l) => l.id));
      showToast('Riwayat log login dibersihkan.');
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingUser(false);
    }
  };

  const handleLockSession = () => {
    if (activeUser && !activeUser.id.startsWith('preset-')) {
      void recordLoginEvent({
        userId: activeUser.id,
        nama: activeUser.nama,
        role: activeUser.role,
        aksi: 'keluar',
      });
    }
    setVerifiedUserId(null);
    setSwitchTargetUser(null);
    setIsSheetOpen(false);
    setEditingRecord(null);
    setActiveTab('rekap');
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

      if (rodRuleFilter !== 'semua') {
        const rodRule = evaluateRodRule(rec);
        if (rodRuleFilter === 'tidak_sesuai') {
          if (!rodRule.applicable || rodRule.isCompliant) return false;
        } else if (rodRuleFilter === 'sesuai') {
          if (!rodRule.applicable || !rodRule.isCompliant) return false;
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
    }, [records, searchQuery, statusFilter, complianceFilter, kendalaFilter, rodRuleFilter, groupFilter, sortField, sortDirection]);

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
    let rodNonCompliant = 0;
    records.forEach((r) => {
      const { compliance } = getRecordMetrics(r);
      if (compliance === 'memenuhi') compliant += 1;
      else if (compliance === 'melebihi') nonCompliant += 1;
      else unmeasured += 1;

      const rodRule = evaluateRodRule(r);
      if (rodRule.applicable && !rodRule.isCompliant) {
        rodNonCompliant += 1;
      }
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
      rodNonCompliant,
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
    if (!isAdmin) return;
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
        const { queuedOffline } = await createInspection(data);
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
    if (!isAdmin) return;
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

  const handleWorkerUpdate = async (
    id: string,
    payload: Pick<GroundingRecord, 'jumlahRod' | 'status' | 'kendala' | 'kendalaLainnya'>,
  ) => {
    if (activeRole === UserRole.USER) return;
    const target = records.find((r) => r.id === id);
    setSaving(true);
    try {
      const { queuedOffline } = await updateWorkerInspection(id, payload);
      setEditingRecord(null);
      setIsSheetOpen(false);
      showToast(
        queuedOffline
          ? `Rod & status ${target?.kodeJembatan ?? ''} disimpan offline — sinkron otomatis saat online.`
          : `Rod & status ${target?.kodeJembatan ?? ''} berhasil diperbarui.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!isAdmin) return;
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
    if (!isAdmin) return;
    setSaving(true);
    try {
      const { queuedOffline } = await seedSampleInspections();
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

  const handleCreateUser = async (input: {
    nama: string;
    jabatan: string;
    role: UserRole;
    aktif: boolean;
    password: string;
  }) => {
    if (!isAdmin) return;
    setSavingUser(true);
    try {
      const { id, queuedOffline } = await createAppUser(input);
      if (users.length === 0 && input.aktif && input.role === UserRole.ADMIN) {
        setVerifiedUserId(id);
        setLastUserId(id);
      }
      showToast(
        queuedOffline
          ? `Pengguna ${input.nama} disimpan offline — sinkron otomatis saat online.`
          : `Pengguna ${input.nama} (${ROLE_META[input.role].label}) ditambahkan beserta password.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingUser(false);
    }
  };

  const handleUpdateUser = async (
    id: string,
    input: {
      nama: string;
      jabatan: string;
      role: UserRole;
      aktif: boolean;
      newPassword?: string;
    },
  ) => {
    if (!isAdmin) return;
    setSavingUser(true);
    try {
      const { queuedOffline } = await updateAppUser(id, input);
      showToast(
        queuedOffline
          ? `Perubahan ${input.nama} disimpan offline.`
          : `Data pengguna ${input.nama} diperbarui.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingUser(false);
    }
  };

  const handleSetInitialPassword = async (id: string, newPassword: string) => {
    setSavingUser(true);
    try {
      await setUserPassword(id, newPassword);
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (!isAdmin) return;
    const target = users.find((u) => u.id === id);
    setSavingUser(true);
    try {
      const { queuedOffline } = await deleteAppUser(id);
      if (verifiedUserId === id) {
        setVerifiedUserId(null);
      }
      showToast(
        queuedOffline
          ? `Pengguna ${target?.nama ?? ''} dihapus lokal.`
          : `Pengguna ${target?.nama ?? ''} dihapus.`,
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingUser(false);
    }
  };

  const handleSeedDefaultUsers = async (
    entries: Array<{
      nama: string;
      jabatan: string;
      role: UserRole;
      password: string;
    }>,
  ) => {
    if (!isAdmin) return;
    setSavingUser(true);
    try {
      const { queuedOffline, primaryAdminId } = await seedDefaultUsersWithPasswords(entries);
      if (primaryAdminId) {
        setVerifiedUserId(primaryAdminId);
        setLastUserId(primaryAdminId);
      }
      showToast(
        queuedOffline
          ? '3 akun standar disimpan lokal.'
          : '3 akun standar (Admin, Pekerja, Pengawas) beserta password berhasil dibuat di Firestore.',
      );
    } catch (err) {
      setFirestoreError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingUser(false);
    }
  };

  const openNewSheet = () => {
    if (!isAdmin) {
      setActiveTab('users');
      showToast('Hanya role Admin yang dapat menambah data jembatan baru.');
      return;
    }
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
    setRodRuleFilter('semua');
    setGroupFilter('semua');
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    statusFilter !== 'semua' ||
    complianceFilter !== 'semua' ||
    kendalaFilter !== 'semua' ||
    rodRuleFilter !== 'semua' ||
    groupFilter !== 'semua';

  const exportScopeLabel = hasActiveFilter
    ? `Data Terfilter (${filteredRecords.length} dari ${records.length})`
    : `Semua Data (${records.length} Jembatan)`;

  const handleExportExcel = () => {
    if (!canExportExcel) return;
    if (filteredRecords.length === 0) {
      showToast('Tidak ada data untuk diekspor ke Excel.');
      return;
    }
    exportRecordsToExcel(filteredRecords, exportScopeLabel);
    showToast(`Laporan Excel (${filteredRecords.length} jembatan) berhasil diunduh.`);
  };

  const handleExportPdf = () => {
    if (!canExportPdf) return;
    if (filteredRecords.length === 0) {
      showToast('Tidak ada data untuk diekspor ke PDF.');
      return;
    }
    exportRecordsToPdf(filteredRecords, exportScopeLabel);
    showToast(`Laporan PDF (${filteredRecords.length} jembatan) berhasil diunduh.`);
  };

  if (needsLoginLock) {
    return (
      <AccountAuthModal
        mode="lock"
        users={users}
        initialUserId={lastUserId}
        isOnline={isOnline}
        onVerifyPassword={verifyStoredUserPassword}
        onSetInitialPassword={handleSetInitialPassword}
        onLogFailedAttempt={handleLogFailedAttempt}
        onAuthenticated={(user) => handleAuthenticatedUser(user, 'login')}
      />
    );
  }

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
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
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
            {canViewAnalytics && (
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
            )}
            {canViewLaporan && (
              <button
                type="button"
                onClick={() => setActiveTab('laporan')}
                className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'laporan'
                    ? 'border-blue-700 font-semibold text-blue-700'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                Laporan
              </button>
            )}
            {canViewUserDashboard && (
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'users'
                    ? 'border-blue-700 font-semibold text-blue-700'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                User Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('panduan')}
              className={`border-b-2 py-5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'panduan'
                  ? 'border-blue-700 font-semibold text-blue-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Panduan
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={openNewSheet}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Input Data
              </button>
            ) : canViewUserDashboard ? (
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4"
              >
                <Users className="h-4 w-4 text-slate-600" aria-hidden="true" />
                {ROLE_META[activeRole].label}
              </button>
            ) : hasPasswordProtectedUsers ? (
              <button
                type="button"
                onClick={handleLockSession}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4"
              >
                <LogOut className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Keluar
              </button>
            ) : (
              <span className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 md:min-h-[40px] md:px-4">
                {ROLE_META[activeRole].label}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container (pb-20 on mobile for Android Bottom Nav clearance) */}
      <main className="mx-auto max-w-[1360px] space-y-5 px-4 pb-20 pt-4 sm:px-6 md:pb-10 md:pt-6 lg:px-8">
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
                        : 'Mode Offline — Anda tetap dapat melihat dan memperbarui data sesuai hak akses. Sinkronisasi berjalan otomatis saat online.'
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
                  <span className="font-medium text-slate-700">
                    {activeUser.nama} ({ROLE_META[activeRole].label})
                  </span>
                  {canViewUserDashboard && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        User Dashboard
                      </button>
                    </>
                  )}
                  {hasPasswordProtectedUsers && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={handleLockSession}
                        className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                      >
                        <LogOut className="h-3 w-3" aria-hidden="true" />
                        Keluar
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Export & Install Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <PWAInstallButton
                  variant="compact"
                  onInstalled={() => showToast('Aplikasi berhasil dipasang di perangkat!')}
                />
                {canExportExcel && (
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-700/20 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:flex-none whitespace-nowrap"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    Excel ({filteredRecords.length})
                  </button>
                )}
                {canExportPdf && (
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:flex-none whitespace-nowrap"
                  >
                    <FileText className="h-4 w-4 text-rose-700" aria-hidden="true" />
                    PDF ({filteredRecords.length})
                  </button>
                )}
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
                {/* Android 2-col Metric Grid / Desktop 4-col Strip (Hidden for Pekerja) */}
                {canViewSummary && (
                <section
                  aria-label="Ringkasan Data Grounding"
                  className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
                >
                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-semibold text-slate-500">Total Jembatan</div>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
                        {summaryStats.totalJembatan}
                      </span>
                      {summaryStats.rodNonCompliant > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRodRuleFilter((prev) =>
                              prev === 'tidak_sesuai' ? 'semua' : 'tidak_sesuai',
                            )
                          }
                          className="font-mono text-[11px] font-semibold tabular-nums text-rose-700 hover:underline"
                        >
                          {summaryStats.rodNonCompliant} rod ≠ aturan
                        </button>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                      {summaryStats.totalBentang} cm · {summaryStats.totalRod} rod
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
                )}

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

                      <select
                        aria-label="Filter aturan jumlah rod"
                        value={rodRuleFilter}
                        onChange={(e) => setRodRuleFilter(e.target.value as RodRuleFilter)}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-blue-700 focus:outline-none sm:flex-none"
                      >
                        <option value="semua">Semua Aturan Rod</option>
                        <option value="tidak_sesuai">
                          Rod Tidak Sesuai ({summaryStats.rodNonCompliant})
                        </option>
                        <option value="sesuai">Rod Sesuai (4 / 2)</option>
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
                  userRole={activeRole}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  onInlineUpdate={handleInlineUpdate}
                  onWorkerUpdate={handleWorkerUpdate}
                  onOpenFullEdit={openFullEdit}
                  onDelete={handleDeleteRecord}
                  onOpenNewForm={openNewSheet}
                  onSeedSamples={handleSeedSamples}
                  onResetFilters={resetFilters}
                />
              </div>
            )}

            {/* Tab: Analitik Kendala (Hidden for Pekerja) */}
            {canViewAnalytics && activeTab === 'analitik' && (
              <AnalyticsView
                records={records}
                userRole={activeRole}
                onFilterByKendala={(kendala) => {
                  setStatusFilter(ConnectionStatus.DISCONNECTED);
                  setKendalaFilter(kendala);
                  setActiveTab('rekap');
                }}
                onEditRecord={openFullEdit}
              />
            )}

            {/* Tab: Laporan & Ekspor Mobile Center (Hidden for Pekerja; PDF-only for Pengawas) */}
            {canViewLaporan && activeTab === 'laporan' && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="text-base font-bold text-slate-900">
                    Ekspor Laporan Lapangan
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {canExportExcel
                      ? `Unduh laporan hasil ukur F1a–F2b dan rekap kendala (${filteredRecords.length} jembatan). Berjalan penuh meskipun sedang offline.`
                      : `Unduh laporan PDF hasil ukur F1a–F2b dan rekap kendala (${filteredRecords.length} jembatan). Berjalan penuh meskipun sedang offline.`}
                  </p>
                  <div className={`mt-4 grid grid-cols-1 gap-3 ${canExportExcel ? 'sm:grid-cols-2' : ''}`}>
                    {canExportExcel && (
                      <button
                        type="button"
                        onClick={handleExportExcel}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                        Unduh Excel (.xlsx)
                      </button>
                    )}
                    {canExportPdf && (
                      <button
                        type="button"
                        onClick={handleExportPdf}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                      >
                        <FileText className="h-5 w-5" aria-hidden="true" />
                        Unduh Laporan PDF
                      </button>
                    )}
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-4 space-y-2.5">
                    <PWAInstallButton
                      variant="card"
                      onInstalled={() => showToast('Aplikasi Grounding 20kV berhasil dipasang!')}
                    />

                    {isAdmin && records.length === 0 && (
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

            {/* Tab: User Dashboard (Hidden for Pengawas) */}
            {canViewUserDashboard && activeTab === 'users' && (
              <UserDashboardView
                users={users}
                loadingUsers={loadingUsers}
                loginLogs={loginLogs}
                loadingLoginLogs={loadingLoginLogs}
                activeUser={activeUser}
                activeRole={activeRole}
                savingUser={savingUser}
                onRequestSwitchUser={(user) => setSwitchTargetUser(user)}
                onLockSession={handleLockSession}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
                onSeedDefaultUsers={handleSeedDefaultUsers}
                onClearLoginLogs={handleClearLoginLogs}
              />
            )}

            {/* Tab: Panduan Standar */}
            {activeTab === 'panduan' && <StandardsGuideView />}
        </>
      </main>

      {/* Switch User / Set Initial Password Modal */}
      {switchTargetUser && (
        <AccountAuthModal
          mode="switch"
          users={[switchTargetUser]}
          initialUserId={switchTargetUser.id}
          isOnline={isOnline}
          onVerifyPassword={verifyStoredUserPassword}
          onSetInitialPassword={handleSetInitialPassword}
          onLogFailedAttempt={handleLogFailedAttempt}
          onAuthenticated={(user) => handleAuthenticatedUser(user, 'ganti_akun')}
          onClose={() => setSwitchTargetUser(null)}
        />
      )}

      {/* Android Material 3 Bottom Sheet for Input & Edit Cepat */}
      <QuickEntrySheet
        isOpen={isSheetOpen}
        userRole={activeRole}
        editingRecord={editingRecord}
        saving={saving}
        onSave={handleSaveRecord}
        onWorkerSave={handleWorkerUpdate}
        onClose={() => {
          setIsSheetOpen(false);
          setEditingRecord(null);
        }}
      />

      {/* Android Bottom Navigation Bar (Fixed on mobile, 56px tall, <= 15% sticky cap with 48px top bar) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div
          className={`grid h-14 items-center ${
            isAdmin ? 'grid-cols-5' : canViewLaporan && canViewUserDashboard ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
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

          {isAdmin && (
            <button
              type="button"
              onClick={openNewSheet}
              className="flex h-full flex-col items-center justify-center gap-0.5 text-blue-700"
            >
              <PlusCircle className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-bold tracking-tight">Input</span>
            </button>
          )}

          {canViewAnalytics && (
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
          )}

          {canViewLaporan && (
            <button
              type="button"
              onClick={() => setActiveTab('laporan')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'laporan' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <FileText className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">Laporan</span>
            </button>
          )}

          {!canViewLaporan && (
            <button
              type="button"
              onClick={() => setActiveTab('panduan')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'panduan' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <BookOpen className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">Panduan</span>
            </button>
          )}

          {canViewUserDashboard && (
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`flex h-full flex-col items-center justify-center gap-0.5 ${
                activeTab === 'users' ? 'text-blue-700' : 'text-slate-500'
              }`}
            >
              <Users className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-tight">User</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
