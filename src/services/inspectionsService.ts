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
import {
  ConnectionStatus,
  GroundingRecord,
  INITIAL_SAMPLE_RECORDS,
  IssueCategory,
  SyncMetadata,
  getTodayIsoDate,
} from '../types/grounding';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';

const COLLECTION_NAME = 'inspections';
const DEFAULT_OWNER_ID = 'tim-lapangan';

export interface WriteOutcome {
  queuedOffline: boolean;
}

async function awaitWriteWithOfflineFallback(
  writePromise: Promise<void>,
  operation: OperationType,
  path: string,
): Promise<WriteOutcome> {
  const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const timeoutMs = isBrowserOffline ? 150 : 3000;

  let settled = false;
  const guardedPromise = writePromise.then(
    () => {
      settled = true;
      return { queuedOffline: false } satisfies WriteOutcome;
    },
    (error) => {
      settled = true;
      handleFirestoreError(error, operation, path);
    },
  );

  // Ensure background sync errors never cause unhandled promise rejections
  guardedPromise.catch((err) => {
    if (settled) {
      console.error('Kesalahan sinkronisasi Firestore tertunda:', err);
    }
  });

  const fallbackTimer = new Promise<WriteOutcome>((resolve) => {
    window.setTimeout(() => {
      resolve({ queuedOffline: true });
    }, timeoutMs);
  });

  return Promise.race([guardedPromise, fallbackTimer]);
}

function clampNumber(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function sanitizeOhm(val: number | null): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  return Math.round(clampNumber(val, 0, 9999) * 100) / 100;
}

function sanitizeDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : getTodayIsoDate();
}

export function sanitizeInspectionInput(
  data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
) {
  const status =
    data.status === ConnectionStatus.DISCONNECTED
      ? ConnectionStatus.DISCONNECTED
      : ConnectionStatus.CONNECTED;

  const kendala =
    status === ConnectionStatus.CONNECTED
      ? IssueCategory.NONE
      : (data.kendala ?? IssueCategory.NONE);

  const kendalaLainnya =
    status === ConnectionStatus.DISCONNECTED && kendala === IssueCategory.LAINNYA
      ? data.kendalaLainnya.trim().slice(0, 200) || 'Kendala lainnya'
      : '';

  const rawBentang = Number(data.bentang);
  const safeBentang = Number.isFinite(rawBentang) ? clampNumber(rawBentang, 0, 5000) : 0;

  const rawRod = Number(data.jumlahRod);
  const safeRod = Number.isFinite(rawRod) ? Math.round(clampNumber(rawRod, 0, 200)) : 0;

  return {
    kodeJembatan: (data.kodeJembatan.trim().toUpperCase() || 'JK-20KV').slice(0, 40),
    lokasi: data.lokasi.trim().slice(0, 160),
    bentang: Math.round(safeBentang * 100) / 100,
    jumlahRod: safeRod,
    status,
    kendala,
    kendalaLainnya,
    f1a: sanitizeOhm(data.f1a),
    f1b: sanitizeOhm(data.f1b),
    f2a: sanitizeOhm(data.f2a),
    f2b: sanitizeOhm(data.f2b),
    catatan: data.catatan.trim().slice(0, 300),
    tanggalUkur: sanitizeDate(data.tanggalUkur),
  };
}

function mapSnapshotDoc(
  id: string,
  raw: Record<string, unknown>,
  hasPendingWrites: boolean,
): GroundingRecord {
  const updatedAtRaw = raw.updatedAt;
  let updatedAt = new Date().toISOString();
  if (updatedAtRaw instanceof Timestamp) {
    updatedAt = updatedAtRaw.toDate().toISOString();
  } else if (typeof updatedAtRaw === 'string') {
    updatedAt = updatedAtRaw;
  }

  return {
    id,
    kodeJembatan: String(raw.kodeJembatan ?? ''),
    lokasi: String(raw.lokasi ?? ''),
    bentang: Number(raw.bentang ?? 0),
    jumlahRod: Number(raw.jumlahRod ?? 0),
    status:
      raw.status === ConnectionStatus.DISCONNECTED
        ? ConnectionStatus.DISCONNECTED
        : ConnectionStatus.CONNECTED,
    kendala: (raw.kendala as IssueCategory) ?? IssueCategory.NONE,
    kendalaLainnya: String(raw.kendalaLainnya ?? ''),
    f1a: typeof raw.f1a === 'number' ? raw.f1a : null,
    f1b: typeof raw.f1b === 'number' ? raw.f1b : null,
    f2a: typeof raw.f2a === 'number' ? raw.f2a : null,
    f2b: typeof raw.f2b === 'number' ? raw.f2b : null,
    catatan: String(raw.catatan ?? ''),
    tanggalUkur: String(raw.tanggalUkur ?? getTodayIsoDate()),
    updatedAt,
    hasPendingWrites,
  };
}

