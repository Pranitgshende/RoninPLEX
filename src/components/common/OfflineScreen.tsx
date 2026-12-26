import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { WifiOff, RefreshCw, Download, AlertTriangle, X } from 'lucide-react';
import { useNetwork } from '../../context/NetworkContext';
import { PremiumGlowBorder } from './PremiumGlowBorder';
import { DownloadCenterModal } from '../downloads/DownloadCenterModal';

const EXEMPT_ROUTE_PATTERN = /^\/(settings|watchlist|watch)(\/|$)/;

export const OfflineScreen: React.FC = () => {
  const { status, isChecking, isDismissedOffline, checkConnectivity, dismissOffline } = useNetwork();
  const location = useLocation();
  const [isDownloadCenterOpen, setIsDownloadCenterOpen] = useState(false);
  const [isUnreachableDismissed, setIsUnreachableDismissed] = useState(false);

  const isExemptRoute = EXEMPT_ROUTE_PATTERN.test(location.pathname);
  const showFullScreen = status === 'offline' && !isDismissedOffline && !isExemptRoute;
  const showOfflineBanner = status === 'offline' && (isDismissedOffline || isExemptRoute);
  const showApiUnreachableBanner = status === 'api_unreachable' && !isUnreachableDismissed && !isExemptRoute;

  const handleRetry = () => {
    void checkConnectivity();
  };

  if (status === 'online' && !isDownloadCenterOpen) {
    return null;
  }

  return (
    <>
      {showFullScreen && (
        <div
          className="fixed inset-0 z-[42] flex items-center justify-center p-4 sm:p-6 bg-background/95 backdrop-blur-xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offline-screen-title"
        >
          <div className="w-full max-w-md">
            <PremiumGlowBorder
              borderRadius="rounded-2xl"
              intensity="subtle"
              innerClassName="bg-surface-200/95 backdrop-blur-2xl"
            >
              <div className="p-6 sm:p-8 text-center space-y-6">
                <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto shadow-lg shadow-rose-500/10">
                  <WifiOff className="w-8 h-8" />
                </div>

                <div className="space-y-2">
                  <h2 id="offline-screen-title" className="text-2xl font-bold text-white font-display tracking-tight">
                    You're Offline
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Check your internet connection to browse live catalogs. Your watchlist and downloaded videos are still available locally.
                  </p>
                </div>

                <div className="flex flex-col gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleRetry}
                    disabled={isChecking}
                    aria-busy={isChecking}
                    className="w-full px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-brand-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
                    <span>{isChecking ? 'Checking Connection...' : 'Retry Connection'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsDownloadCenterOpen(true)}
                    className="w-full px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-100 text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-brand-400" />
                    <span>Open Downloads</span>
                  </button>

                  <button
                    type="button"
                    onClick={dismissOffline}
                    className="w-full px-5 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    Continue Offline
                  </button>
                </div>
              </div>
            </PremiumGlowBorder>
          </div>
        </div>
      )}

      {showOfflineBanner && (
        <div
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-md z-[42] bg-surface-200/95 backdrop-blur-xl border border-rose-500/30 rounded-2xl px-4 py-3 shadow-2xl shadow-black/60 flex items-center gap-3"
          role="status"
          aria-live="polite"
        >
          <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
          <p className="text-xs text-slate-200 flex-1">
            Offline mode — showing cached & local content.
          </p>
          <button
            type="button"
            onClick={() => setIsDownloadCenterOpen(true)}
            className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            Downloads
          </button>
          <button
            type="button"
            onClick={handleRetry}
            disabled={isChecking}
            className="px-2.5 py-1 rounded-lg bg-brand-600/80 hover:bg-brand-500 disabled:opacity-60 text-[11px] font-semibold text-white transition-colors flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {showApiUnreachableBanner && (
        <div
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-lg z-[42] bg-surface-200/95 backdrop-blur-xl border border-amber-500/30 rounded-2xl px-4 py-3 shadow-2xl shadow-black/60 flex items-center gap-3"
          role="status"
          aria-live="polite"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <p className="text-xs text-slate-200 flex-1">
            Cannot reach TMDB API — possible ISP DNS block or outage. Anime & local data still work.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            disabled={isChecking}
            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-[11px] font-semibold text-amber-200 border border-amber-500/30 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => setIsUnreachableDismissed(true)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Dismiss network notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <DownloadCenterModal
        isOpen={isDownloadCenterOpen}
        onClose={() => setIsDownloadCenterOpen(false)}
      />
    </>
  );
};
