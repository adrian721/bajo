import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { STANDAR_OHM } from '../types/grounding';

export function StandardsGuideView() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
        <h2 className="text-lg font-bold text-slate-900">
          Standar Pengukuran Rod Grounding Jembatan Kabel 20kV
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Sistem pentanahan jembatan kabel tegangan menengah 20kV berfungsi mengalirkan arus gangguan dan muatan induksi ke tanah secara aman untuk melindungi peralatan kabel dan keselamatan personel lapangan.
        </p>

        <div className="mt-6 space-y-5 border-t border-slate-100 pt-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              01. Ambang Batas Tahanan Pentanahan (≤ {STANDAR_OHM.toFixed(2)} Ω)
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Memenuhi Standar (≤ 5,00 Ω)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-emerald-900/80">
                  Nilai ukur pada titik F1a, F1b, F2a, dan F2b kurang dari atau sama dengan 5,00 Ohm. Sistem layak dioperasikan.
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                  <AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />
                  <span>Melebihi Batas (&gt; 5,00 Ω)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-rose-900/80">
                  Diperlukan perbaikan tahanan tanah melalui penambahan rod paralel, kedalaman elektroda, atau injeksi bentonit/garam konduktif.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="text-sm font-bold text-slate-900">
              02. Penamaan Titik Pengukuran (F1a, F1b, F2a, F2b)
            </h3>
            <ul className="mt-2.5 space-y-2 text-sm text-slate-600">
              <li>
                <strong className="font-mono text-slate-900">F1a &amp; F1b</strong> — Titik ukur elektroda grounding pada sisi pangkal/fondasi 1 jembatan kabel (jalur kanan dan kiri).
              </li>
              <li>
                <strong className="font-mono text-slate-900">F2a &amp; F2b</strong> — Titik ukur elektroda grounding pada sisi ujung/fondasi 2 jembatan kabel (jalur kanan dan kiri).
              </li>
            </ul>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="text-sm font-bold text-slate-900">
              03. Ketentuan Jumlah Rod Berdasarkan Panjang Bentang
            </h3>
            <ul className="mt-2.5 space-y-2 text-sm text-slate-600">
              <li>
                <strong className="font-mono text-slate-900">Bentang ≥ 400 cm (4 m)</strong> — Wajib terpasang <strong className="text-slate-900">4 rod</strong> grounding.
              </li>
              <li>
                <strong className="font-mono text-slate-900">Bentang &lt; 400 cm (4 m)</strong> — Wajib terpasang <strong className="text-slate-900">2 rod</strong> grounding.
              </li>
              <li className="text-xs text-slate-500">
                Catatan: Data dengan jumlah rod <strong className="font-mono text-slate-700">0</strong> dikecualikan dari penandaan pelanggaran aturan.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
        <h2 className="text-lg font-bold text-slate-900">
          Klasifikasi Status &amp; Kendala Lapangan
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Setiap jembatan kabel wajib dicatat status koneksinya antara rod grounding dengan struktur jembatan/shield kabel.
        </p>

        <dl className="mt-5 space-y-4 border-t border-slate-100 pt-5 text-sm">
          <div>
            <dt className="font-semibold text-emerald-700">Terkoneksi (Finish)</dt>
            <dd className="mt-0.5 text-slate-600">
              Seluruh konduktor BC, klem, dan kupingan telah terhubung permanen dari rod ke struktur jembatan kabel 20kV.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-amber-800">Kendala: Material</dt>
            <dd className="mt-0.5 text-slate-600">
              Kekurangan komponen seperti kabel BC, klem sambung, bimetal, atau sepatu kabel di lokasi kerja.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-amber-800">Kendala: Kupingan</dt>
            <dd className="mt-0.5 text-slate-600">
              Pelat/kupingan terminasi grounding pada rangka baja jembatan kabel belum terpasang atau perlu pengelasan ulang.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-amber-800">Kendala: Pipa belum ready</dt>
            <dd className="mt-0.5 text-slate-600">
              Pipa pelindung konduktor turun (riser pipe) belum tersedia atau belum terpasang pada tiang/struktur jembatan.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-amber-800">Kendala: Lainnya</dt>
            <dd className="mt-0.5 text-slate-600">
              Hambatan non-material seperti utilitas bawah tanah, genangan air, izin lokasi, atau kondisi sipil khusus.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
