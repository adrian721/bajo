export enum ConnectionStatus {
  CONNECTED = 'terkoneksi',
  DISCONNECTED = 'tidak_terkoneksi',
}

export enum IssueCategory {
  NONE = '',
  MATERIAL = 'Material',
  KUPINGAN = 'Kupingan',
  PIPA_BELUM_READY = 'Pipa belum ready',
  LAINNYA = 'Lainnya',
}

export type PointKey = 'f1a' | 'f1b' | 'f2a' | 'f2b';

export type ComplianceState = 'memenuhi' | 'melebihi' | 'belum_diukur';

export interface GroundingRecord {
  id: string;
  kodeJembatan: string;
  lokasi: string;
  bentang: number;
  jumlahRod: number;
  status: ConnectionStatus;
  kendala: IssueCategory;
  kendalaLainnya: string;
  f1a: number | null;
  f1b: number | null;
  f2a: number | null;
  f2b: number | null;
  catatan: string;
  tanggalUkur: string;
  updatedAt: string;
  hasPendingWrites?: boolean;
}

export interface SyncMetadata {
  fromCache: boolean;
  hasPendingWrites: boolean;
  pendingCount: number;
}

export interface GroundingFormValues {
  kodeJembatan: string;
  lokasi: string;
  bentang: string;
  jumlahRod: string;
  status: ConnectionStatus;
  kendala: IssueCategory;
  kendalaLainnya: string;
  f1a: string;
  f1b: string;
  f2a: string;
  f2b: string;
  catatan: string;
  tanggalUkur: string;
}

export const STANDAR_OHM = 5.0;

export const KENDALA_OPTIONS: Exclude<IssueCategory, IssueCategory.NONE>[] = [
  IssueCategory.MATERIAL,
  IssueCategory.KUPINGAN,
  IssueCategory.PIPA_BELUM_READY,
  IssueCategory.LAINNYA,
];

export const POINT_KEYS: PointKey[] = ['f1a', 'f1b', 'f2a', 'f2b'];

export const POINT_LABELS: Record<PointKey, string> = {
  f1a: 'F1a',
  f1b: 'F1b',
  f2a: 'F2a',
  f2b: 'F2b',
};

export function evaluatePoint(value: number | null): ComplianceState {
  if (value === null || Number.isNaN(value)) {
    return 'belum_diukur';
  }
  return value <= STANDAR_OHM ? 'memenuhi' : 'melebihi';
}

export function getRecordMetrics(record: Pick<GroundingRecord, 'f1a' | 'f1b' | 'f2a' | 'f2b'>) {
  const values = POINT_KEYS.map((key) => record[key]).filter(
    (val): val is number => val !== null && !Number.isNaN(val),
  );

  if (values.length === 0) {
    return {
      measuredCount: 0,
      maxOhm: null as number | null,
      avgOhm: null as number | null,
      compliance: 'belum_diukur' as ComplianceState,
    };
  }

  const maxOhm = Math.max(...values);
  const avgOhm = values.reduce((acc, v) => acc + v, 0) / values.length;
  const compliance: ComplianceState = maxOhm <= STANDAR_OHM ? 'memenuhi' : 'melebihi';

  return {
    measuredCount: values.length,
    maxOhm,
    avgOhm,
    compliance,
  };
}

export interface RodRuleEvaluation {
  applicable: boolean;
  requiredRod: 2 | 4 | null;
  isCompliant: boolean;
  ruleLabel: string;
  shortBadge: string;
}

export function evaluateRodRule(
  record: Pick<GroundingRecord, 'bentang' | 'jumlahRod'>,
): RodRuleEvaluation {
  const bentang = Number(record.bentang);
  const jumlahRod = Number(record.jumlahRod);

  if (!Number.isFinite(bentang) || bentang <= 0) {
    return {
      applicable: false,
      requiredRod: null,
      isCompliant: false,
      ruleLabel: 'Bentang belum diisi',
      shortBadge: '',
    };
  }

  if (!Number.isFinite(jumlahRod) || jumlahRod <= 0) {
    return {
      applicable: false,
      requiredRod: null,
      isCompliant: false,
      ruleLabel: 'Rod 0 (diabaikan)',
      shortBadge: '',
    };
  }

  const requiredRod: 2 | 4 = bentang >= 400 ? 4 : 2;
  const isCompliant = jumlahRod === requiredRod;
  const ruleLabel =
    bentang >= 400
      ? `Bentang ≥ 400 cm (4 m) wajib 4 rod (terpasang ${jumlahRod})`
      : `Bentang < 400 cm (4 m) wajib 2 rod (terpasang ${jumlahRod})`;

  return {
    applicable: true,
    requiredRod,
    isCompliant,
    ruleLabel,
    shortBadge: isCompliant ? '' : `Rod ${jumlahRod}/${requiredRod}`,
  };
}

