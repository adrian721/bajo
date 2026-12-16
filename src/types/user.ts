export enum UserRole {
  ADMIN = 'admin',
  PEKERJA = 'pekerja',
  USER = 'user',
}

export interface AppUserProfile {
  id: string;
  nama: string;
  jabatan: string;
  role: UserRole;
  aktif: boolean;
  hasPassword: boolean;
  createdAt: string;
  updatedAt: string;
  hasPendingWrites?: boolean;
}

export type LoginLogAction = 'login' | 'ganti_akun' | 'gagal_password' | 'keluar';

export interface LoginLogEntry {
  id: string;
  userId: string;
  nama: string;
  role: UserRole;
  aksi: LoginLogAction;
  perangkat: string;
  createdAt: string;
  hasPendingWrites?: boolean;
}

export interface RoleCapabilityMeta {
  role: UserRole;
  label: string;
  shortDesc: string;
  permissions: string[];
  canCreateBridge: boolean;
  canEditFull: boolean;
  canEditWorkerFields: boolean;
  canDeleteBridge: boolean;
  canManageUsers: boolean;
  canViewSummary: boolean;
  canViewAnalytics: boolean;
  canExportExcel: boolean;
  canExportPdf: boolean;
}

export const ROLE_META: Record<UserRole, RoleCapabilityMeta> = {
  [UserRole.ADMIN]: {
    role: UserRole.ADMIN,
    label: 'Admin',
    shortDesc: 'Edit penuh seluruh data jembatan, tambah/hapus data, ekspor Excel & PDF, serta kelola user.',
    permissions: [
      'Tambah jembatan baru, edit penuh semua kolom, & hapus data',
      'Melihat ringkasan KPI, analitik kendala, & ekspor Excel (.xlsx) + PDF',
      'Mengelola akun pengguna, role, dan password masing-masing user',
    ],
    canCreateBridge: true,
    canEditFull: true,
    canEditWorkerFields: true,
    canDeleteBridge: true,
    canManageUsers: true,
    canViewSummary: true,
    canViewAnalytics: true,
    canExportExcel: true,
    canExportPdf: true,
  },
  [UserRole.PEKERJA]: {
    role: UserRole.PEKERJA,
    label: 'Pekerja',
    shortDesc: 'Hanya menambahkan rod dan memperbarui status terkoneksi beserta kendala.',
    permissions: [
      'Menambahkan atau memperbarui jumlah rod terpasang',
      'Mengubah status Terkoneksi (Finish) / Tidak Terkoneksi & kendala',
      'Tanpa ringkasan, statistik/analitik, ekspor laporan, tambah/hapus jembatan',
    ],
    canCreateBridge: false,
    canEditFull: false,
    canEditWorkerFields: true,
    canDeleteBridge: false,
    canManageUsers: false,
    canViewSummary: false,
    canViewAnalytics: false,
    canExportExcel: false,
    canExportPdf: false,
  },
  [UserRole.USER]: {
    role: UserRole.USER,
    label: 'Pengawas',
    shortDesc: 'Mode Read Only — melihat data, ringkasan, analitik, dan hanya ekspor ke PDF saja.',
    permissions: [
      'Melihat data lapangan, ringkasan KPI, detail pengukuran, & analitik kendala',
      'Hanya dapat mengekspor laporan dalam format PDF saja (tanpa Excel)',
      'Mode baca saja — tidak dapat menambah, mengubah, atau menghapus data',
    ],
    canCreateBridge: false,
    canEditFull: false,
    canEditWorkerFields: false,
    canDeleteBridge: false,
    canManageUsers: false,
    canViewSummary: true,
    canViewAnalytics: true,
    canExportExcel: false,
    canExportPdf: true,
  },
};

export const ROLE_ORDER: UserRole[] = [UserRole.ADMIN, UserRole.PEKERJA, UserRole.USER];

export const DEFAULT_PRESET_USERS: Omit<
  AppUserProfile,
  'createdAt' | 'updatedAt' | 'hasPassword'
>[] = [
  {
    id: 'preset-admin',
    nama: 'Admin Utama',
    jabatan: 'Koordinator Lapangan 20kV',
    role: UserRole.ADMIN,
    aktif: true,
  },
  {
    id: 'preset-pekerja',
    nama: 'Tim Pekerja Lapangan',
    jabatan: 'Regu Pemasangan Rod & Terminasi',
    role: UserRole.PEKERJA,
    aktif: true,
  },
  {
    id: 'preset-user',
    nama: 'Pengawas Lapangan',
    jabatan: 'Pengawas / Monitoring (Read Only)',
    role: UserRole.USER,
    aktif: true,
  },
];
