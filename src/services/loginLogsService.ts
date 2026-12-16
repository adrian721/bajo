import {
  Timestamp,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { LoginLogAction, LoginLogEntry, UserRole } from '../types/user';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';

const LOGIN_LOGS_COLLECTION = 'loginLogs';

function normalizeRole(raw: unknown): UserRole {
  if (raw === UserRole.ADMIN) return UserRole.ADMIN;
  if (raw === UserRole.PEKERJA) return UserRole.PEKERJA;
  return UserRole.USER;
}

function normalizeAction(raw: unknown): LoginLogAction {
  if (raw === 'ganti_akun') return 'ganti_akun';
  if (raw === 'gagal_password') return 'gagal_password';
  if (raw === 'keluar') return 'keluar';
  return 'login';
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

function sanitizeLogId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `usr_${Date.now()}`;
}

export function getCompactDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  let os = 'Desktop';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  return `${os} · ${isStandalone ? 'Aplikasi PWA' : 'Browser'}`.slice(0, 80);
}

export async function recordLoginEvent(input: {
  userId: string;
  nama: string;
  role: UserRole;
  aksi: LoginLogAction;
}): Promise<void> {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${LOGIN_LOGS_COLLECTION}/${id}`;
  const cleanUserId = sanitizeLogId(input.userId);
  const cleanNama = (input.nama.trim() || 'Pengguna').slice(0, 80);

  try {
    await setDoc(doc(db, LOGIN_LOGS_COLLECTION, id), {
      userId: cleanUserId,
      nama: cleanNama,
      role: normalizeRole(input.role),
      aksi: normalizeAction(input.aksi),
      perangkat: getCompactDeviceLabel(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn(`Gagal mencatat log login (${path}):`, error);
  }
}

export function subscribeLoginLogs(
  onData: (logs: LoginLogEntry[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, LOGIN_LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(150),
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          userId: String(raw.userId ?? ''),
          nama: String(raw.nama ?? ''),
          role: normalizeRole(raw.role),
          aksi: normalizeAction(raw.aksi),
          perangkat: String(raw.perangkat ?? 'Browser'),
          createdAt: toIsoString(raw.createdAt),
          hasPendingWrites: d.metadata.hasPendingWrites,
        } satisfies LoginLogEntry;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, LOGIN_LOGS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function clearLoginLogs(logIds: string[]): Promise<void> {
  if (logIds.length === 0) return;
  const batch = writeBatch(db);
  logIds.slice(0, 150).forEach((id) => {
    batch.delete(doc(db, LOGIN_LOGS_COLLECTION, id));
  });
  await batch.commit();
}
