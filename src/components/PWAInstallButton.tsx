import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'banner';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showDesktopGuide, setShowDesktopGuide] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok && onInstalled) {
        onInstalled();
      }
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    setShowDesktopGuide(true);
  };

  if (variant === 'banner') {
    if ((!isInstallable && !isIOS) || dismissedBanner) {
      return null;
    }

    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-3 text-slate-900">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 sm:text-sm">
                Pasang Aplikasi Grounding 20kV di Perangkat
              </p>
              <p className="text-[11px] text-slate-600 sm:text-xs">
                Akses instan dari layar utama, tetap berjalan saat offline, dan sinkron otomatis saat online.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {isIOS ? 'Cara Pasang iOS' : 'Install Aplikasi'}
            </button>
            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              aria-label="Tutup banner instalasi"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-blue-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  if (variant === 'card') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-blue-700/25 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800 transition-colors hover:bg-blue-100"
        >
          {isIOS ? (
            <Share className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {isInstallable
            ? 'Install Aplikasi (PWA Offline)'
            : isIOS
              ? 'Pasang di Layar Utama iPhone / iPad'
              : 'Panduan Install Aplikasi di Perangkat'}
        </button>

        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
        {showDesktopGuide && <BrowserInstallModal onClose={() => setShowDesktopGuide(false)} />}
      </>
    );
  }

  // Compact variant: shown when native prompt is ready or on iOS, or discreet fallback
  if (!isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-700/25 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 sm:flex-none whitespace-nowrap"
      >
        {isIOS ? (
          <Share className="h-4 w-4 text-blue-700" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 text-blue-700" aria-hidden="true" />
        )}
        {isIOS ? 'Pasang iOS' : 'Install App'}
      </button>

      {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
    </>
  );
};

function IOSInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Panduan instalasi di iOS Safari"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <h3 className="text-base font-bold text-slate-900">
          Pasang Grounding 20kV di iPhone / iPad
        </h3>
        <ol className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
          <li>
            1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah/atas Safari.
          </li>
          <li>
            2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
          </li>
          <li>
            3. Ketuk <strong>Tambah (Add)</strong> agar aplikasi bisa dibuka penuh dan berjalan offline.
          </li>
        </ol>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 min-h-[44px] w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
}

function BrowserInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Panduan instalasi aplikasi PWA"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <h3 className="text-base font-bold text-slate-900">
          Cara Install Aplikasi (PWA)
        </h3>
        <ol className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
          <li>
            1. Di <strong>Android Chrome / Edge</strong>: ketuk menu titik tiga (⋮) lalu pilih <strong>Tambahkan ke Layar Utama</strong> atau <strong>Install Aplikasi</strong>.
          </li>
          <li>
            2. Di <strong>Desktop Chrome / Edge</strong>: klik ikon layar/install di sisi kanan bilah alamat browser.
          </li>
        </ol>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 min-h-[44px] w-full rounded-xl bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}
