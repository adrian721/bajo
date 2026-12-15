import { AlertTriangle, CheckCircle2, Minus } from 'lucide-react';
import { STANDAR_OHM, evaluatePoint } from '../types/grounding';

interface ResistanceCellProps {
  value: number | null;
  label?: string;
  compact?: boolean;
}

export function ResistanceCell({ value, label, compact = false }: ResistanceCellProps) {
  const state = evaluatePoint(value);

  if (state === 'belum_diukur' || value === null) {
    return (
      <div
        className={`inline-flex items-center justify-end gap-1.5 font-mono text-xs tabular-nums text-slate-400 ${
          compact ? 'px-1.5 py-1' : 'px-2 py-1'
        }`}
        title={label ? `${label}: Belum diukur` : 'Belum diukur'}
      >
        <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>—</span>
      </div>
    );
  }

  if (state === 'memenuhi') {
    return (
      <div
        className={`inline-flex items-center justify-end gap-1 rounded-md border border-emerald-200 bg-emerald-50/80 font-mono text-xs font-semibold tabular-nums text-emerald-800 ${
          compact ? 'px-1.5 py-0.5' : 'px-2 py-1'
        }`}
        title={`${label ? `${label}: ` : ''}${value.toFixed(2)} Ω — Memenuhi standar (≤ ${STANDAR_OHM} Ω)`}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
        <span>{value.toFixed(2)}</span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-end gap-1 rounded-md border border-rose-200 bg-rose-50 font-mono text-xs font-semibold tabular-nums text-rose-800 ${
        compact ? 'px-1.5 py-0.5' : 'px-2 py-1'
      }`}
      title={`${label ? `${label}: ` : ''}${value.toFixed(2)} Ω — Melebihi standar (> ${STANDAR_OHM} Ω)`}
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
      <span>{value.toFixed(2)}</span>
    </div>
  );
}
