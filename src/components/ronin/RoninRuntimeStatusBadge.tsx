/**
 * RONIN CORE v1.2 — Minimal Runtime Health Status Badge
 * Displays current local model runtime state without layout disruption.
 * Exposes: Ready, Initializing, Unavailable, or Deterministic Fallback.
 */

import React, { useEffect, useState } from 'react';
import { roninCore } from '../../services/ronin';

export const RoninRuntimeStatusBadge: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [statusText, setStatusText] = useState<string>('Deterministic Core');
  const [indicatorColor, setIndicatorColor] = useState<string>('bg-brand-400');

  useEffect(() => {
    const updateStatus = () => {
      const runtime = roninCore.getRuntime();
      const status = runtime.getStatus();
      const adapter = roninCore.getActiveModelAdapter();

      if (adapter.id === 'deterministic-core-v1.1') {
        setStatusText('Deterministic Engine');
        setIndicatorColor('bg-brand-400');
      } else if (status === 'ready') {
        const isMock = adapter.id.includes('mock') || adapter.id.includes('dev');
        setStatusText(isMock ? 'Dev Mock Engine' : 'Local Runtime Ready');
        setIndicatorColor('bg-emerald-400');
      } else if (status === 'initializing') {
        setStatusText('Initializing Runtime...');
        setIndicatorColor('bg-amber-400 animate-pulse');
      } else if (status === 'unavailable' || status === 'error') {
        setStatusText('Deterministic Fallback');
        setIndicatorColor('bg-slate-400');
      } else {
        setStatusText('Deterministic Core');
        setIndicatorColor('bg-brand-400');
      }
    };

    updateStatus();
    // Re-check periodically or on demand
    const interval = setInterval(updateStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-200/70 border border-white/5 text-[11px] font-medium text-slate-300 select-none shadow-sm backdrop-blur-sm ${className}`}
      title="Ronin AI Local Model Runtime Status"
    >
      <span className={`w-1.5 h-1.5 rounded-full ${indicatorColor}`} />
      <span>{statusText}</span>
    </div>
  );
};
