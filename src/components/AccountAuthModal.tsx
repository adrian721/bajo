import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Shield,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { AppUserProfile, ROLE_META, UserRole } from '../types/user';

interface AccountAuthModalProps {
  mode: 'lock' | 'switch';
  users: AppUserProfile[];
  initialUserId?: string;
  isOnline: boolean;
  onVerifyPassword: (userId: string, plainPassword: string) => Promise<boolean>;
  onSetInitialPassword: (userId: string, newPassword: string) => Promise<void>;
  onAuthenticated: (user: AppUserProfile) => void;
  onLogFailedAttempt?: (user: AppUserProfile) => void;
  onClose?: () => void;
}

function getRoleBadgeClass(role: UserRole): string {
  if (role === UserRole.ADMIN) return 'bg-blue-50 text-blue-700 border-blue-200';
  if (role === UserRole.PEKERJA) return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

function getRoleIcon(role: UserRole) {
  if (role === UserRole.ADMIN) return Shield;
  if (role === UserRole.PEKERJA) return Wrench;
  return Eye;
}

export function AccountAuthModal({
  mode,
  users,
  initialUserId,
  isOnline,
  onVerifyPassword,
  onSetInitialPassword,
  onAuthenticated,
  onLogFailedAttempt,
  onClose,
}: AccountAuthModalProps) {
  const activeUsers = users.filter((u) => u.aktif);

  const [selectedUserId, setSelectedUserId] = useState<string>(() => {
    if (initialUserId && activeUsers.some((u) => u.id === initialUserId)) {
      return initialUserId;
    }
    return activeUsers[0]?.id ?? '';
  });

  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (initialUserId && activeUsers.some((u) => u.id === initialUserId)) {
      setSelectedUserId(initialUserId);
    } else if (!activeUsers.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(activeUsers[0]?.id ?? '');
    }
    setPassword('');
    setConfirmPassword('');
    setErrorMsg('');
  }, [initialUserId, users.length]);

  const selectedUser = activeUsers.find((u) => u.id === selectedUserId) ?? activeUsers[0] ?? null;
  const needsPasswordSetup = selectedUser ? !selectedUser.hasPassword : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setErrorMsg('');

    if (needsPasswordSetup) {
      if (password.length < 6) {
        setErrorMsg('Password baru minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi password tidak cocok.');
        return;
      }
      setSubmitting(true);
      try {
        await onSetInitialPassword(selectedUser.id, password);
        onAuthenticated({ ...selectedUser, hasPassword: true });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan password.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setErrorMsg('Masukkan password akun Anda.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onVerifyPassword(selectedUser.id, password);
      if (!ok) {
        onLogFailedAttempt?.(selectedUser);
        setErrorMsg('Password salah. Periksa kembali password Anda.');
        return;
      }
      onAuthenticated(selectedUser);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verifikasi password gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!selectedUser) {
    return null;
  }

  const SelectedIcon = getRoleIcon(selectedUser.role);
  const selectedMeta = ROLE_META[selectedUser.role];

  const cardContent = (
    <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              {mode === 'lock' ? 'Masuk Akun Grounding 20kV' : 'Verifikasi Password Akun'}
            </h2>
            <p className="text-xs text-slate-500">
              {needsPasswordSetup
                ? 'Akun belum memiliki password — atur password terlebih dahulu.'
                : 'Masukkan password masing-masing user untuk melanjutkan.'}
            </p>
          </div>
        </div>
        {mode === 'switch' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Account Selector */}
        {mode === 'lock' ? (
          <div>
            <label htmlFor="auth-user-select" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Pilih Akun Pengguna
            </label>
            <select
              id="auth-user-select"
              value={selectedUser.id}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                setPassword('');
                setConfirmPassword('');
                setErrorMsg('');
              }}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            >
              {activeUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nama} ({ROLE_META[u.role].label})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Selected Account Summary */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700">
              <SelectedIcon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-900">{selectedUser.nama}</div>
              <div className="truncate text-xs text-slate-500">
                {selectedUser.jabatan || selectedMeta.shortDesc}
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${getRoleBadgeClass(
              selectedUser.role,
            )}`}
          >
            {selectedMeta.label}
          </span>
        </div>

        {/* Password Input */}
        <div>
          <label htmlFor="auth-password-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
            {needsPasswordSetup ? 'Password Baru (min. 6 karakter)' : 'Password Akun'}
          </label>
          <div className="relative">
            <KeyRound
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="auth-password-input"
              type={showPassword ? 'text' : 'password'}
              autoFocus
              autoComplete={needsPasswordSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => {
                setErrorMsg('');
                setPassword(e.target.value);
              }}
              placeholder={needsPasswordSetup ? 'Minimal 6 karakter' : 'Masukkan password...'}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {needsPasswordSetup && (
          <div>
            <label htmlFor="auth-password-confirm" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Konfirmasi Password Baru
            </label>
            <input
              id="auth-password-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setErrorMsg('');
                setConfirmPassword(e.target.value);
              }}
              placeholder="Ulangi password baru"
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          {mode === 'switch' && onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[46px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[46px] flex-[1.5] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            {submitting
              ? 'Memproses...'
              : needsPasswordSetup
                ? 'Simpan Password & Masuk'
                : 'Masuk Akun'}
          </button>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          {isOnline
            ? 'Database terhubung otomatis ke Firestore.'
            : 'Mode Offline aktif — verifikasi tetap berjalan dari penyimpanan lokal.'}
        </p>
      </form>
    </div>
  );

  if (mode === 'lock') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-100/80 px-4 py-8">
        <div className="mb-5 text-center">
          <div className="font-display text-xl font-extrabold tracking-tight text-slate-900">
            Grounding 20kV
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Pendataan Lapangan Rod Grounding Jembatan Kabel
          </p>
        </div>
        {cardContent}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Verifikasi Password Akun"
    >
      {cardContent}
    </div>
  );
}
