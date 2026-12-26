/**
 * RONIN CORE v2.1.5 — In-Player Active Playback HUD (Phase E)
 * Lightweight, non-dimming heads-up display anchored over active video playback.
 * Invariant: Presentation surface layer only.
 * Communicates exclusively through useRoninUI() and roninCore.chat().
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, Send, X, Maximize2, Play, Check } from 'lucide-react';
import { useMotionPresence } from '../../animation/hooks/useMotionPresence';
import { RoninAvatar, RoninAvatarState } from './RoninAvatar';
import { roninCore } from '../../services/ronin/RoninCore';
import type { RoninMediaRef } from '../../services/ronin/RoninTypes';
import { useRoninUI } from '../../context/RoninUIContext';
import { getPosterUrl } from '../../utils/helpers';

const HUD_QUICK_ACTIONS = [
  { label: 'Pause', prompt: 'pause' },
  { label: 'Resume', prompt: 'resume' },
  { label: 'Skip 30s', prompt: 'skip forward 30 seconds' },
  { label: 'Next Ep', prompt: 'next episode' },
  { label: 'Add to Watchlist', prompt: 'add to watchlist' },
];

export const RoninHUD: React.FC = () => {
  const { isOpen, initialQuery, closeRonin, surfaceMode, expandToModal } = useRoninUI();
  const location = useLocation();

  const isHUDActive = isOpen && surfaceMode === 'hud';

  const [inputQuery, setInputQuery] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [avatarState, setAvatarState] = useState<RoninAvatarState>('idle');
  const [lastResponse, setLastResponse] = useState<string | null>(null);
  const [topPick, setTopPick] = useState<RoninMediaRef | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const hudContainerRef = useRef<HTMLDivElement>(null);

  const { ref: motionRef, shouldRender } = useMotionPresence(isHUDActive, 'scale');

  // Focus tracking & restoration
  useEffect(() => {
    if (isHUDActive) {
      triggerElementRef.current = document.activeElement as HTMLElement | null;
      if (initialQuery) {
        setInputQuery(initialQuery);
      }
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      setAvatarState('idle');
      setLastResponse(null);
      setTopPick(null);
      if (triggerElementRef.current && typeof triggerElementRef.current.focus === 'function') {
        const el = triggerElementRef.current;
        triggerElementRef.current = null;
        setTimeout(() => {
          el.focus();
        }, 50);
      }
    }
  }, [isHUDActive, initialQuery]);

  // Route change auto-close
  useEffect(() => {
    if (isOpen) {
      closeRonin();
    }
  }, [location.key]);

  // Global Escape handler
  useEffect(() => {
    if (!isHUDActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRonin();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isHUDActive, closeRonin]);

  // Click-away listener (non-blocking pointerdown)
  useEffect(() => {
    if (!isHUDActive) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (hudContainerRef.current && !hudContainerRef.current.contains(e.target as Node)) {
        closeRonin();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isHUDActive, closeRonin]);

  // Submission handler
  const handleSubmit = useCallback(async (queryToSubmit?: string) => {
    const raw = (queryToSubmit !== undefined ? queryToSubmit : inputQuery).trim();
    if (!raw || isProcessing) return;

    setIsProcessing(true);
    setAvatarState('thinking');
    setInputQuery('');
    setLastResponse(null);
    setTopPick(null);

    try {
      const response = await roninCore.chat({
        message: raw,
      });

      setLastResponse(response.message);
      setAvatarState(response.avatarState || 'happy');

      if (response.mediaResults && response.mediaResults.length > 0) {
        setTopPick(response.mediaResults[0]);
      }
    } catch (err: any) {
      setLastResponse(err?.message || 'An error occurred.');
      setAvatarState('surprised');
    } finally {
      setIsProcessing(false);
    }
  }, [inputQuery, isProcessing]);

  if (!shouldRender) return null;

  return (
    <div
      id="ronin-hud-container"
      ref={hudContainerRef}
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] pointer-events-none select-none w-full max-w-xl px-4 flex flex-col items-center gap-2"
    >
      <div
        ref={motionRef as any}
        id="ronin-hud"
        role="region"
        aria-label="Ronin Playback HUD"
        className="pointer-events-auto w-full flex flex-col gap-2"
      >
        {/* Top Recommendation or Status Card if present */}
        {(lastResponse || topPick) && (
          <div className="rounded-2xl bg-surface-200/95 backdrop-blur-xl border border-brand-500/40 shadow-2xl p-3 flex flex-col gap-2 text-xs text-slate-200 ring-1 ring-white/10 animate-fade-in">
            {lastResponse && (
              <div className="flex items-center justify-between gap-2">
                <span className="line-clamp-2">{lastResponse}</span>
                <button
                  type="button"
                  onClick={expandToModal}
                  className="flex items-center gap-1 text-[11px] font-semibold text-brand-400 hover:text-brand-300 transition-colors shrink-0"
                  title="Expand to Full Modal"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Expand</span>
                </button>
              </div>
            )}
            {topPick && (
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-surface-100/80 border border-white/5">
                <img
                  src={getPosterUrl(topPick.posterPath || '')}
                  alt={topPick.title}
                  className="w-8 h-12 object-cover rounded shadow"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-white truncate">{topPick.title}</div>
                  <div className="text-[10px] text-slate-400 capitalize">{topPick.mediaType}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSubmit(`play ${topPick.title}`)}
                  className="p-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white shadow transition-colors"
                  title={`Play ${topPick.title}`}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Quick Action Chips */}
        <div className="flex items-center justify-center gap-1.5 overflow-x-auto py-1 scrollbar-none">
          {HUD_QUICK_ACTIONS.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => handleSubmit(action.prompt)}
              disabled={isProcessing}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-surface-200/80 hover:bg-brand-600/30 text-slate-300 hover:text-white border border-white/10 hover:border-brand-500/40 backdrop-blur-md transition-all active:scale-95 disabled:opacity-50"
            >
              {action.label}
            </button>
          ))}
        </div>

        {/* Main Floating Input Pill */}
        <div className="rounded-full bg-surface-200/90 backdrop-blur-xl border border-brand-500/30 shadow-2xl p-1.5 pl-3 flex items-center gap-2 ring-1 ring-white/10">
          <div className="flex items-center shrink-0">
            <RoninAvatar state={avatarState} size="sm" interactive={false} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit();
            }}
            className="flex-1 flex items-center"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Ask Ronin or command playback..."
              disabled={isProcessing}
              className="w-full bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none disabled:opacity-50"
            />
          </form>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!inputQuery.trim() || isProcessing}
            className="p-1.5 rounded-full bg-brand-600 hover:bg-brand-500 text-white disabled:opacity-30 disabled:hover:bg-brand-600 transition-colors shadow-sm"
            title="Send"
          >
            <Send className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={expandToModal}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            title="Expand to Full Modal"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={closeRonin}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            title="Close HUD (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
