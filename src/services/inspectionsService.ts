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
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  ConnectionStatus,
  GroundingRecord,
  INITIAL_SAMPLE_RECORDS,
  IssueCategory,
  getTodayIsoDate,
} from '../types/grounding';
import { G4_PDF_RECORDS } from '../data/g4PdfData';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrors';

const COLLECTION_NAME = 'inspections';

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

function mapSnapshotDoc(id: string, raw: Record<string, unknown>): GroundingRecord {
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
  };
}

export function subscribeInspections(
  uid: string,
  onData: (records: GroundingRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COLLECTION_NAME),
    where('ownerId', '==', uid),
    limit(300),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapSnapshotDoc(d.id, d.data() as Record<string, unknown>),
      );
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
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
  uid: string,
  data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
): Promise<string> {
  const id = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${COLLECTION_NAME}/${id}`;
  const clean = sanitizeInspectionInput(data);

  try {
    await setDoc(doc(db, COLLECTION_NAME, id), {
      ...clean,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInspection(
  id: string,
  data: Omit<GroundingRecord, 'id' | 'updatedAt'>,
): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  const clean = sanitizeInspectionInput(data);

  try {
    await updateDoc(doc(db, COLLECTION_NAME, id), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateQuickMeasurements(
  id: string,
  points: Pick<GroundingRecord, 'f1a' | 'f1b' | 'f2a' | 'f2b'>,
): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, id), {
      f1a: sanitizeOhm(points.f1a),
      f1b: sanitizeOhm(points.f1b),
      f2a: sanitizeOhm(points.f2a),
      f2b: sanitizeOhm(points.f2b),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInspection(id: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleInspections(uid: string): Promise<void> {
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
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTION_NAME);
  }
}

export async function importG4PdfRecords(
  uid: string,
  existingRecords: GroundingRecord[],
): Promise<{ inserted: number; skipped: number }> {
  const existingKeys = new Set(
    existingRecords.map(
      (r) => `${r.kodeJembatan.trim().toUpperCase()}|${r.lokasi.trim().toLowerCase()}`,
    ),
  );

  const toInsert = G4_PDF_RECORDS.filter((row) => {
    const key = `${row.kodeJembatan.trim().toUpperCase()}|${row.lokasi.trim().toLowerCase()}`;
    return !existingKeys.has(key);
  });

  if (toInsert.length === 0) {
    return { inserted: 0, skipped: G4_PDF_RECORDS.length };
  }

  const batch = writeBatch(db);
  const stamp = Date.now();
  toInsert.forEach((row, idx) => {
    const id = `g4_${stamp}_${idx}`;
    const clean = sanitizeInspectionInput(row);
    batch.set(doc(db, COLLECTION_NAME, id), {
      ...clean,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return {
      inserted: toInsert.length,
      skipped: G4_PDF_RECORDS.length - toInsert.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTION_NAME);
  }
}

export async function resetAllJumlahRodToZero(
  records: GroundingRecord[],
): Promise<number> {
  const targets = records.filter((r) => r.jumlahRod !== 0);
  if (targets.length === 0) return 0;

  const batch = writeBatch(db);
  targets.forEach((rec) => {
    batch.update(doc(db, COLLECTION_NAME, rec.id), {
      jumlahRod: 0,
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COLLECTION_NAME);
  }
}
