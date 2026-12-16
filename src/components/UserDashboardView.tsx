import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppUserProfile,
  DEFAULT_PRESET_USERS,
  LoginLogAction,
  LoginLogEntry,
  ROLE_META,
  ROLE_ORDER,
  UserRole,
} from '../types/user';

interface UserDashboardViewProps {
  users: AppUserProfile[];
  loadingUsers: boolean;
  loginLogs: LoginLogEntry[];
  loadingLoginLogs: boolean;
  activeUser: AppUserProfile;
  activeRole: UserRole;
  savingUser: boolean;
  onRequestSwitchUser: (user: AppUserProfile) => void;
  onLockSession: () => void;
  onCreateUser: (input: {
    nama: string;
    jabatan: string;
    role: UserRole;
    aktif: boolean;
    password: string;
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    input: {
      nama: string;
      jabatan: string;
      role: UserRole;
      aktif: boolean;
      newPassword?: string;
    },
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onSeedDefaultUsers: (
    entries: Array<{
      nama: string;
      jabatan: string;
      role: UserRole;
      password: string;
    }>,
  ) => Promise<void>;
  onClearLoginLogs: () => Promise<void>;
}

interface AddUserFormState {
  nama: string;
  jabatan: string;
  role: UserRole;
  aktif: boolean;
  password: string;
  confirmPassword: string;
}

interface EditUserFormState {
  nama: string;
  jabatan: string;
  role: UserRole;
  aktif: boolean;
  newPassword: string;
}

const EMPTY_ADD_FORM: AddUserFormState = {
  nama: '',
  jabatan: '',
  role: UserRole.PEKERJA,
  aktif: true,
  password: '',
  confirmPassword: '',
};

const EMPTY_EDIT_FORM: EditUserFormState = {
  nama: '',
  jabatan: '',
  role: UserRole.PEKERJA,
  aktif: true,
  newPassword: '',
};

function getRoleIcon(role: UserRole) {
  if (role === UserRole.ADMIN) return Shield;
  if (role === UserRole.PEKERJA) return Wrench;
  return Eye;
}

function getRoleTone(role: UserRole) {
  if (role === UserRole.ADMIN) {
    return {
      text: 'text-blue-700',
      softBg: 'bg-blue-50',
      border: 'border-blue-200',
      activeBtn: 'bg-blue-700 text-white',
    };
  }
  if (role === UserRole.PEKERJA) {
    return {
      text: 'text-amber-800',
      softBg: 'bg-amber-50',
      border: 'border-amber-200',
      activeBtn: 'bg-amber-600 text-white',
    };
  }
  return {
    text: 'text-slate-700',
    softBg: 'bg-slate-100',
    border: 'border-slate-300',
    activeBtn: 'bg-slate-900 text-white',
  };
}

export function UserDashboardView({
  users,
  loadingUsers,
  loginLogs,
  loadingLoginLogs,
  activeUser,
  activeRole,
  savingUser,
  onRequestSwitchUser,
  onLockSession,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onSeedDefaultUsers,
  onClearLoginLogs,
}: UserDashboardViewProps) {
  const isAdmin = activeRole === UserRole.ADMIN;
  const activeMeta = ROLE_META[activeRole];

  const [roleFilter, setRoleFilter] = useState<'semua' | UserRole>('semua');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [logFilter, setLogFilter] = useState<'semua' | LoginLogAction>('semua');
  const [confirmClearLogs, setConfirmClearLogs] = useState<boolean>(false);

  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [addForm, setAddForm] = useState<AddUserFormState>(EMPTY_ADD_FORM);
  const [showAddPass, setShowAddPass] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditUserFormState>(EMPTY_EDIT_FORM);
  const [showEditPass, setShowEditPass] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [showStarterSetup, setShowStarterSetup] = useState<boolean>(false);
  const [starterPasswords, setStarterPasswords] = useState<Record<UserRole, string>>({
    [UserRole.ADMIN]: '',
    [UserRole.PEKERJA]: '',
    [UserRole.USER]: '',
  });
  const [showStarterPass, setShowStarterPass] = useState<boolean>(false);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'semua') return loginLogs;
    return loginLogs.filter((item) => item.aksi === logFilter);
  }, [loginLogs, logFilter]);

  const roleCounts = useMemo(() => {
    return {
      [UserRole.ADMIN]: users.filter((u) => u.role === UserRole.ADMIN).length,
      [UserRole.PEKERJA]: users.filter((u) => u.role === UserRole.PEKERJA).length,
      [UserRole.USER]: users.filter((u) => u.role === UserRole.USER).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'semua' && u.role !== roleFilter) return false;
      if (q) {
        const matches =
          u.nama.toLowerCase().includes(q) ||
          u.jabatan.toLowerCase().includes(q) ||
          ROLE_META[u.role].label.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [users, roleFilter, searchQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!addForm.nama.trim()) {
      setFormError('Nama pengguna wajib diisi.');
      return;
    }
    if (addForm.password.length < 6) {
      setFormError('Password user minimal 6 karakter.');
      return;
    }
    if (addForm.password !== addForm.confirmPassword) {
      setFormError('Konfirmasi password tidak cocok.');
      return;
    }
    setFormError('');
    await onCreateUser({
      nama: addForm.nama,
      jabatan: addForm.jabatan,
      role: addForm.role,
      aktif: addForm.aktif,
      password: addForm.password,
    });
    setAddForm(EMPTY_ADD_FORM);
    setShowAddForm(false);
  };

  const startEdit = (u: AppUserProfile) => {
    if (!isAdmin) return;
    setConfirmDeleteId(null);
    setEditingId(u.id);
    setEditForm({
      nama: u.nama,
      jabatan: u.jabatan,
      role: u.role,
      aktif: u.aktif,
      newPassword: '',
    });
    setShowEditPass(false);
    setFormError('');
  };

  const handleEditSave = async (id: string) => {
    if (!isAdmin) return;
    if (!editForm.nama.trim()) {
      setFormError('Nama pengguna tidak boleh kosong.');
      return;
    }
    if (editForm.newPassword.trim().length > 0 && editForm.newPassword.trim().length < 6) {
      setFormError('Password baru minimal 6 karakter (atau kosongkan jika tidak diubah).');
      return;
    }
    setFormError('');
    await onUpdateUser(id, {
      nama: editForm.nama,
      jabatan: editForm.jabatan,
      role: editForm.role,
      aktif: editForm.aktif,
      newPassword: editForm.newPassword.trim() || undefined,
    });
    setEditingId(null);
  };

  const handleStarterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    for (const preset of DEFAULT_PRESET_USERS) {
      const pw = starterPasswords[preset.role] ?? '';
      if (pw.length < 6) {
        setFormError(`Password untuk ${ROLE_META[preset.role].label} minimal 6 karakter.`);
        return;
      }
    }
    setFormError('');
    await onSeedDefaultUsers(
      DEFAULT_PRESET_USERS.map((preset) => ({
        nama: preset.nama,
        jabatan: preset.jabatan,
        role: preset.role,
        password: starterPasswords[preset.role],
      })),
    );
    setStarterPasswords({
      [UserRole.ADMIN]: '',
      [UserRole.PEKERJA]: '',
      [UserRole.USER]: '',
    });
    setShowStarterSetup(false);
  };

  const ActiveIcon = getRoleIcon(activeRole);
  const activeTone = getRoleTone(activeRole);

  return (
    <div className="space-y-5">
      {/* Active Session Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${activeTone.softBg} ${activeTone.text}`}
            >
              <ActiveIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Akun Aktif</span>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${activeTone.text}`}>
                  Role {activeMeta.label}
                </span>
                {activeUser.id && !activeUser.id.startsWith('preset-') && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        activeUser.hasPassword ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      <KeyRound className="h-3 w-3" aria-hidden="true" />
                      {activeUser.hasPassword ? 'Terproteksi Password' : 'Password Belum Diatur'}
                    </span>
                  </>
                )}
              </div>
              <h2 className="mt-0.5 truncate text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                {activeUser.nama}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {activeUser.jabatan ? `${activeUser.jabatan} · ` : ''}
                {activeMeta.shortDesc}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {users.length > 0 && !activeUser.hasPassword && !activeUser.id.startsWith('preset-') && (
              <button
                type="button"
                onClick={() => onRequestSwitchUser(activeUser)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Atur Password Saya
              </button>
            )}
            {users.some((u) => u.aktif && u.hasPassword) && (
              <button
                type="button"
                onClick={onLockSession}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <LogOut className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Keluar / Ganti Akun
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Role Permissions Overview Strip (3 Columns) */}
      <section
        aria-label="Ringkasan Hak Akses Role"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        {ROLE_ORDER.map((role) => {
          const meta = ROLE_META[role];
          const tone = getRoleTone(role);
          const Icon = getRoleIcon(role);
          const isCurrent = activeRole === role;

          return (
            <article
              key={role}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-4 transition-colors ${
                isCurrent ? `${tone.border} ring-1 ring-slate-900/5` : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.softBg} ${tone.text}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{meta.label}</h3>
                      <p className="font-mono text-[11px] tabular-nums text-slate-500">
                        {roleCounts[role]} akun terdaftar
                      </p>
                    </div>
                  </div>
                  {isCurrent && (
                    <span className={`text-xs font-semibold ${tone.text}`}>
                      Sedang Dipakai
                    </span>
                  )}
                </div>

                <ul className="mt-3.5 space-y-1.5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">
                  {meta.permissions.map((perm) => (
                    <li key={perm} className="flex items-start gap-2">
                      <Check
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${tone.text}`}
                        aria-hidden="true"
                      />
                      <span>{perm}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </section>

      {/* User Directory & Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Users className="h-4 w-4 text-slate-600" aria-hidden="true" />
              Daftar Pengguna &amp; Password Akun
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isAdmin
                ? 'Admin dapat menambah akun beserta password masing-masing user, mengubah role (Admin / Pekerja / Pengawas), atau mengganti password.'
                : 'Pilih akun di bawah dan masukkan password akun untuk berpindah pengguna.'}
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setShowAddForm((prev) => !prev);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showAddForm ? 'Tutup Form' : 'Tambah Pengguna'}
            </button>
          )}
        </div>

        {formError && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              {formError}
            </span>
            <button
              type="button"
              onClick={() => setFormError('')}
              className="text-rose-700 hover:text-rose-900"
              aria-label="Tutup peringatan"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Admin: Add User Form */}
        {isAdmin && showAddForm && (
          <form
            onSubmit={handleCreateSubmit}
            className="mt-4 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Tambah Pengguna Baru</span>
              <button
                type="button"
                onClick={() => setShowAddPass((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                {showAddPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showAddPass ? 'Sembunyikan Password' : 'Lihat Password'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="user-add-nama" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Nama Pengguna *
                </label>
                <input
                  id="user-add-nama"
                  type="text"
                  required
                  value={addForm.nama}
                  onChange={(e) => setAddForm({ ...addForm, nama: e.target.value })}
                  placeholder="Contoh: Budi Santoso"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="user-add-jabatan" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Regu / Jabatan
                </label>
                <input
                  id="user-add-jabatan"
                  type="text"
                  value={addForm.jabatan}
                  onChange={(e) => setAddForm({ ...addForm, jabatan: e.target.value })}
                  placeholder="Regu Lapangan G2"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="user-add-role" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Role Akses *
                </label>
                <select
                  id="user-add-role"
                  value={addForm.role}
                  onChange={(e) => setAddForm({ ...addForm, role: e.target.value as UserRole })}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  <option value={UserRole.ADMIN}>Admin (Edit Full)</option>
                  <option value={UserRole.PEKERJA}>Pekerja (Rod, Status &amp; Kendala)</option>
                  <option value={UserRole.USER}>Pengawas (Read Only · PDF Saja)</option>
                </select>
              </div>

              <div>
                <label htmlFor="user-add-password" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Password Akun * (min. 6 karakter)
                </label>
                <input
                  id="user-add-password"
                  type={showAddPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={addForm.password}
                  onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                  placeholder="Minimal 6 karakter"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="user-add-confirm" className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Konfirmasi Password *
                </label>
                <input
                  id="user-add-confirm"
                  type={showAddPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={addForm.confirmPassword}
                  onChange={(e) => setAddForm({ ...addForm, confirmPassword: e.target.value })}
                  placeholder="Ulangi password"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  disabled={savingUser}
                  className="min-h-[44px] flex-1 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingUser ? 'Menyimpan...' : 'Simpan User'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama atau regu..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setRoleFilter('semua')}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                roleFilter === 'semua'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              Semua ({users.length})
            </button>
            {ROLE_ORDER.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  roleFilter === role
                    ? getRoleTone(role).activeBtn
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {ROLE_META[role].label} ({roleCounts[role]})
              </button>
            ))}
          </div>
        </div>

        {/* Users List / Empty State */}
        <div className="mt-4">
          {loadingUsers ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-6">
              <div className="text-center">
                <p className="text-sm font-bold text-slate-900">
                  Belum ada daftar pengguna di Firestore
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Buat pengguna satu per satu lewat tombol <strong>Tambah Pengguna</strong> atau atur password awal untuk 3 akun role standar (Admin, Pekerja, Pengawas).
                </p>
                {isAdmin && !showStarterSetup && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setShowStarterSetup(true);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <UserCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
                      Siapkan 3 Akun Standar + Password
                    </button>
                  </div>
                )}
              </div>

              {isAdmin && showStarterSetup && (
                <form
                  onSubmit={handleStarterSubmit}
                  className="mx-auto mt-5 max-w-2xl space-y-3 rounded-2xl border border-blue-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Atur Password Awal 3 Akun Standar (min. 6 karakter)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowStarterPass((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      {showStarterPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showStarterPass ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {DEFAULT_PRESET_USERS.map((preset) => (
                      <div key={preset.role}>
                        <label
                          htmlFor={`starter-pw-${preset.role}`}
                          className="mb-1 block text-[11px] font-semibold text-slate-700"
                        >
                          {preset.nama} ({ROLE_META[preset.role].label}) *
                        </label>
                        <input
                          id={`starter-pw-${preset.role}`}
                          type={showStarterPass ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={starterPasswords[preset.role]}
                          onChange={(e) =>
                            setStarterPasswords((prev) => ({
                              ...prev,
                              [preset.role]: e.target.value,
                            }))
                          }
                          placeholder="Min. 6 karakter"
                          className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowStarterSetup(false)}
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingUser}
                      className="min-h-[40px] rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      {savingUser ? 'Menyimpan...' : 'Buat 3 Akun & Aktifkan Password'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Tidak ada pengguna yang cocok dengan filter pencarian.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredUsers.map((u) => {
                const isEditing = editingId === u.id;
                const isSelected = activeUser.id === u.id;
                const tone = getRoleTone(u.role);
                const meta = ROLE_META[u.role];

                if (isEditing && isAdmin) {
                  return (
                    <div key={u.id} className="space-y-3 bg-blue-50/30 p-3.5">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                        <input
                          type="text"
                          value={editForm.nama}
                          onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })}
                          aria-label="Nama pengguna"
                          placeholder="Nama pengguna"
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                        />
                        <input
                          type="text"
                          value={editForm.jabatan}
                          onChange={(e) => setEditForm({ ...editForm, jabatan: e.target.value })}
                          placeholder="Jabatan / Regu"
                          aria-label="Jabatan"
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        />
                        <select
                          value={editForm.role}
                          onChange={(e) =>
                            setEditForm({ ...editForm, role: e.target.value as UserRole })
                          }
                          aria-label="Role"
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                        >
                          <option value={UserRole.ADMIN}>Admin (Edit Full)</option>
                          <option value={UserRole.PEKERJA}>Pekerja (Rod, Status &amp; Kendala)</option>
                          <option value={UserRole.USER}>Pengawas (Read Only · PDF)</option>
                        </select>
                        <div className="relative">
                          <input
                            type={showEditPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={editForm.newPassword}
                            onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                            placeholder={u.hasPassword ? 'Password baru (opsional)' : 'Set password (min 6)'}
                            aria-label="Password baru"
                            className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-3 pr-9 text-xs text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditPass((prev) => !prev)}
                            aria-label={showEditPass ? 'Sembunyikan password' : 'Lihat password'}
                            className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-700"
                          >
                            {showEditPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                        <label className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={editForm.aktif}
                            onChange={(e) => setEditForm({ ...editForm, aktif: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700"
                          />
                          Akun Aktif
                        </label>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingUser}
                          onClick={() => void handleEditSave(u.id)}
                          className="min-h-[38px] rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          Simpan Perubahan
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={u.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {u.nama}
                        </span>
                        <span className={`text-xs font-semibold ${tone.text}`}>
                          · {meta.label}
                        </span>
                        {u.hasPassword ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Password aktif
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-700">
                            · Belum ada password
                          </span>
                        )}
                        {!u.aktif && (
                          <span className="text-xs font-semibold text-rose-600">
                            · Nonaktif
                          </span>
                        )}
                        {u.hasPendingWrites && (
                          <span className="text-[11px] font-semibold text-amber-700">
                            · Menunggu sinkron
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {u.jabatan || meta.shortDesc}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!u.aktif || isSelected}
                        onClick={() => onRequestSwitchUser(u)}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                            : !u.aktif
                              ? 'border border-slate-200 bg-slate-50 text-slate-400'
                              : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                            Sedang Aktif
                          </>
                        ) : (
                          <>
                            <KeyRound className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                            {u.hasPassword ? 'Masuk Akun' : 'Atur Password & Masuk'}
                          </>
                        )}
                      </button>

                      {isAdmin && (
                        <>
                          {confirmDeleteId === u.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingUser}
                                onClick={async () => {
                                  await onDeleteUser(u.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[40px] rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEdit(u)}
                                aria-label={`Edit ${u.nama}`}
                                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(u.id)}
                                aria-label={`Hapus ${u.nama}`}
                                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Admin Only: Riwayat Login (Log Login) */}
      {isAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Clock className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Riwayat Login (Log Aktivitas Akun)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Catatan aktivitas masuk, pindah akun, keluar, dan percobaan password salah (khusus Admin).
              </p>
            </div>

            {loginLogs.length > 0 && (
              <div className="shrink-0">
                {confirmClearLogs ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingUser}
                      onClick={async () => {
                        await onClearLoginLogs();
                        setConfirmClearLogs(false);
                      }}
                      className="min-h-[38px] rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Ya, Bersihkan ({loginLogs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearLogs(false)}
                      className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLogs(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Bersihkan Log
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'semua', label: `Semua (${loginLogs.length})` },
                { id: 'login', label: 'Masuk Akun' },
                { id: 'ganti_akun', label: 'Ganti Akun' },
                { id: 'gagal_password', label: 'Password Salah' },
                { id: 'keluar', label: 'Keluar' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLogFilter(item.id)}
                className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  logFilter === item.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {loadingLoginLogs ? (
              <div className="space-y-2">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
                Belum ada catatan log login pada kategori ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredLogs.map((log) => {
                  const roleTone = getRoleTone(log.role);
                  const formattedTime = new Date(log.createdAt).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  let aksiLabel = 'Masuk Akun';
                  let aksiClass = 'text-emerald-700 bg-emerald-50 border-emerald-200';
                  if (log.aksi === 'ganti_akun') {
                    aksiLabel = 'Ganti Akun';
                    aksiClass = 'text-blue-700 bg-blue-50 border-blue-200';
                  } else if (log.aksi === 'gagal_password') {
                    aksiLabel = 'Password Salah';
                    aksiClass = 'text-rose-700 bg-rose-50 border-rose-200';
                  } else if (log.aksi === 'keluar') {
                    aksiLabel = 'Keluar';
                    aksiClass = 'text-slate-700 bg-slate-100 border-slate-200';
                  }

                  return (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${aksiClass}`}
                        >
                          {aksiLabel}
                        </span>
                        <span className="truncate text-sm font-bold text-slate-900">
                          {log.nama}
                        </span>
                        <span className={`text-xs font-semibold ${roleTone.text}`}>
                          · {ROLE_META[log.role].label}
                        </span>
                        {log.hasPendingWrites && (
                          <span className="text-[11px] font-semibold text-amber-700">
                            · Menunggu sinkron
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                        <span>{log.perangkat}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formattedTime}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