export function subscribeInspections(
  onData: (records: GroundingRecord[], meta: SyncMetadata) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COLLECTION_NAME),
    limit(500),
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      let pendingCount = 0;
      const items = snapshot.docs.map((d) => {
        const pending = d.metadata.hasPendingWrites;
        if (pending) pendingCount += 1;
        return mapSnapshotDoc(d.id, d.data() as Record<string, unknown>, pending);
      });
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items, {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites || pendingCount > 0,
        pendingCount,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createInspection(
  data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
): Promise<WriteOutcome & { id: string }> {
  const id = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${COLLECTION_NAME}/${id}`;
  const clean = sanitizeInspectionInput(data);

  const outcome = await awaitWriteWithOfflineFallback(
    setDoc(doc(db, COLLECTION_NAME, id), {
      ...clean,
      ownerId: DEFAULT_OWNER_ID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    OperationType.CREATE,
    path,
  );

  return { id, ...outcome };
}

export async function updateInspection(
  id: string,
  data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
): Promise<WriteOutcome> {
  const path = `${COLLECTION_NAME}/${id}`;
  const clean = sanitizeInspectionInput(data);

  return awaitWriteWithOfflineFallback(
    updateDoc(doc(db, COLLECTION_NAME, id), {
      ...clean,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function updateQuickMeasurements(
  id: string,
  points: Pick<GroundingRecord, 'f1a' | 'f1b' | 'f2a' | 'f2b'>,
): Promise<WriteOutcome> {
  const path = `${COLLECTION_NAME}/${id}`;
  return awaitWriteWithOfflineFallback(
    updateDoc(doc(db, COLLECTION_NAME, id), {
      f1a: sanitizeOhm(points.f1a),
      f1b: sanitizeOhm(points.f1b),
      f2a: sanitizeOhm(points.f2a),
      f2b: sanitizeOhm(points.f2b),
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function updateWorkerInspection(
  id: string,
  payload: Pick<GroundingRecord, 'jumlahRod' | 'status' | 'kendala' | 'kendalaLainnya'>,
): Promise<WriteOutcome> {
  const path = `${COLLECTION_NAME}/${id}`;
  const status =
    payload.status === ConnectionStatus.DISCONNECTED
      ? ConnectionStatus.DISCONNECTED
      : ConnectionStatus.CONNECTED;
  const kendala =
    status === ConnectionStatus.CONNECTED
      ? IssueCategory.NONE
      : (payload.kendala ?? IssueCategory.NONE);
  const kendalaLainnya =
    status === ConnectionStatus.DISCONNECTED && kendala === IssueCategory.LAINNYA
      ? payload.kendalaLainnya.trim().slice(0, 200) || 'Kendala lainnya'
      : '';
  const rawRod = Number(payload.jumlahRod);
  const safeRod = Number.isFinite(rawRod) ? Math.round(clampNumber(rawRod, 0, 200)) : 0;

  return awaitWriteWithOfflineFallback(
    updateDoc(doc(db, COLLECTION_NAME, id), {
      jumlahRod: safeRod,
      status,
      kendala,
      kendalaLainnya,
      updatedAt: serverTimestamp(),
    }),
    OperationType.UPDATE,
    path,
  );
}

export async function deleteInspection(id: string): Promise<WriteOutcome> {
  const path = `${COLLECTION_NAME}/${id}`;
  return awaitWriteWithOfflineFallback(
    deleteDoc(doc(db, COLLECTION_NAME, id)),
    OperationType.DELETE,
    path,
  );
}

export async function seedSampleInspections(): Promise<WriteOutcome> {
  const batch = writeBatch(db);
  INITIAL_SAMPLE_RECORDS.slice(0, 8).forEach((sample, idx) => {
    const id = `sample_${Date.now()}_${idx}`;
    const clean = sanitizeInspectionInput({
      kodeJembatan: sample.kodeJembatan,
      lokasi: sample.lokasi,
      bentang: sample.bentang,
      jumlahRod: sample.jumlahRod,
      status: sample.status,
      kendala: sample.kendala,
      kendalaLainnya: sample.kendalaLainnya,
      f1a: sample.f1a,
      f1b: sample.f1b,
      f2a: sample.f2a,
      f2b: sample.f2b,
      catatan: sample.catatan,
      tanggalUkur: sample.tanggalUkur,
    });
    batch.set(doc(db, COLLECTION_NAME, id), {
      ...clean,
      ownerId: DEFAULT_OWNER_ID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  return awaitWriteWithOfflineFallback(
    batch.commit(),
    OperationType.WRITE,
    COLLECTION_NAME,
  );
}
