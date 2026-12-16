import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  FileText,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConnectionStatus,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  STANDAR_OHM,
  evaluatePoint,
  evaluateRodRule,
  formatKendalaDisplay,
  getRecordMetrics,
  parseOhmInput,
} from '../types/grounding';
import { ResistanceCell } from './ResistanceCell';
import { UserRole } from '../types/user';

export type SortField = 'kodeJembatan' | 'bentang' | 'jumlahRod' | 'maxOhm' | 'tanggalUkur' | 'status';
export type SortDirection = 'asc' | 'desc';

interface RecordsTableProps {
  records: GroundingRecord[];
  totalRecordsCount: number;
  loading: boolean;
  userRole: UserRole;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onInlineUpdate: (id: string, data: Omit<GroundingRecord, 'id' | 'updatedAt'>) => Promise<void>;
  onWorkerUpdate: (
    id: string,
    payload: Pick<GroundingRecord, 'jumlahRod' | 'status' | 'kendala' | 'kendalaLainnya'>,
  ) => Promise<void>;
  onOpenFullEdit: (record: GroundingRecord) => void;
  onDelete: (id: string) => Promise<void>;
  onOpenNewForm: () => void;
  onSeedSamples: () => Promise<void>;
  onResetFilters: () => void;
}

interface InlineDraft {
  kodeJembatan: string;
  bentang: string;
  jumlahRod: string;
  status: ConnectionStatus;
  kendala: IssueCategory;
  kendalaLainnya: string;
  f1a: string;
  f1b: string;
  f2a: string;
  f2b: string;
}

function toInlineDraft(record: GroundingRecord): InlineDraft {
  return {
    kodeJembatan: record.kodeJembatan,
    bentang: String(record.bentang),
    jumlahRod: String(record.jumlahRod),
    status: record.status,
    kendala: record.kendala,
    kendalaLainnya: record.kendalaLainnya,
    f1a: record.f1a !== null ? String(record.f1a) : '',
    f1b: record.f1b !== null ? String(record.f1b) : '',
    f2a: record.f2a !== null ? String(record.f2a) : '',
    f2b: record.f2b !== null ? String(record.f2b) : '',
  };
}

