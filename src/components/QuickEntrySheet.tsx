import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Plus, Save, Wrench, X } from 'lucide-react';
import {
  ConnectionStatus,
  GroundingFormValues,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  POINT_KEYS,
  POINT_LABELS,
  PointKey,
  STANDAR_OHM,
  evaluatePoint,
  evaluateRodRule,
  getTodayIsoDate,
  parseOhmInput,
} from '../types/grounding';
import { UserRole } from '../types/user';

interface QuickEntrySheetProps {
  isOpen: boolean;
  userRole: UserRole;
  editingRecord: GroundingRecord | null;
  saving: boolean;
  onSave: (
    recordData: Omit<GroundingRecord, 'id' | 'updatedAt'>,
    existingId?: string,
    keepOpen?: boolean,
  ) => Promise<void>;
  onWorkerSave: (
    id: string,
    payload: Pick<GroundingRecord, 'jumlahRod' | 'status' | 'kendala' | 'kendalaLainnya'>,
  ) => Promise<void>;
  onClose: () => void;
}

function createEmptyForm(): GroundingFormValues {
  return {
    kodeJembatan: '',
    lokasi: '',
    bentang: '',
    jumlahRod: '0',
    status: ConnectionStatus.CONNECTED,
    kendala: IssueCategory.NONE,
    kendalaLainnya: '',
    f1a: '',
    f1b: '',
    f2a: '',
    f2b: '',
    catatan: '',
    tanggalUkur: getTodayIsoDate(),
  };
}

function recordToForm(record: GroundingRecord): GroundingFormValues {
  return {
    kodeJembatan: record.kodeJembatan,
    lokasi: record.lokasi,
    bentang: String(record.bentang),
    jumlahRod: String(record.jumlahRod),
    status: record.status,
    kendala: record.kendala,
    kendalaLainnya: record.kendalaLainnya,
    f1a: record.f1a !== null ? String(record.f1a) : '',
    f1b: record.f1b !== null ? String(record.f1b) : '',
    f2a: record.f2a !== null ? String(record.f2a) : '',
    f2b: record.f2b !== null ? String(record.f2b) : '',
    catatan: record.catatan,
    tanggalUkur: record.tanggalUkur || getTodayIsoDate(),
  };
}

