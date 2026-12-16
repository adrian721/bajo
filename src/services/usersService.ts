import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { SyncMetadata } from '../types/grounding';
import { AppUserProfile, UserRole } from '../types/user';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';
import { hashUserPassword, verifyUserPassword } from '../utils/passwordCrypto';

const USERS_COLLECTION = 'users';

export interface UserWriteOutcome {
  queuedOffline: boolean;
}

interface StoredCredential {
  salt: string;
  hash: string;
}

const credentialStore = new Map<string, StoredCredential>();

async function awaitUserWriteWithOfflineFallback(
  writePromise: Promise<void>,
  operation: OperationType,
  path: string,
): Promise<UserWriteOutcome> {
  const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const timeoutMs = isBrowserOffline ? 150 : 3000;

  let settled = false;
  const guardedPromise = writePromise.then(
    () => {
      settled = true;
      return { queuedOffline: false } satisfies UserWriteOutcome;
    },
    (error) => {
      settled = true;
      handleFirestoreError(error, operation, path);
    },
  );

  guardedPromise.catch((err) => {
    if (settled) {
      console.error('Kesalahan sinkronisasi pengguna Firestore tertunda:', err);
    }
  });

  const fallbackTimer = new Promise<UserWriteOutcome>((resolve) => {
    window.setTimeout(() => {
      resolve({ queuedOffline: true });
    }, timeoutMs);
  });

  return Promise.race([guardedPromise, fallbackTimer]);
}

function normalizeRole(raw: unknown): UserRole {
  if (raw === UserRole.ADMIN) return UserRole.ADMIN;
  if (raw === UserRole.PEKERJA) return UserRole.PEKERJA;
  return UserRole.USER;
}