export function formatOhm(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  return `${value.toFixed(2)} Ω`;
}

export function formatKendalaDisplay(record: Pick<GroundingRecord, 'status' | 'kendala' | 'kendalaLainnya'>): string {
  if (record.status === ConnectionStatus.CONNECTED) {
    return '—';
  }
  if (!record.kendala) {
    return 'Belum dipilih';
  }
  if (record.kendala === IssueCategory.LAINNYA && record.kendalaLainnya.trim()) {
    return `Lainnya: ${record.kendalaLainnya.trim()}`;
  }
  return record.kendala;
}

export function parseOhmInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100) / 100;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '');
}

export function extractGroupCode(lokasi: string): string | null {
  const match = lokasi.match(/(?:^|[\s·,(\/-])(?:group\s*)?(G\s*\d+)(?=$|[\s·,)\/-])/i);
  if (!match) return null;
  return match[1].toUpperCase().replace(/\s+/g, '');
}

export function matchesGroupOrLokasiFilter(lokasi: string, filterValue: string): boolean {
  if (!filterValue || filterValue === 'semua') return true;
  if (filterValue === 'tanpa_group') {
    return extractGroupCode(lokasi) === null;
  }
  if (/^G\d+$/i.test(filterValue)) {
    return extractGroupCode(lokasi) === filterValue.toUpperCase();
  }
  if (filterValue.startsWith('lok:')) {
    const target = normalizeSearchText(filterValue.slice(4));
    return target.length > 0 && normalizeSearchText(lokasi).includes(target);
  }
  return normalizeSearchText(lokasi).includes(normalizeSearchText(filterValue));
}

interface ParsedBridgeCode {
  prefix: string;
  hasNumber: boolean;
  num: number;
  suffixRank: number;
  suffix: string;
  compact: string;
}

function parseBridgeCode(raw: string): ParsedBridgeCode {
  const compact = raw.trim().toUpperCase().replace(/\s+/g, '');
  const match = compact.match(/^([A-Z-]*?)(\d+)(.*)$/);
  if (!match) {
    return {
      prefix: compact,
      hasNumber: false,
      num: Number.MAX_SAFE_INTEGER,
      suffixRank: 0,
      suffix: '',
      compact,
    };
  }

  const [, prefix, numStr, suffix] = match;
  let suffixRank = 0;
  if (suffix.length > 0) {
    suffixRank = /^[A-Z0-9]/.test(suffix) ? 1 : 2;
  }

  return {
    prefix,
    hasNumber: true,
    num: Number(numStr),
    suffixRank,
    suffix,
    compact,
  };
}

export function compareKodeJembatan(a: string, b: string): number {
  const pa = parseBridgeCode(a);
  const pb = parseBridgeCode(b);

  if (pa.hasNumber !== pb.hasNumber) {
    return pa.hasNumber ? -1 : 1;
  }

  if (pa.prefix !== pb.prefix) {
    return pa.prefix.localeCompare(pb.prefix, undefined, { sensitivity: 'base' });
  }

  if (pa.num !== pb.num) {
    return pa.num - pb.num;
  }

  if (pa.suffixRank !== pb.suffixRank) {
    return pa.suffixRank - pb.suffixRank;
  }

  if (pa.suffix !== pb.suffix) {
    return pa.suffix.localeCompare(pb.suffix, undefined, { numeric: true, sensitivity: 'base' });
  }

  return 0;
}