export function RecordsTable({
  records,
  totalRecordsCount,
  loading,
  userRole,
  sortField,
  sortDirection,
  onSort,
  onInlineUpdate,
  onWorkerUpdate,
  onOpenFullEdit,
  onDelete,
  onOpenNewForm,
  onSeedSamples,
  onResetFilters,
}: RecordsTableProps) {
  const isAdmin = userRole === UserRole.ADMIN;
  const isPekerja = userRole === UserRole.PEKERJA;
  const isReadOnly = userRole === UserRole.USER;

  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<InlineDraft | null>(null);
  const [inlineError, setInlineError] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const startInlineEdit = (record: GroundingRecord) => {
    if (isReadOnly) {
      onOpenFullEdit(record);
      return;
    }
    setConfirmDeleteId(null);
    setInlineEditId(record.id);
    setDraft(toInlineDraft(record));
    setInlineError('');
  };

  const cancelInlineEdit = () => {
    setInlineEditId(null);
    setDraft(null);
    setInlineError('');
  };

  const saveInlineEdit = async (record: GroundingRecord) => {
    if (!draft || isReadOnly) return;

    const rawRod = draft.jumlahRod.trim();
    const rodNum = rawRod === '' ? 0 : Number(rawRod);
    if (!Number.isInteger(rodNum) || rodNum < 0 || rodNum > 200) {
      setInlineError('Jumlah rod harus bilangan bulat 0–200.');
      return;
    }
    if (
      draft.status === ConnectionStatus.DISCONNECTED &&
      draft.kendala === IssueCategory.LAINNYA &&
      !draft.kendalaLainnya.trim()
    ) {
      setInlineError('Isi detail kendala lainnya.');
      return;
    }

    if (isPekerja) {
      setBusyId(record.id);
      try {
        await onWorkerUpdate(record.id, {
          jumlahRod: rodNum,
          status: draft.status,
          kendala: draft.status === ConnectionStatus.CONNECTED ? IssueCategory.NONE : draft.kendala,
          kendalaLainnya:
            draft.status === ConnectionStatus.DISCONNECTED && draft.kendala === IssueCategory.LAINNYA
              ? draft.kendalaLainnya.trim()
              : '',
        });
        cancelInlineEdit();
      } finally {
        setBusyId(null);
      }
      return;
    }

    const kode = draft.kodeJembatan.trim().toUpperCase();
    const rawBentang = draft.bentang.trim().replace(',', '.');
    const bentangNum = rawBentang === '' ? 0 : Number(rawBentang);

    if (!kode) {
      setInlineError('Kode Jembatan wajib diisi.');
      return;
    }
    if (!Number.isFinite(bentangNum) || bentangNum < 0) {
      setInlineError('Bentang harus angka ≥ 0.');
      return;
    }

    const f1a = draft.f1a.trim() === '' ? null : parseOhmInput(draft.f1a);
    const f1b = draft.f1b.trim() === '' ? null : parseOhmInput(draft.f1b);
    const f2a = draft.f2a.trim() === '' ? null : parseOhmInput(draft.f2a);
    const f2b = draft.f2b.trim() === '' ? null : parseOhmInput(draft.f2b);

    if (
      (draft.f1a.trim() !== '' && f1a === null) ||
      (draft.f1b.trim() !== '' && f1b === null) ||
      (draft.f2a.trim() !== '' && f2a === null) ||
      (draft.f2b.trim() !== '' && f2b === null)
    ) {
      setInlineError('Nilai F1a–F2b harus angka ≥ 0.');
      return;
    }

    setBusyId(record.id);
    try {
      await onInlineUpdate(record.id, {
        kodeJembatan: kode,
        lokasi: record.lokasi,
        bentang: Math.round(bentangNum * 100) / 100,
        jumlahRod: rodNum,
        status: draft.status,
        kendala: draft.status === ConnectionStatus.CONNECTED ? IssueCategory.NONE : draft.kendala,
        kendalaLainnya:
          draft.status === ConnectionStatus.DISCONNECTED && draft.kendala === IssueCategory.LAINNYA
            ? draft.kendalaLainnya.trim()
            : '',
        f1a,
        f1b,
        f2a,
        f2b,
        catatan: record.catatan,
        tanggalUkur: record.tanggalUkur,
      });
      cancelInlineEdit();
    } finally {
      setBusyId(null);
    }
  };

  const handleInlineKeyDown = (e: React.KeyboardEvent, record: GroundingRecord) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void saveInlineEdit(record);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelInlineEdit();
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-slate-900" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-slate-900" aria-hidden="true" />
    );
  };

  const renderInlineOhmInput = (
    key: 'f1a' | 'f1b' | 'f2a' | 'f2b',
    record: GroundingRecord,
    fullWidth = false,
  ) => {
    if (!draft) return null;
    const val = draft[key];
    const parsed = parseOhmInput(val);
    const state = evaluatePoint(parsed);
    const colorClass =
      state === 'memenuhi'
        ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
        : state === 'melebihi'
          ? 'border-rose-400 bg-rose-50 text-rose-900'
          : 'border-slate-300 bg-white text-slate-900';

    return (
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Edit ${key.toUpperCase()}`}
        value={val}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        onKeyDown={(e) => handleInlineKeyDown(e, record)}
        placeholder="—"
        className={`${
          fullWidth ? 'min-h-[44px] w-full rounded-xl px-2.5 py-2 text-center' : 'w-16 rounded px-1.5 py-1 text-right'
        } border font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${colorClass}`}
      />
    );
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
          >
            <div className="h-4 w-36 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-56 rounded bg-slate-100" />
            <div className="mt-4 grid grid-cols-4 gap-2">
              <div className="h-8 rounded-lg bg-slate-100" />
              <div className="h-8 rounded-lg bg-slate-100" />
              <div className="h-8 rounded-lg bg-slate-100" />
              <div className="h-8 rounded-lg bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (totalRecordsCount === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <div className="mx-auto max-w-md space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            Database Firestore Masih Kosong
          </h3>
          <p className="text-sm text-slate-500">
            {isAdmin
              ? 'Mulai catat pengukuran rod grounding jembatan kabel 20kV baru, atau muat 8 data contoh lapangan untuk pengujian cepat.'
              : 'Belum ada data jembatan kabel di database. Hubungi Admin untuk menambahkan daftar jembatan awal.'}
          </p>
          {isAdmin && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={onOpenNewForm}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
              >
                Input Data Lapangan
              </button>
              <button
                type="button"
                onClick={() => void onSeedSamples()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Muat 8 Data Contoh
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <div className="mx-auto max-w-md space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            Tidak ada jembatan yang cocok dengan filter
          </h3>
          <p className="text-sm text-slate-500">
            Ubah kata kunci pencarian atau reset filter untuk melihat semua data di Firestore.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filter
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {inlineError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
            {inlineError}
          </span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="flex h-8 w-8 items-center justify-center rounded-full text-rose-700 hover:bg-rose-100"
            aria-label="Tutup error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Desktop High-Density Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-3">
                  <button
                    type="button"
                    onClick={() => onSort('kodeJembatan')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap"
                  >
                    Kode Jembatan
                    {renderSortIcon('kodeJembatan')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onSort('bentang')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    Bentang
                    {renderSortIcon('bentang')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onSort('jumlahRod')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                  >
                    Rod
                    {renderSortIcon('jumlahRod')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => onSort('status')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap"
                  >
                    Status &amp; Kendala
                    {renderSortIcon('status')}
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right whitespace-nowrap">F1a (Ω)</th>
                <th className="px-2.5 py-3 text-right whitespace-nowrap">F1b (Ω)</th>
                <th className="px-2.5 py-3 text-right whitespace-nowrap">F2a (Ω)</th>
                <th className="px-2.5 py-3 text-right whitespace-nowrap">F2b (Ω)</th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => onSort('maxOhm')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap"
                  >
                    Evaluasi ≤ {STANDAR_OHM} Ω
                    {renderSortIcon('maxOhm')}
                  </button>
                </th>
                <th className="py-3 pl-3 pr-4 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((rec) => {
                const isEditing = inlineEditId === rec.id && draft !== null;
                const metrics = getRecordMetrics(rec);
                const rodRule = evaluateRodRule(rec);
                const isBusy = busyId === rec.id;

                if (isEditing && draft && !isReadOnly) {
                  return (
                    <tr key={rec.id} className="bg-blue-50/40">
                      <td className="py-2.5 pl-4 pr-3 align-top">
                        {isAdmin ? (
                          <input
                            type="text"
                            value={draft.kodeJembatan}
                            onChange={(e) => setDraft({ ...draft, kodeJembatan: e.target.value })}
                            onKeyDown={(e) => handleInlineKeyDown(e, rec)}
                            aria-label="Kode Jembatan"
                            className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-semibold uppercase text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                        ) : (
                          <div>
                            <div className="font-mono text-sm font-bold text-slate-900">
                              {rec.kodeJembatan}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {rec.lokasi || 'Tanpa lokasi'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        {isAdmin ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draft.bentang}
                            onChange={(e) => setDraft({ ...draft, bentang: e.target.value })}
                            onKeyDown={(e) => handleInlineKeyDown(e, rec)}
                            aria-label="Bentang cm"
                            className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                        ) : (
                          <span className="font-mono text-xs tabular-nums text-slate-600">
                            {rec.bentang > 0 ? `${rec.bentang} cm` : '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        <div className="flex flex-col items-end gap-1">
                          <input
                            type="number"
                            min={0}
                            max={200}
                            value={draft.jumlahRod}
                            onChange={(e) => setDraft({ ...draft, jumlahRod: e.target.value })}
                            onKeyDown={(e) => handleInlineKeyDown(e, rec)}
                            aria-label="Jumlah Rod"
                            className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            {[1, 2].map((inc) => (
                              <button
                                key={inc}
                                type="button"
                                onClick={() => {
                                  const cur = Number(draft.jumlahRod) || 0;
                                  setDraft({
                                    ...draft,
                                    jumlahRod: String(Math.min(200, Math.max(0, cur + inc))),
                                  });
                                }}
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                +{inc}
                              </button>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-1.5">
                          <select
                            aria-label="Status Koneksi"
                            value={draft.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as ConnectionStatus;
                              setDraft({
                                ...draft,
                                status: nextStatus,
                                kendala:
                                  nextStatus === ConnectionStatus.CONNECTED
                                    ? IssueCategory.NONE
                                    : draft.kendala || IssueCategory.MATERIAL,
                                kendalaLainnya:
                                  nextStatus === ConnectionStatus.CONNECTED ? '' : draft.kendalaLainnya,
                              });
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none"
                          >
                            <option value={ConnectionStatus.CONNECTED}>Terkoneksi (Finish)</option>
                            <option value={ConnectionStatus.DISCONNECTED}>Tidak Terkoneksi</option>
                          </select>
                          {draft.status === ConnectionStatus.DISCONNECTED && (
                            <select
                              aria-label="Kendala"
                              value={draft.kendala}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  kendala: e.target.value as IssueCategory,
                                })
                              }
                              className="rounded-lg border border-amber-300 bg-amber-50/70 px-2 py-1 text-xs font-medium text-amber-900"
                            >
                              <option value="">Belum dipilih</option>
                              {KENDALA_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          )}
                          {draft.status === ConnectionStatus.DISCONNECTED &&
                            draft.kendala === IssueCategory.LAINNYA && (
                              <input
                                type="text"
                                value={draft.kendalaLainnya}
                                onChange={(e) => setDraft({ ...draft, kendalaLainnya: e.target.value })}
                                onKeyDown={(e) => handleInlineKeyDown(e, rec)}
                                placeholder="Detail kendala..."
                                className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-xs text-slate-900"
                              />
                            )}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right align-top">
                        {isAdmin ? renderInlineOhmInput('f1a', rec) : <ResistanceCell value={rec.f1a} label="F1a" compact />}
                      </td>
                      <td className="px-2 py-2.5 text-right align-top">
                        {isAdmin ? renderInlineOhmInput('f1b', rec) : <ResistanceCell value={rec.f1b} label="F1b" compact />}
                      </td>
                      <td className="px-2 py-2.5 text-right align-top">
                        {isAdmin ? renderInlineOhmInput('f2a', rec) : <ResistanceCell value={rec.f2a} label="F2a" compact />}
                      </td>
                      <td className="px-2 py-2.5 text-right align-top">
                        {isAdmin ? renderInlineOhmInput('f2b', rec) : <ResistanceCell value={rec.f2b} label="F2b" compact />}
                      </td>
                      <td className="px-3 py-2.5 align-top text-xs text-slate-500">
                        {isPekerja ? 'Mode Pekerja' : 'Enter simpan'}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveInlineEdit(rec)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Simpan
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={cancelInlineEdit}
                            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Batal"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={rec.id} className="transition-colors hover:bg-slate-50/90">
                    <td className="py-3 pl-4 pr-3 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {rec.kodeJembatan}
                        </span>
                        {rodRule.applicable && !rodRule.isCompliant && (
                          <span
                            title={rodRule.ruleLabel}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-rose-700 whitespace-nowrap"
                          >
                            <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" aria-hidden="true" />
                            {rodRule.shortBadge}
                          </span>
                        )}
                        {rec.hasPendingWrites && (
                          <span
                            title="Disimpan lokal, menunggu koneksi untuk sinkronisasi otomatis"
                            className="text-[11px] font-semibold text-amber-700"
                          >
                            · Menunggu sinkron
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="max-w-[200px] truncate">{rec.lokasi || 'Tanpa lokasi'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums whitespace-nowrap">{rec.tanggalUkur}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right align-middle font-mono text-sm tabular-nums text-slate-700 whitespace-nowrap">
                      {rec.bentang > 0 ? `${rec.bentang} cm` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right align-middle font-mono text-sm tabular-nums whitespace-nowrap">
                      <div
                        className={
                          rodRule.applicable && !rodRule.isCompliant
                            ? 'font-bold text-rose-700'
                            : 'text-slate-700'
                        }
                      >
                        {rec.jumlahRod}
                      </div>
                      {rodRule.applicable && !rodRule.isCompliant && (
                        <div className="font-sans text-[10px] font-semibold text-rose-600">
                          Wajib {rodRule.requiredRod}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 align-middle">
                      {rec.status === ConnectionStatus.CONNECTED ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                          <span>Terkoneksi (Finish)</span>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                            <span>Tidak Terkoneksi</span>
                          </div>
                          <div className="text-xs text-slate-600">
                            Kendala: <span className="font-medium text-slate-800">{formatKendalaDisplay(rec)}</span>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-3 text-right align-middle">
                      <ResistanceCell value={rec.f1a} label="F1a" compact />
                    </td>
                    <td className="px-2.5 py-3 text-right align-middle">
                      <ResistanceCell value={rec.f1b} label="F1b" compact />
                    </td>
                    <td className="px-2.5 py-3 text-right align-middle">
                      <ResistanceCell value={rec.f2a} label="F2a" compact />
                    </td>
                    <td className="px-2.5 py-3 text-right align-middle">
                      <ResistanceCell value={rec.f2b} label="F2b" compact />
                    </td>
                    <td className="px-3 py-3 align-middle">
                      {metrics.compliance === 'memenuhi' && (
                        <div>
                          <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Memenuhi</span>
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-slate-500">
                            Maks {metrics.maxOhm?.toFixed(2)} Ω
                          </div>
                        </div>
                      )}
                      {metrics.compliance === 'melebihi' && (
                        <div>
                          <div className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Melebihi (&gt;{STANDAR_OHM} Ω)</span>
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-rose-600">
                            Maks {metrics.maxOhm?.toFixed(2)} Ω
                          </div>
                        </div>
                      )}
                      {metrics.compliance === 'belum_diukur' && (
                        <span className="text-xs text-slate-400">Belum Diukur</span>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right align-middle">
                      {isReadOnly ? (
                        <button
                          type="button"
                          onClick={() => onOpenFullEdit(rec)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Detail
                        </button>
                      ) : confirmDeleteId === rec.id && isAdmin ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(rec.id);
                              try {
                                await onDelete(rec.id);
                              } finally {
                                setBusyId(null);
                                setConfirmDeleteId(null);
                              }
                            }}
                            className="h-9 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startInlineEdit(rec)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            {isPekerja ? 'Update Rod & Status' : 'Edit Cepat'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenFullEdit(rec)}
                            title={isPekerja ? 'Buka Form Rod & Status' : 'Buka Bottom Sheet Edit Lengkap'}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              title="Hapus"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Android Material 3 Mobile Card List (< lg) */}
      <div className="space-y-3 lg:hidden">
        {records.map((rec) => {
          const metrics = getRecordMetrics(rec);
          const rodRule = evaluateRodRule(rec);
          const isInline = inlineEditId === rec.id && draft !== null;
          const isBusy = busyId === rec.id;

          if (isInline && draft && !isReadOnly) {
            return (
              <article
                key={rec.id}
                className="rounded-2xl border-2 border-blue-600 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <span className="text-xs font-bold text-blue-700">
                    {isPekerja ? `Update Rod & Status · ${rec.kodeJembatan}` : `Edit Cepat · ${rec.kodeJembatan}`}
                  </span>
                  <button
                    type="button"
                    onClick={cancelInlineEdit}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                    aria-label="Batal edit cepat"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">Kode</label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={draft.kodeJembatan}
                      onChange={(e) => setDraft({ ...draft, kodeJembatan: e.target.value })}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-bold uppercase disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">Bentang (cm)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={!isAdmin}
                      value={draft.bentang}
                      onChange={(e) => setDraft({ ...draft, bentang: e.target.value })}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">Rod</label>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={draft.jumlahRod}
                      onChange={(e) => setDraft({ ...draft, jumlahRod: e.target.value })}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                {isPekerja && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">Tambah cepat rod:</span>
                    {[1, 2, 4].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => {
                          const cur = Number(draft.jumlahRod) || 0;
                          setDraft({
                            ...draft,
                            jumlahRod: String(Math.min(200, Math.max(0, cur + inc))),
                          });
                        }}
                        className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        +{inc}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-3 space-y-2">
                  <select
                    aria-label="Status Koneksi"
                    value={draft.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as ConnectionStatus;
                      setDraft({
                        ...draft,
                        status: nextStatus,
                        kendala:
                          nextStatus === ConnectionStatus.CONNECTED
                            ? IssueCategory.NONE
                            : draft.kendala || IssueCategory.MATERIAL,
                        kendalaLainnya:
                          nextStatus === ConnectionStatus.CONNECTED ? '' : draft.kendalaLainnya,
                      });
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                  >
                    <option value={ConnectionStatus.CONNECTED}>Terkoneksi (Finish)</option>
                    <option value={ConnectionStatus.DISCONNECTED}>Tidak Terkoneksi</option>
                  </select>

                  {draft.status === ConnectionStatus.DISCONNECTED && (
                    <select
                      aria-label="Kendala"
                      value={draft.kendala}
                      onChange={(e) =>
                        setDraft({ ...draft, kendala: e.target.value as IssueCategory })
                      }
                      className="min-h-[44px] w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900"
                    >
                      <option value="">Kendala: Belum dipilih</option>
                      {KENDALA_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          Kendala: {opt}
                        </option>
                      ))}
                    </select>
                  )}

                  {draft.status === ConnectionStatus.DISCONNECTED &&
                    draft.kendala === IssueCategory.LAINNYA && (
                      <input
                        type="text"
                        value={draft.kendalaLainnya}
                        onChange={(e) => setDraft({ ...draft, kendalaLainnya: e.target.value })}
                        placeholder="Detail kendala..."
                        className="min-h-[44px] w-full rounded-xl border border-amber-300 px-3 text-xs"
                      />
                    )}
                </div>

                {isAdmin && (
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {(['f1a', 'f1b', 'f2a', 'f2b'] as const).map((pt) => (
                      <div key={pt}>
                        <label className="mb-1 block text-center text-[11px] font-semibold uppercase text-slate-500">
                          {pt}
                        </label>
                        {renderInlineOhmInput(pt, rec, true)}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={cancelInlineEdit}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void saveInlineEdit(rec)}
                    className="min-h-[44px] flex-[1.5] rounded-xl bg-blue-700 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {isBusy ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </article>
            );
          }

          return (
            <article
              key={rec.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 transition-colors active:bg-slate-50/60"
            >
              {/* Card Top Row: Android Tap List Row Anatomy */}
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenFullEdit(rec)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      rec.status === ConnectionStatus.CONNECTED
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {rec.status === ConnectionStatus.CONNECTED ? (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-mono text-base font-bold text-slate-900">
                        {rec.kodeJembatan}
                      </h3>
                      {rodRule.applicable && !rodRule.isCompliant && (
                        <span
                          title={rodRule.ruleLabel}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 whitespace-nowrap"
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" aria-hidden="true" />
                          {rodRule.shortBadge}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {rec.lokasi || 'Tanpa keterangan lokasi'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenFullEdit(rec)}
                  aria-label={`Buka detail ${rec.kodeJembatan}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {/* Clean Unboxed Metadata Line */}
              <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                <span>
                  Bentang <strong className="font-mono tabular-nums text-slate-900">{rec.bentang > 0 ? `${rec.bentang} cm` : '—'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong
                    className={`font-mono tabular-nums ${
                      rodRule.applicable && !rodRule.isCompliant ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {rec.jumlahRod}
                  </strong>{' '}
                  Rod
                  {rodRule.applicable && !rodRule.isCompliant && (
                    <span className="ml-1 font-semibold text-rose-600">
                      (Wajib {rodRule.requiredRod})
                    </span>
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-500">{rec.tanggalUkur}</span>
                {rec.hasPendingWrites && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-700">Menunggu sinkron</span>
                  </>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                {rec.status === ConnectionStatus.CONNECTED ? (
                  <span className="font-semibold text-emerald-700">Terkoneksi (Finish)</span>
                ) : (
                  <span className="font-semibold text-amber-800">
                    Tidak Terkoneksi · {formatKendalaDisplay(rec)}
                  </span>
                )}

                {metrics.compliance === 'memenuhi' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ≤ {STANDAR_OHM} Ω
                  </span>
                )}
                {metrics.compliance === 'melebihi' && (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    &gt; {STANDAR_OHM} Ω
                  </span>
                )}
              </div>

              {/* 4-Column Tactile Resistance Strip */}
              <div className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-100 pt-3">
                {(['f1a', 'f1b', 'f2a', 'f2b'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => startInlineEdit(rec)}
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl bg-slate-50/80 p-1.5 transition-colors hover:bg-slate-100"
                  >
                    <span className="text-[10px] font-semibold uppercase text-slate-500">{pt}</span>
                    <ResistanceCell value={rec[pt]} label={pt.toUpperCase()} compact />
                  </button>
                ))}
              </div>

              {rec.catatan && (
                <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{rec.catatan}</p>
              )}

              {/* Mobile Card Action Row (>= 44px touch targets) */}
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                {isReadOnly ? (
                  <button
                    type="button"
                    onClick={() => onOpenFullEdit(rec)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Lihat Detail
                  </button>
                ) : confirmDeleteId === rec.id && isAdmin ? (
                  <>
                    <span className="mr-auto text-xs font-semibold text-rose-700">Hapus data ini?</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(rec.id);
                        try {
                          await onDelete(rec.id);
                        } finally {
                          setBusyId(null);
                          setConfirmDeleteId(null);
                        }
                      }}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-700"
                    >
                      Batal
                    </button>
                  </>
                ) : (
                  <>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        aria-label={`Hapus ${rec.kodeJembatan}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startInlineEdit(rec)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {isPekerja ? 'Update Rod & Status' : 'Edit Cepat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFullEdit(rec)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      {isPekerja ? 'Form Rod' : 'Edit Lengkap'}
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
