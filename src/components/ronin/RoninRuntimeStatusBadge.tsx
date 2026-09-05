/**
 * RONIN CORE v1.2 — Minimal Runtime Health Status Badge
 * Displays current local model runtime state without layout disruption.
 *
 * Supported exact Phase 4 states:
 * - Dev Mock (Dev Mock Engine)
 * - Local AI Initializing
 * - Local AI Ready (Local Runtime Ready)
 * - Local AI Unavailable
 * - Fallback (Deterministic Fallback)
 * - Deterministic Engine
 */

import React, { useEffect, useState } from 'react';
import { roninCore } from '../../services/ronin';

export const RoninRuntimeStatusBadge: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [statusText, setStatusText] = useState<string>('Dev Mock');
  const [indicatorColor, setIndicatorColor] = useState<string>('bg-blue-400');

  useEffect(() => {
    const updateStatus = () => {
      const runtime = roninCore.getRuntime();
      const status = runtime.getStatus();
      const adapter = roninCore.getActiveModelAdapter();
      const isMock = adapter.id.includes('mock') || adapter.id.includes('dev');
      const isLocal = adapter.id.includes('local') || adapter.id.includes('gguf');

      if (adapter.id === 'deterministic-core-v1.1') {
        setStatusText('Deterministic Engine');
        setIndicatorColor('bg-brand-400');
      } else if (isMock) {
        setStatusText('Dev Mock');
        setIndicatorColor('bg-blue-400');
      } else if (status === 'initializing') {
        setStatusText('Local AI Initializing');
        setIndicatorColor('bg-amber-400 animate-pulse');
      } else if (status === 'ready' && isLocal) {
        setStatusText('Local AI Ready');
        setIndicatorColor('bg-emerald-400');
      } else if (status === 'unavailable') {
        setStatusText('Local AI Unavailable');
        setIndicatorColor('bg-slate-400');
      } else {
        // Fallback state (Deterministic Fallback)
        setStatusText('Fallback');
        setIndicatorColor('bg-amber-500/80');
      }
    };

    updateStatus();
    const interval = setInterval(updateStatus, 2500);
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