export function QuickEntrySheet({
  isOpen,
  userRole,
  editingRecord,
  saving,
  onSave,
  onWorkerSave,
  onClose,
}: QuickEntrySheetProps) {
  const isReadOnly = userRole === UserRole.USER;
  const isWorkerMode = userRole === UserRole.PEKERJA;
  const isAdminMode = userRole === UserRole.ADMIN;

  const [form, setForm] = useState<GroundingFormValues>(() =>
    editingRecord ? recordToForm(editingRecord) : createEmptyForm(),
  );
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string>('');
  const kodeInputRef = useRef<HTMLInputElement>(null);
  const rodInputRef = useRef<HTMLInputElement>(null);
  const customKendalaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm(editingRecord ? recordToForm(editingRecord) : createEmptyForm());
    setErrorMsg('');
    setSavedNotice('');
    if (isAdminMode) {
      const timer = window.setTimeout(() => kodeInputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
    if (isWorkerMode) {
      const timer = window.setTimeout(() => rodInputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, editingRecord, isAdminMode, isWorkerMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleStatusChange = (nextStatus: ConnectionStatus) => {
    if (isReadOnly) return;
    setErrorMsg('');
    if (nextStatus === ConnectionStatus.CONNECTED) {
      setForm((prev) => ({
        ...prev,
        status: nextStatus,
        kendala: IssueCategory.NONE,
        kendalaLainnya: '',
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        status: nextStatus,
        kendala: prev.kendala || IssueCategory.MATERIAL,
      }));
    }
  };

  const handleKendalaChange = (option: IssueCategory) => {
    if (isReadOnly) return;
    setErrorMsg('');
    setForm((prev) => ({
      ...prev,
      kendala: option,
      kendalaLainnya: option === IssueCategory.LAINNYA ? prev.kendalaLainnya : '',
    }));
    if (option === IssueCategory.LAINNYA) {
      window.setTimeout(() => customKendalaRef.current?.focus(), 40);
    }
  };

  const adjustRod = (delta: number) => {
    if (isReadOnly) return;
    setErrorMsg('');
    const current = Number(form.jumlahRod.trim());
    const base = Number.isFinite(current) && current >= 0 ? Math.floor(current) : 0;
    const next = Math.min(200, Math.max(0, base + delta));
    setForm((prev) => ({ ...prev, jumlahRod: String(next) }));
  };

  const validateAndSubmit = async (keepOpen: boolean) => {
    if (isReadOnly) return;

    const rawRod = form.jumlahRod.trim();
    const rodNum = rawRod === '' ? 0 : Number(rawRod);
    if (!Number.isInteger(rodNum) || rodNum < 0 || rodNum > 200) {
      setErrorMsg('Jumlah rod harus bilangan bulat 0–200.');
      return;
    }

    if (
      form.status === ConnectionStatus.DISCONNECTED &&
      form.kendala === IssueCategory.LAINNYA &&
      !form.kendalaLainnya.trim()
    ) {
      setErrorMsg('Tuliskan keterangan kendala pada opsi Lainnya.');
      customKendalaRef.current?.focus();
      return;
    }

    if (isWorkerMode) {
      if (!editingRecord) {
        setErrorMsg('Role Pekerja hanya dapat memperbarui jembatan yang sudah terdaftar.');
        return;
      }
      await onWorkerSave(editingRecord.id, {
        jumlahRod: rodNum,
        status: form.status,
        kendala:
          form.status === ConnectionStatus.CONNECTED
            ? IssueCategory.NONE
            : form.kendala,
        kendalaLainnya:
          form.status === ConnectionStatus.DISCONNECTED &&
          form.kendala === IssueCategory.LAINNYA
            ? form.kendalaLainnya.trim()
            : '',
      });
      return;
    }

    const kode = form.kodeJembatan.trim().toUpperCase();
    if (!kode) {
      setErrorMsg('Kode Jembatan wajib diisi.');
      kodeInputRef.current?.focus();
      return;
    }

    const rawBentang = form.bentang.trim().replace(',', '.');
    const bentangNum = rawBentang === '' ? 0 : Number(rawBentang);
    if (!Number.isFinite(bentangNum) || bentangNum < 0) {
      setErrorMsg('Panjang bentang harus berupa angka ≥ 0.');
      return;
    }

    for (const key of POINT_KEYS) {
      const rawVal = form[key].trim();
      if (rawVal !== '') {
        const parsed = parseOhmInput(rawVal);
        if (parsed === null) {
          setErrorMsg(`Nilai ukur ${POINT_LABELS[key]} tidak valid (angka ≥ 0).`);
          return;
        }
      }
    }

    await onSave(
      {
        kodeJembatan: kode,
        lokasi: form.lokasi.trim(),
        bentang: Math.round(bentangNum * 100) / 100,
        jumlahRod: rodNum,
        status: form.status,
        kendala:
          form.status === ConnectionStatus.CONNECTED
            ? IssueCategory.NONE
            : form.kendala,
        kendalaLainnya:
          form.status === ConnectionStatus.DISCONNECTED &&
          form.kendala === IssueCategory.LAINNYA
            ? form.kendalaLainnya.trim()
            : '',
        f1a: parseOhmInput(form.f1a),
        f1b: parseOhmInput(form.f1b),
        f2a: parseOhmInput(form.f2a),
        f2b: parseOhmInput(form.f2b),
        catatan: form.catatan.trim(),
        tanggalUkur: form.tanggalUkur || getTodayIsoDate(),
      },
      editingRecord?.id,
      keepOpen,
    );

    if (keepOpen && !editingRecord) {
      setForm(createEmptyForm());
      setSavedNotice(`Data ${kode} tersimpan ke Firestore. Lanjut input berikutnya.`);
      setErrorMsg('');
      window.setTimeout(() => kodeInputRef.current?.focus(), 40);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void validateAndSubmit(false);
  };

  const renderPointInput = (key: PointKey) => {
    const raw = form[key];
    const parsed = parseOhmInput(raw);
    const state = evaluatePoint(parsed);

    let borderClass = 'border-slate-300 bg-white focus:border-blue-700 focus:ring-blue-600/15';
    let helperEl = <span className="text-[11px] text-slate-400">Opsional (Ω)</span>;

    if (raw.trim() !== '' && parsed === null) {
      borderClass = 'border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/15';
      helperEl = <span className="text-[11px] font-semibold text-rose-600">Tidak valid</span>;
    } else if (state === 'memenuhi') {
      borderClass =
        'border-emerald-400 bg-emerald-50/60 text-emerald-900 focus:border-emerald-600 focus:ring-emerald-500/15';
      helperEl = (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          Memenuhi (≤ {STANDAR_OHM} Ω)
        </span>
      );
    } else if (state === 'melebihi') {
      borderClass =
        'border-rose-400 bg-rose-50/70 text-rose-900 focus:border-rose-600 focus:ring-rose-500/15';
      helperEl = (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          Melebihi (&gt; {STANDAR_OHM} Ω)
        </span>
      );
    }

    return (
      <div key={key} className="flex flex-col gap-1">
        <label htmlFor={`sheet-${key}`} className="text-xs font-semibold text-slate-700">
          {POINT_LABELS[key]} (Ω)
        </label>
        <div className="relative">
          <input
            id={`sheet-${key}`}
            type="text"
            inputMode="decimal"
            disabled={!isAdminMode}
            value={raw}
            onChange={(e) => {
              setErrorMsg('');
              setForm((prev) => ({ ...prev, [key]: e.target.value }));
            }}
            placeholder="0.00"
            className={`min-h-[44px] w-full rounded-xl border px-3 py-2.5 pr-8 font-mono text-sm font-semibold tabular-nums transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-75 ${borderClass}`}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
            Ω
          </span>
        </div>
        <div className="min-h-[16px]">{helperEl}</div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingRecord ? 'Edit Data Jembatan' : 'Input Cepat Data Lapangan'}
    >
      <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:max-w-2xl md:rounded-2xl">
        {/* Android Bottom Sheet Drag Handle */}
        <div className="pt-3 md:hidden">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              {isReadOnly
                ? `Detail · ${editingRecord?.kodeJembatan ?? 'Jembatan'} (Read Only)`
                : isWorkerMode
                  ? `Update Rod & Status · ${editingRecord?.kodeJembatan ?? ''}`
                  : editingRecord
                    ? `Edit · ${editingRecord.kodeJembatan}`
                    : 'Input Cepat Grounding 20kV'}
            </h2>
            <p className="text-xs text-slate-500">
              {isReadOnly
                ? 'Mode Pengawas: tampilan lihat saja tanpa izin ubah data.'
                : isWorkerMode
                  ? 'Mode Pekerja: hanya menambah jumlah rod, status terkoneksi, & kendala.'
                  : `Parameter jembatan, status koneksi, & hasil ukur F1a–F2b (≤ ${STANDAR_OHM} Ω)`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup form"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Sheet Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {savedNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{savedNotice}</span>
              </div>
            )}

            {isReadOnly && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
                <Eye className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>Mode Pengawas (Read Only): Anda hanya dapat melihat detail data jembatan.</span>
              </div>
            )}

            {isWorkerMode && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-medium text-amber-950">
                <Wrench className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>Mode Pekerja: hanya kolom Jumlah Rod, Status Koneksi, dan Kendala yang dapat diperbarui.</span>
              </div>
            )}

            {/* Identitas Jembatan */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="sheet-kode" className="text-xs font-semibold text-slate-700">
                  Kode Jembatan <span className="text-rose-600">*</span>
                </label>
                <input
                  ref={kodeInputRef}
                  id="sheet-kode"
                  type="text"
                  required
                  disabled={!isAdminMode}
                  value={form.kodeJembatan}
                  onChange={(e) => {
                    setErrorMsg('');
                    setForm((prev) => ({ ...prev, kodeJembatan: e.target.value }));
                  }}
                  placeholder="Contoh: JK-20KV-009"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-semibold uppercase text-slate-900 placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="sheet-lokasi" className="text-xs font-semibold text-slate-700">
                  Lokasi / Penyulang
                </label>
                <input
                  id="sheet-lokasi"
                  type="text"
                  disabled={!isAdminMode}
                  value={form.lokasi}
                  onChange={(e) => setForm((prev) => ({ ...prev, lokasi: e.target.value }))}
                  placeholder="Penyulang Merak · KM 14+200"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
            </div>

            {/* Bentang, Jumlah Rod, Tanggal */}
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="sheet-bentang" className="text-xs font-semibold text-slate-700">
                  Bentang (cm) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="sheet-bentang"
                  type="text"
                  inputMode="decimal"
                  required
                  disabled={!isAdminMode}
                  value={form.bentang}
                  onChange={(e) => {
                    setErrorMsg('');
                    setForm((prev) => ({ ...prev, bentang: e.target.value }));
                  }}
                  placeholder="400"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="sheet-rod" className="text-xs font-semibold text-slate-700">
                  Jumlah Rod <span className="text-rose-600">*</span>
                </label>
                <input
                  ref={rodInputRef}
                  id="sheet-rod"
                  type="number"
                  min={0}
                  max={200}
                  required
                  disabled={isReadOnly}
                  value={form.jumlahRod}
                  onChange={(e) => {
                    setErrorMsg('');
                    setForm((prev) => ({ ...prev, jumlahRod: e.target.value }));
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
                {!isReadOnly && (
                  <div className="flex items-center gap-1 pt-0.5">
                    {[1, 2, 4].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => adjustRod(inc)}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        +{inc}
                      </button>
                    ))}
                  </div>
                )}
                {(() => {
                  const bentangNum = Number(form.bentang.trim().replace(',', '.'));
                  const rodNum = Number(form.jumlahRod.trim());
                  const rule = evaluateRodRule({
                    bentang: Number.isFinite(bentangNum) ? bentangNum : 0,
                    jumlahRod: Number.isFinite(rodNum) ? rodNum : 0,
                  });
                  if (!rule.applicable) return null;
                  return rule.isCompliant ? (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      Sesuai ({rule.requiredRod} rod)
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-rose-600">
                      Wajib {rule.requiredRod} rod
                    </span>
                  );
                })()}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="sheet-tanggal" className="text-xs font-semibold text-slate-700">
                  Tgl Ukur
                </label>
                <input
                  id="sheet-tanggal"
                  type="date"
                  disabled={!isAdminMode}
                  value={form.tanggalUkur}
                  onChange={(e) => setForm((prev) => ({ ...prev, tanggalUkur: e.target.value }))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
            </div>

            {/* Status Koneksi & Kendala Otomatis */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <span className="block text-xs font-semibold text-slate-700">
                Status Koneksi Grounding <span className="text-rose-600">*</span>
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => handleStatusChange(ConnectionStatus.CONNECTED)}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    form.status === ConnectionStatus.CONNECTED
                      ? 'bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Terkoneksi (Finish)
                </button>
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => handleStatusChange(ConnectionStatus.DISCONNECTED)}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    form.status === ConnectionStatus.DISCONNECTED
                      ? 'bg-white text-amber-800 shadow-xs ring-1 ring-amber-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Tidak Terkoneksi
                </button>
              </div>

              {form.status === ConnectionStatus.DISCONNECTED && (
                <div className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <span className="block text-xs font-semibold text-amber-900">
                    Pilih Kendala Lapangan <span className="text-rose-600">*</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {KENDALA_OPTIONS.map((option) => {
                      const active = form.kendala === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleKendalaChange(option)}
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                            active
                              ? 'border-amber-600 bg-amber-100/80 text-amber-950'
                              : 'border-amber-200/80 bg-white text-slate-700 hover:border-amber-300'
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>

                  {form.kendala === IssueCategory.LAINNYA && (
                    <div className="pt-1">
                      <label htmlFor="sheet-kendala-lain" className="mb-1 block text-xs font-semibold text-amber-900">
                        Detail Kendala Lainnya <span className="text-rose-600">*</span>
                      </label>
                      <input
                        ref={customKendalaRef}
                        id="sheet-kendala-lain"
                        type="text"
                        disabled={isReadOnly}
                        value={form.kendalaLainnya}
                        onChange={(e) => {
                          setErrorMsg('');
                          setForm((prev) => ({ ...prev, kendalaLainnya: e.target.value }));
                        }}
                        placeholder="Tuliskan kendala di lapangan..."
                        className="min-h-[44px] w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pengukuran F1a, F1b, F2a, F2b */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Hasil Ukur Tahanan (Standar ≤ {STANDAR_OHM.toFixed(2)} Ω)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {POINT_KEYS.map((key) => renderPointInput(key))}
              </div>
            </div>

            {/* Catatan */}
            <div className="border-t border-slate-100 pt-4">
              <label htmlFor="sheet-catatan" className="mb-1 block text-xs font-semibold text-slate-700">
                Catatan Lapangan (Opsional)
              </label>
              <input
                id="sheet-catatan"
                type="text"
                disabled={!isAdminMode}
                value={form.catatan}
                onChange={(e) => setForm((prev) => ({ ...prev, catatan: e.target.value }))}
                placeholder="Kondisi tanah, tindak lanjut, dll."
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
          </div>

          {/* Sticky Bottom Sheet CTA Bar */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 bg-white px-5 py-3.5">
            {isReadOnly ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Tutup
              </button>
            ) : (
              <>
                {isAdminMode && !editingRecord && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void validateAndSubmit(true)}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Simpan &amp; Lanjut
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[48px] flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform hover:bg-blue-800 active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {saving
                    ? 'Menyimpan...'
                    : isWorkerMode
                      ? 'Simpan Rod & Status'
                      : editingRecord
                        ? 'Simpan Perubahan'
                        : 'Simpan Data'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
