import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  darkBg?: boolean;
}

export function PWAInstallButton({ darkBg = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const btnCls = darkBg
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-lg transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1463FF] bg-[#EBF2FF] hover:bg-[#DCE8FF] rounded-lg transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button onClick={install} className={btnCls}>
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Pasang Aplikasi</span>
        <span className="sm:hidden">Pasang</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button onClick={() => setShowIOSGuide(true)} className={btnCls}>
          <Download className="w-3.5 h-3.5" />
          Pasang
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#081B41]/60 p-4">
            <div className="w-full max-w-sm bg-white border border-[#DCE6FA] rounded-2xl p-6 space-y-3 text-[#0B1D47]">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Pasang di iPhone / iPad</h3>
                <button onClick={() => setShowIOSGuide(false)} className="p-1 text-[#6C7FA6] hover:text-[#0B1D47]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#4B5F8A] leading-relaxed">
                1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.<br />
                2. Pilih <strong>Tambahkan ke Layar Utama</strong> agar mudah dibuka kapan saja.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 text-sm font-semibold bg-[#1463FF] hover:bg-[#0D4ED1] text-white rounded-xl"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-[#081B41] text-white px-3.5 py-2 text-xs font-medium shadow-md border border-[#152E63]">
      <WifiOff className="w-3.5 h-3.5 text-[#60A5FA]" />
      Mode offline — fitur tetap berjalan
    </div>
  );
}