export function compareInspectionRecords(
  a: Pick<GroundingRecord, 'kodeJembatan' | 'lokasi'>,
  b: Pick<GroundingRecord, 'kodeJembatan' | 'lokasi'>,
): number {
  const byCode = compareKodeJembatan(a.kodeJembatan, b.kodeJembatan);
  if (byCode !== 0) return byCode;

  const byLokasi = a.lokasi.localeCompare(b.lokasi, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
  if (byLokasi !== 0) return byLokasi;

  return a.kodeJembatan.localeCompare(b.kodeJembatan, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export const INITIAL_SAMPLE_RECORDS: GroundingRecord[] = [
  {
    id: 'rec-jk-001',
    kodeJembatan: 'JK-20KV-001',
    lokasi: 'Penyulang Merak · KM 12+400',
    bentang: 28,
    jumlahRod: 0,
    status: ConnectionStatus.CONNECTED,
    kendala: IssueCategory.NONE,
    kendalaLainnya: '',
    f1a: 2.15,
    f1b: 2.4,
    f2a: 1.95,
    f2b: 2.3,
    catatan: 'Pengukuran kering, koneksi klem eksotermis baik',
    tanggalUkur: '2026-12-08',
    updatedAt: '2026-12-08T09:30:00.000Z',
  },
  {
    id: 'rec-jk-002',
    kodeJembatan: 'JK-20KV-002',
    lokasi: 'Penyulang Garuda · Kali Baru',
    bentang: 36,
    jumlahRod: 0,
    status: ConnectionStatus.CONNECTED,
    kendala: IssueCategory.NONE,
    kendalaLainnya: '',
    f1a: 4.8,
    f1b: 5.65,
    f2a: 3.9,
    f2b: 4.45,
    catatan: 'Titik F1b melebihi batas 5 Ohm, rekomendasi tambah rod paralel',
    tanggalUkur: '2026-12-08',
    updatedAt: '2026-12-08T11:15:00.000Z',
  },
  {
    id: 'rec-jk-003',
    kodeJembatan: 'JK-20KV-003',
    lokasi: 'Penyulang Elang · Simpang Tiga Barat',
    bentang: 24,
    jumlahRod: 0,
    status: ConnectionStatus.DISCONNECTED,
    kendala: IssueCategory.MATERIAL,
    kendalaLainnya: '',
    f1a: 3.1,
    f1b: 3.45,
    f2a: null,
    f2b: null,
    catatan: 'Menunggu pengiriman kabel BC 50mm2 dan klem C',
    tanggalUkur: '2026-12-09',
    updatedAt: '2026-12-09T08:45:00.000Z',
  },
  {
    id: 'rec-jk-004',
    kodeJembatan: 'JK-20KV-004',
    lokasi: 'Penyulang Cendrawasih · Jembatan Timur',
    bentang: 42,
    jumlahRod: 0,
    status: ConnectionStatus.DISCONNECTED,
    kendala: IssueCategory.KUPINGAN,
    kendalaLainnya: '',
    f1a: 2.85,
    f1b: 3.05,
    f2a: 2.9,
    f2b: 3.15,
    catatan: 'Kupingan baja struktur jembatan belum terpasang di sisi F2',
    tanggalUkur: '2026-12-09',
    updatedAt: '2026-12-09T14:20:00.000Z',
  },
  {
    id: 'rec-jk-005',
    kodeJembatan: 'JK-20KV-005',
    lokasi: 'Penyulang Rajawali · Kanal Utama',
    bentang: 30,
    jumlahRod: 0,
    status: ConnectionStatus.DISCONNECTED,
    kendala: IssueCategory.PIPA_BELUM_READY,
    kendalaLainnya: '',
    f1a: null,
    f1b: null,
    f2a: null,
    f2b: null,
    catatan: 'Pipa pelindung galvanis 1.5 inch belum terpasang oleh tim sipil',
    tanggalUkur: '2026-12-10',
    updatedAt: '2026-12-10T09:10:00.000Z',
  },
  {
    id: 'rec-jk-006',
    kodeJembatan: 'JK-20KV-006',
    lokasi: 'Penyulang Merak · KM 18+100',
    bentang: 20,
    jumlahRod: 0,
    status: ConnectionStatus.CONNECTED,
    kendala: IssueCategory.NONE,
    kendalaLainnya: '',
    f1a: 1.65,
    f1b: 1.8,
    f2a: 1.75,
    f2b: 1.9,
    catatan: 'Kondisi tanah lembab, seluruh titik sangat baik',
    tanggalUkur: '2026-12-10',
    updatedAt: '2026-12-10T15:00:00.000Z',
  },
  {
    id: 'rec-jk-007',
    kodeJembatan: 'JK-20KV-007',
    lokasi: 'Penyulang Garuda · Sungai Selatan',
    bentang: 32,
    jumlahRod: 0,
    status: ConnectionStatus.DISCONNECTED,
    kendala: IssueCategory.LAINNYA,
    kendalaLainnya: 'Akses galian terhambat utilitas PDAM',
    f1a: 6.2,
    f1b: 5.4,
    f2a: 4.75,
    f2b: null,
    catatan: 'Perlu koordinasi relokasi titik bor F2b & perbaikan tanah dengan bentonit',
    tanggalUkur: '2026-12-11',
    updatedAt: '2026-12-11T10:05:00.000Z',
  },
  {
    id: 'rec-jk-008',
    kodeJembatan: 'JK-20KV-008',
    lokasi: 'Penyulang Kutilang · Bypass Utara',
    bentang: 26,
    jumlahRod: 0,
    status: ConnectionStatus.CONNECTED,
    kendala: IssueCategory.NONE,
    kendalaLainnya: '',
    f1a: 3.4,
    f1b: 3.85,
    f2a: 3.6,
    f2b: 4.1,
    catatan: 'Selesai terminasi dan uji tahanan pentanahan',
    tanggalUkur: '2026-12-11',
    updatedAt: '2026-12-11T13:40:00.000Z',
  },
];