function sanitizeUserInput(input: {
  nama: string;
  jabatan: string;
  role: UserRole;
  aktif: boolean;
}) {
  return {
    nama: (input.nama.trim() || 'Pengguna Baru').slice(0, 80),
    jabatan: input.jabatan.trim().slice(0, 80),
    role: normalizeRole(input.role),
    aktif: Boolean(input.aktif),
  };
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

function mapUserDoc(
  id: string,
  raw: Record<string, unknown>,
  hasPendingWrites: boolean,
): AppUserProfile {
  const hash = typeof raw.passwordHash === 'string' ? raw.passwordHash : '';
  const salt = typeof raw.passwordSalt === 'string' ? raw.passwordSalt : '';
  credentialStore.set(id, { salt, hash });

  return {
    id,
    nama: String(raw.nama ?? ''),
    jabatan: String(raw.jabatan ?? ''),
    role: normalizeRole(raw.role),
    aktif: typeof raw.aktif === 'boolean' ? raw.aktif : true,
    hasPassword: hash.length === 64 && salt.length === 32,
    createdAt: toIsoString(raw.createdAt),
    updatedAt: toIsoString(raw.updatedAt),
    hasPendingWrites,
  };
}

export async function verifyStoredUserPassword(
  userId: string,
  plainPassword: string,
): Promise<boolean> {
  const cred = credentialStore.get(userId);
  if (!cred || !cred.salt || !cred.hash) {
    return false;
  }
  return verifyUserPassword(plainPassword, cred.salt, cred.hash);
}

export function subscribeUsers(
  onData: (users: AppUserProfile[], meta: SyncMetadata) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(collection(db, USERS_COLLECTION), limit(200));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const seenIds = new Set<string>();
      let pendingCount = 0;
      const items = snapshot.docs.map((d) => {
        seenIds.add(d.id);
        const pending = d.metadata.hasPendingWrites;
        if (pending) pendingCount += 1;
        return mapUserDoc(d.id, d.data() as Record<string, unknown>, pending);
      });

      for (const existingKey of credentialStore.keys()) {
        if (!seenIds.has(existingKey)) {
          credentialStore.delete(existingKey);
        }
      }

      const roleRank: Record<UserRole, number> = {
        [UserRole.ADMIN]: 0,
        [UserRole.PEKERJA]: 1,
        [UserRole.USER]: 2,
      };
      items.sort((a, b) => {
        const rankDiff = roleRank[a.role] - roleRank[b.role];
        if (rankDiff !== 0) return rankDiff;
        return a.nama.localeCompare(b.nama, undefined, { sensitivity: 'base' });
      });

      onData(items, {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites || pendingCount > 0,
        pendingCount,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, USERS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createAppUser(input: {
  nama: string;
  jabatan: string;
  role: UserRole;
  aktif: boolean;
  password: string;
}): Promise<UserWriteOutcome & { id: string }> {
  const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${USERS_COLLECTION}/${id}`;
  const clean = sanitizeUserInput(input);
  const { passwordHash, passwordSalt } = await hashUserPassword(input.password);

  credentialStore.set(id, { salt: passwordSalt, hash: passwordHash });

  const outcome = await awaitUserWriteWithOfflineFallback(
    setDoc(doc(db, USERS_COLLECTION, id), {
      ...clean,
      passwordHash,
      passwordSalt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path,
  );

  return { id, ...outcome };
}

export async function updateAppUser(
  id: string,
  input: {
    nama: string;
    jabatan: string;
    role: UserRole;
    aktif: boolean;
    newPassword?: string;
  },
): Promise<UserWriteOutcome> {
  const path = `${USERS_COLLECTION}/${id}`;
  const clean = sanitizeUserInput(input);
  const trimmedNewPassword = input.newPassword?.trim() ?? '';

  let passwordHash = credentialStore.get(id)?.hash ?? '';
  let passwordSalt = credentialStore.get(id)?.salt ?? '';

  if (trimmedNewPassword.length > 0) {
    const hashed = await hashUserPassword(trimmedNewPassword);
    passwordHash = hashed.passwordHash;
    passwordSalt = hashed.passwordSalt;
    credentialStore.set(id, { salt: passwordSalt, hash: passwordHash });
  }

  return awaitUserWriteWithOfflineFallback(
    updateDoc(doc(db, USERS_COLLECTION, id), {
      ...clean,
      passwordHash,
      passwordSalt,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function setUserPassword(
  id: string,
  newPassword: string,
): Promise<UserWriteOutcome> {
  const path = `${USERS_COLLECTION}/${id}`;
  const { passwordHash, passwordSalt } = await hashUserPassword(newPassword);
  credentialStore.set(id, { salt: passwordSalt, hash: passwordHash });

  return awaitUserWriteWithOfflineFallback(
    updateDoc(doc(db, USERS_COLLECTION, id), {
      passwordHash,
      passwordSalt,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function deleteAppUser(id: string): Promise<UserWriteOutcome> {
  const path = `${USERS_COLLECTION}/${id}`;
  credentialStore.delete(id);
  return awaitUserWriteWithOfflineFallback(
    deleteDoc(doc(db, USERS_COLLECTION, id)),
    OperationType.DELETE,
    path,
  );
}

export async function seedDefaultUsersWithPasswords(
  entries: Array<{
    nama: string;
    jabatan: string;
    role: UserRole;
    password: string;
  }>,
): Promise<UserWriteOutcome & { primaryAdminId: string }> {
  const batch = writeBatch(db);
  let primaryAdminId = '';

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const id = `usr_default_${entry.role}_${idx + 1}`;
    if (entry.role === UserRole.ADMIN && !primaryAdminId) {
      primaryAdminId = id;
    }
    const clean = sanitizeUserInput({
      nama: entry.nama,
      jabatan: entry.jabatan,
      role: entry.role,
      aktif: true,
    });
    const { passwordHash, passwordSalt } = await hashUserPassword(entry.password);
    credentialStore.set(id, { salt: passwordSalt, hash: passwordHash });

    batch.set(doc(db, USERS_COLLECTION, id), {
      ...clean,
      passwordHash,
      passwordSalt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const outcome = await awaitUserWriteWithOfflineFallback(
    batch.commit(),
    OperationType.WRITE,
    USERS_COLLECTION,
  );

  return { ...outcome, primaryAdminId };
}
