import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  ConnectionStatus,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  POINT_KEYS,
  POINT_LABELS,
  STANDAR_OHM,
  compareInspectionRecords,
  evaluatePoint,
  evaluateRodRule,
  formatKendalaDisplay,
  getRecordMetrics,
} from '../types/grounding';

import { UserRole } from '../types/user';

interface AnalyticsViewProps {
  records: GroundingRecord[];
  userRole: UserRole;
  onFilterByKendala: (kendala: IssueCategory) => void;
  onEditRecord: (record: GroundingRecord) => void;
}

export function AnalyticsView({
  records,
  userRole,
  onFilterByKendala,
  onEditRecord,
}: AnalyticsViewProps) {
  const disconnectedRecords = records.filter(
    (r) => r.status === ConnectionStatus.DISCONNECTED,
  );

  const kendalaStats = KENDALA_OPTIONS.map((category) => {
    const items = disconnectedRecords.filter((r) => r.kendala === category);
    const pct =
      disconnectedRecords.length > 0
        ? Math.round((items.length / disconnectedRecords.length) * 100)
        : 0;
    return {
      category,
      count: items.length,
      pct,
      totalRod: items.reduce((sum, r) => sum + r.jumlahRod, 0),
    };
  });

  const pointStats = POINT_KEYS.map((key) => {
    const measured = records
      .map((r) => r[key])
      .filter((v): v is number => v !== null && !Number.isNaN(v));
    const pass = measured.filter((v) => evaluatePoint(v) === 'memenuhi').length;
    const fail = measured.filter((v) => evaluatePoint(v) === 'melebihi').length;
    const avg =
      measured.length > 0
        ? measured.reduce((sum, v) => sum + v, 0) / measured.length
        : null;
    const max = measured.length > 0 ? Math.max(...measured) : null;

    return {
      key,
      label: POINT_LABELS[key],
      totalMeasured: measured.length,
      pass,
      fail,
      avg,
      max,
    };
  });

  const actionNeededRecords = records
    .filter((rec) => {
      const { compliance } = getRecordMetrics(rec);
      const rodRule = evaluateRodRule(rec);
      return (
        rec.status === ConnectionStatus.DISCONNECTED ||
        compliance === 'melebihi' ||
        (rodRule.applicable && !rodRule.isCompliant)
      );
    })
    .sort(compareInspectionRecords);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Kendala Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <div className="mb-5 border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Distribusi Kendala Tidak Terkoneksi
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Total {disconnectedRecords.length} jembatan kabel belum terkoneksi dari {records.length} jembatan terdata.
            </p>
          </div>

          <div className="space-y-4">
            {kendalaStats.map((stat) => (
              <div key={stat.category} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <button
                    type="button"
                    onClick={() => onFilterByKendala(stat.category)}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-blue-700"
                  >
                    <span>{stat.category}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  </button>
                  <div className="font-mono text-xs tabular-nums text-slate-600">
                    <strong className="text-slate-900">{stat.count}</strong> jembatan · {stat.pct}% · {stat.totalRod} rod
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${stat.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Per-Point Resistance Stats */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <div className="mb-5 border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Rekap Pengukuran Titik F1a – F2b
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Evaluasi kepatuhan terhadap batas standar maksimum {STANDAR_OHM.toFixed(2)} Ω per titik ukur.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Titik</th>
                  <th className="px-3 py-2 text-right">Terukur</th>
                  <th className="px-3 py-2 text-right">≤ {STANDAR_OHM} Ω</th>
                  <th className="px-3 py-2 text-right">&gt; {STANDAR_OHM} Ω</th>
                  <th className="px-3 py-2 text-right">Rata-rata</th>
                  <th className="py-2 pl-3 text-right">Maksimum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
                {pointStats.map((pt) => (
                  <tr key={pt.key}>
                    <td className="py-3 pr-3 font-sans text-sm font-bold text-slate-900">
                      {pt.label}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">{pt.totalMeasured}</td>
                    <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                      {pt.pass}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-rose-700">
                      {pt.fail}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700">
                      {pt.avg !== null ? `${pt.avg.toFixed(2)} Ω` : '—'}
                    </td>
                    <td
                      className={`py-3 pl-3 text-right font-semibold ${
                        pt.max !== null && pt.max > STANDAR_OHM
                          ? 'text-rose-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {pt.max !== null ? `${pt.max.toFixed(2)} Ω` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Priority Follow-Up Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daftar Tindak Lanjut Lapangan
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Jembatan kabel yang masih berstatus Tidak Terkoneksi, tahanan melebihi {STANDAR_OHM} Ω, atau jumlah rod belum sesuai aturan bentang.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-600">
            {actionNeededRecords.length} item prioritas
          </span>
        </div>

        {actionNeededRecords.length === 0 ? (
          <div className="flex items-center gap-2 py-6 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Seluruh jembatan kabel telah terkoneksi, memenuhi standar ≤ {STANDAR_OHM} Ω, dan sesuai aturan jumlah rod.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {actionNeededRecords.map((rec) => {
              const metrics = getRecordMetrics(rec);
              const rodRule = evaluateRodRule(rec);
              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div className="min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {rec.kodeJembatan}
                      </span>
                      {rodRule.applicable && !rodRule.isCompliant && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" aria-hidden="true" />
                          {rodRule.shortBadge}
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        {rec.lokasi || 'Tanpa lokasi'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {rec.status === ConnectionStatus.DISCONNECTED && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                          Tidak Terkoneksi ({formatKendalaDisplay(rec)})
                        </span>
                      )}
                      {metrics.compliance === 'melebihi' && (
                        <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                          Tahanan Maks {metrics.maxOhm?.toFixed(2)} Ω (&gt; {STANDAR_OHM} Ω)
                        </span>
                      )}
                      {rodRule.applicable && !rodRule.isCompliant && (
                        <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                          {rodRule.ruleLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onEditRecord(rec)}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {userRole === UserRole.USER
                      ? 'Lihat Detail'
                      : userRole === UserRole.PEKERJA
                        ? 'Update Rod & Status'
                        : 'Perbarui Data'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
