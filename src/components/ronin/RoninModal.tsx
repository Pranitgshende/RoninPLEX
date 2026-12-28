/**
 * RONIN CORE v2.1.3 — Ronin AI Global Modal
 * Centralized, accessible conversational companion surface for universal
 * natural-language interaction, media discovery, recommendations, playback control,
 * and conversational context.
 *
 * Invariant: UI presentation surface ONLY.
 * Dispatches exclusively to authoritative RoninCore facade. Zero direct execution.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  X,
  Send,
  Sparkles,
  Play,
  RotateCcw,
  Film,
  Tv,
  HelpCircle,
  AlertCircle,
  Command,
  Clock,
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useMotionPresence } from '../../animation/hooks/useMotionPresence';
import { useReducedMotion } from '../../animation/hooks/useReducedMotion';
import { PremiumGlowBorder } from '../common/PremiumGlowBorder';
import { RoninAvatar, RoninAvatarState } from './RoninAvatar';
import { roninCore } from '../../services/ronin/RoninCore';
import { roninTools } from '../../services/ronin/RoninTools';
import { roninVoiceService, VoiceMicRecorder } from '../../services/ronin/voice/RoninVoiceService';
import type {
  RoninChatResponse,
  RoninMediaRef,
  RoninSuggestedAction,
} from '../../services/ronin/RoninTypes';
import { useRoninUI } from '../../context/RoninUIContext';
import { useUser } from '../../context/UserContext';
import { getPosterUrl } from '../../utils/helpers';

interface RoninUIMessage {
  id: string;
  sender: 'user' | 'ronin';
  text: string;
  timestamp: number;
  mediaResults?: RoninMediaRef[];
  suggestedActions?: RoninSuggestedAction[];
  error?: boolean;
}

const QUICK_ACTIONS = [
  { label: "What's trending?", prompt: "What's trending?" },
  { label: 'Action movies', prompt: 'Give me action movies' },
  { label: 'My library stats', prompt: 'My library stats' },
  { label: 'Christopher Nolan movies', prompt: 'Christopher Nolan movies' },
  { label: 'Pause', prompt: 'pause' },
  { label: 'Next Episode', prompt: 'next episode' },
];

export const RoninModal: React.FC = () => {
  const { isOpen, initialQuery, closeRonin, surfaceMode } = useRoninUI();
  const { preferences, updatePreferences, watchlist, watched } = useUser();
  const location = useLocation();
  const reducedMotion = useReducedMotion();

  const isModalActive = isOpen && surfaceMode === 'modal';
  const voiceEnabled = preferences.voiceEnabled !== false && roninVoiceService.isDesktopAvailable();
  const autoSpeak = preferences.voiceAutoSpeak !== false;
  const ttsEngine = preferences.voiceTtsEngine || 'piper';
  const voiceLanguage = preferences.voiceLanguage || 'en';

  const [inputQuery, setInputQuery] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [avatarState, setAvatarState] = useState<RoninAvatarState>('idle');
  const [messages, setMessages] = useState<RoninUIMessage[]>([]);
  const [activeMediaContext, setActiveMediaContext] = useState<RoninMediaRef[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const triggerElementRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const feedContainerRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<VoiceMicRecorder | null>(null);

  const { ref: motionRef, shouldRender } = useMotionPresence(isModalActive, 'scale');

  // Subscribe to speaking state for instant stop button
  useEffect(() => {
    return roninVoiceService.subscribeSpeaking(setIsSpeaking);
  }, []);

  // Track trigger element & handle initial focus / restoration
  useEffect(() => {
    if (isModalActive) {
      triggerElementRef.current = document.activeElement as HTMLElement | null;
      if (initialQuery) {
        setInputQuery(initialQuery);
      }
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      recorderRef.current?.cancel();
      setIsRecording(false);
      setIsTranscribing(false);
      setVoiceNotice(null);
      roninVoiceService.stopSpeaking().catch(() => {});
      setAvatarState('idle');
      // Restore focus to previous trigger
      if (triggerElementRef.current && typeof triggerElementRef.current.focus === 'function') {
        const el = triggerElementRef.current;
        triggerElementRef.current = null;
        setTimeout(() => {
          el.focus();
        }, 50);
      }
    }
  }, [isModalActive, initialQuery]);

  // Route change auto-close: observe location.key
  useEffect(() => {
    if (isOpen) {
      closeRonin();
    }
  }, [location.key]);

  // Global Escape handler for modal dismissal
  useEffect(() => {
    if (!isModalActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRonin();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalActive, closeRonin]);

  // Auto-scroll conversational feed locally without scrolling parent/viewport ancestors
  useEffect(() => {
    if (isModalActive && feedContainerRef.current) {
      const container = feedContainerRef.current;
      if (reducedMotion) {
        container.scrollTop = container.scrollHeight;
      } else {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      }
    }
  }, [messages, isProcessing, isModalActive, reducedMotion]);

  // Conversational command & dialogue submission: strictly routes through roninCore.chat()
  const handleSubmit = useCallback(async (queryToSubmit?: string) => {
    const raw = (queryToSubmit !== undefined ? queryToSubmit : inputQuery).trim();
    if (!raw || isProcessing) return;

    const userMessage: RoninUIMessage = {
      id: `msg_u_${Date.now()}`,
      sender: 'user',
      text: raw,
      timestamp: Date.now(),
    };

    // Format chat history for multi-turn conversational context
    const history = messages.map((m) => ({
      role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
      content: m.text,
    }));

    setMessages((prev) => [...prev, userMessage]);
    setIsProcessing(true);
    setAvatarState('thinking');
    setInputQuery('');

    try {
      const response = await roninCore.chat({
        message: raw,
        history,
        activeMediaContext,
      });

      const roninMessage: RoninUIMessage = {
        id: `msg_r_${Date.now()}`,
        sender: 'ronin',
        text: response.message,
        timestamp: Date.now(),
        mediaResults: response.mediaResults,
        suggestedActions: response.suggestedActions,
      };

      setMessages((prev) => [...prev, roninMessage]);
      if (response.mediaResults && response.mediaResults.length > 0) {
        setActiveMediaContext(response.mediaResults);
      }
      setAvatarState(response.avatarState || 'idle');

      // Speak concise markdown-free reply if voice auto-speak is enabled
      if (voiceEnabled && autoSpeak && ttsEngine !== 'off' && response.spokenText) {
        roninVoiceService.speak(response.spokenText, ttsEngine).catch(() => {});
      }
    } catch (err: any) {
      const errorMessage: RoninUIMessage = {
        id: `msg_err_${Date.now()}`,
        sender: 'ronin',
        text: err?.message || 'An error occurred while contacting Ronin Core.',
        timestamp: Date.now(),
        error: true,
      };
      setMessages((prev) => [...prev, errorMessage]);
      setAvatarState('error');
    } finally {
      setIsProcessing(false);
    }
  }, [inputQuery, isProcessing, messages, activeMediaContext, voiceEnabled, autoSpeak, ttsEngine]);

  const handleToggleMic = useCallback(async () => {
    setVoiceNotice(null);
    if (!isRecording) {
      try {
        await roninVoiceService.stopSpeaking();
        const rec = new VoiceMicRecorder();
        recorderRef.current = rec;
        await rec.start();
        setIsRecording(true);
        setAvatarState('curious');
      } catch (err: any) {
        setVoiceNotice(err?.message || 'Microphone permission denied or unavailable.');
      }
      return;
    }

    const rec = recorderRef.current;
    if (!rec) return;
    setIsRecording(false);
    setIsTranscribing(true);
    setAvatarState('thinking');
    try {
      const { wavBase64 } = await rec.stop();
      const extraTitles = [...watchlist.slice(0, 6), ...watched.slice(0, 4)].map((i) => i.title);
      const stt = await roninVoiceService.transcribeWavBase64(wavBase64, {
        extraTitles,
        language: voiceLanguage,
      });
      if (stt.is_blank || !stt.text.trim()) {
        setVoiceNotice('Heard silence. Tap the mic and speak clearly.');
        setAvatarState('idle');
        return;
      }
      setIsTranscribing(false);
      await handleSubmit(stt.text.trim());
    } catch (err: any) {
      setVoiceNotice(err?.message || 'Could not transcribe voice input.');
      setAvatarState('idle');
    } finally {
      setIsTranscribing(false);
    }
  }, [isRecording, watchlist, watched, voiceLanguage, handleSubmit]);

  const handleQuickPrompt = (promptText: string) => {
    handleSubmit(promptText);
  };

  const handleResetConversation = () => {
    recorderRef.current?.cancel();
    setIsRecording(false);
    setVoiceNotice(null);
    roninVoiceService.stopSpeaking().catch(() => {});
    setMessages([]);
    setActiveMediaContext([]);
    roninCore.clearActiveMediaContext();
    setAvatarState('idle');
    inputRef.current?.focus();
  };

  const handlePlayMedia = async (item: RoninMediaRef) => {
    setIsProcessing(true);
    try {
      await roninTools.execute({
        id: `tc_${Date.now()}_play`,
        name: 'play',
        args: { id: item.rawId, mediaType: item.mediaType },
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleOpenMedia = async (item: RoninMediaRef) => {
    setIsProcessing(true);
    try {
      await roninTools.execute({
        id: `tc_${Date.now()}_open`,
        name: 'open_media',
        args: { id: item.rawId, mediaType: item.mediaType },
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSuggestedAction = async (action: RoninSuggestedAction) => {
    if (action.type === 'navigate' && typeof action.payload?.path === 'string') {
      setIsProcessing(true);
      try {
        await roninTools.execute({
          id: `tc_${Date.now()}_nav`,
          name: 'navigate_app',
          args: { path: action.payload.path },
        });
      } finally {
        setIsProcessing(false);
      }
      return;
    }
    if (action.type === 'play' && action.payload?.id !== undefined && action.payload?.mediaType) {
      setIsProcessing(true);
      try {
        await roninTools.execute({
          id: `tc_${Date.now()}_play_action`,
          name: 'play',
          args: {
            id: action.payload.id,
            mediaType: action.payload.mediaType,
            season: action.payload.season,
            episode: action.payload.episode,
          },
        });
      } finally {
        setIsProcessing(false);
      }
      return;
    }
    handleSubmit(action.label);
  };

  if (!shouldRender) return null;

  return (
    <div
      id="ronin-modal-container"
      className="fixed inset-0 z-[100] flex items-start justify-center pt-12 sm:pt-16 px-4 pointer-events-auto"
    >
      {/* Backdrop */}
      <div
        id="ronin-modal-backdrop"
        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={closeRonin}
        aria-hidden="true"
      />

      {/* Dialog Surface */}
      <div
        ref={(el) => {
          (dialogRef as any).current = el;
          (motionRef as any).current = el;
        }}
        id="ronin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ronin-modal-title"
        aria-describedby="ronin-modal-desc"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl z-10 select-none outline-none flex flex-col h-[640px] max-h-[85vh]"
      >
        <PremiumGlowBorder
          borderRadius="rounded-2xl"
          intensity="subtle"
          className="shadow-2xl shadow-black/80 flex flex-col flex-1 min-h-0"
          innerClassName="bg-surface-200/95 backdrop-blur-2xl border border-white/10 flex flex-col flex-1 min-h-0"
        >
          <div className="p-4 sm:p-5 flex flex-col gap-3 text-slate-100 min-h-0 flex-1">
            {/* Header: Identity, Reset, and Close */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-3">
                <RoninAvatar size="sm" state={avatarState} interactive={false} />
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <h2 id="ronin-modal-title" className="text-sm font-bold text-white font-display flex items-center gap-1.5">
                      Ronin <span className="text-brand-400">AI</span>
                    </h2>
                  </div>
                  <p id="ronin-modal-desc" className="text-[11px] text-slate-400">
                    Samurai intelligence • Playback, discovery & cinema companion
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {isSpeaking && (
                  <button
                    type="button"
                    onClick={() => roninVoiceService.stopSpeaking()}
                    aria-label="Stop speaking"
                    title="Stop speaking"
                    className="px-2 py-1 rounded-lg bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/40 text-rose-200 text-[10px] font-bold flex items-center gap-1 transition-colors focus-ring"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>Stop</span>
                  </button>
                )}
                {voiceEnabled && ttsEngine !== 'off' && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoSpeak;
                      updatePreferences({ voiceAutoSpeak: next });
                      if (!next) roninVoiceService.stopSpeaking().catch(() => {});
                    }}
                    aria-label={autoSpeak ? 'Mute auto-speak replies' : 'Enable auto-speak replies'}
                    title={autoSpeak ? 'Auto-speak ON' : 'Auto-speak OFF'}
                    className={`p-1.5 rounded-lg transition-colors focus-ring ${
                      autoSpeak
                        ? 'text-brand-300 bg-brand-500/15 hover:bg-brand-500/25'
                        : 'text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                )}
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetConversation}
                    disabled={isProcessing}
                    aria-label="Reset conversation"
                    title="Reset conversation"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-ring disabled:opacity-40"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeRonin}
                  aria-label="Close Ronin AI (Escape)"
                  title="Close (Escape)"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-ring"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Conversational Feed Area */}
            <div
              ref={feedContainerRef}
              role="log"
              aria-live="polite"
              aria-atomic="false"
              aria-label="Conversation history"
              className="flex-1 min-h-0 overflow-y-auto space-y-3.5 pr-1 scrollbar-thin scrollbar-thumb-white/10"
            >
              {/* Empty / Fresh Conversation State */}
              {messages.length === 0 && !isProcessing && (
                <div className="py-6 px-4 text-center flex flex-col items-center justify-center gap-2 text-slate-400">
                  <div className="p-2.5 rounded-full bg-surface-100/80 border border-white/[0.08] text-brand-400">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="text-xs font-semibold text-slate-200">How may I assist your viewing?</h3>
                  <p className="text-[11px] max-w-sm text-slate-400">
                    Ask for recommendations, media information, navigate the app, or control playback.
                  </p>
                </div>
              )}

              {/* Message History Items */}
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {msg.sender === 'user' ? (
                    <div className="bg-brand-600/30 border border-brand-500/40 text-slate-100 rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs max-w-[85%] leading-relaxed shadow-sm">
                      {msg.text}
                    </div>
                  ) : (
                    <div
                      className={`w-full max-w-[95%] rounded-2xl rounded-tl-sm p-3.5 text-xs leading-relaxed space-y-3 border ${
                        msg.error
                          ? 'bg-rose-950/40 border-rose-500/30 text-rose-300'
                          : 'bg-surface-100/70 border-white/[0.08] text-slate-200 shadow-sm'
                      }`}
                    >
                      {msg.error ? (
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>{msg.text}</span>
                        </div>
                      ) : (
                        <div className="font-sans whitespace-pre-wrap">{msg.text}</div>
                      )}

                      {/* Media Cards Grid if returned in this turn */}
                      {msg.mediaResults && msg.mediaResults.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                            Matching Chronicles ({msg.mediaResults.length})
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                            {msg.mediaResults.slice(0, 6).map((item, idx) => (
                              <div
                                key={item.id}
                                className="group relative flex flex-col p-2 rounded-xl bg-surface-200/80 hover:bg-surface-200 border border-white/[0.06] hover:border-brand-500/30 transition-all text-left"
                              >
                                <div className="w-full aspect-[16/9] rounded-lg overflow-hidden bg-surface-300 mb-1.5 relative">
                                  <img
                                    src={getPosterUrl(item.backdropPath || item.posterPath, 'small')}
                                    alt={item.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    loading="lazy"
                                  />
                                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-black/70 text-slate-300">
                                    #{idx + 1}
                                  </span>
                                </div>
                                <span className="text-[11px] font-semibold text-white truncate" title={item.title}>
                                  {item.title}
                                </span>
                                <div className="flex items-center justify-between text-[9px] mt-0.5 text-slate-400">
                                  <span className="uppercase font-bold text-brand-400">
                                    {item.mediaType}
                                  </span>
                                  {item.runtimeMinutes ? (
                                    <span className="flex items-center gap-0.5 font-mono text-slate-400">
                                      <Clock className="w-2.5 h-2.5" />
                                      {item.runtimeMinutes}m
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-1.5 flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handlePlayMedia(item)}
                                    className="flex-1 py-1 px-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-[10px] font-bold text-white flex items-center justify-center gap-1 transition-colors focus-ring"
                                  >
                                    <Play className="w-2.5 h-2.5 fill-white" />
                                    <span>Play</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenMedia(item)}
                                    className="py-1 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-slate-300 hover:text-white transition-colors focus-ring"
                                  >
                                    Details
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Suggested Actions if returned in this turn */}
                      {msg.suggestedActions && msg.suggestedActions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {msg.suggestedActions.map((action, actionIdx) => (
                            <button
                              key={actionIdx}
                              type="button"
                              onClick={() => handleSuggestedAction(action)}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-medium border transition-all whitespace-nowrap focus-ring flex items-center gap-1 ${
                                action.type === 'play'
                                  ? 'bg-brand-600/80 hover:bg-brand-500 text-white border-brand-400/50'
                                  : action.label === 'Open Page'
                                    ? 'bg-indigo-600/40 hover:bg-indigo-500/60 text-indigo-100 border-indigo-400/40'
                                    : 'bg-brand-950/40 hover:bg-brand-900/60 text-brand-300 hover:text-brand-200 border-brand-500/30'
                              }`}
                            >
                              {action.type === 'play' && <Play className="w-2.5 h-2.5 fill-current" />}
                              <span>{action.label}</span>
                              {action.type !== 'play' && <span>&rarr;</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Processing indicator in feed */}
              {isProcessing && (
                <div className="flex items-center gap-2 py-2.5 px-3.5 rounded-2xl rounded-tl-sm bg-surface-100/60 border border-white/[0.06] text-xs text-brand-300 animate-pulse w-fit">
                  <Sparkles className="w-3.5 h-3.5 animate-spin text-brand-400" />
                  <span>Ronin is reflecting...</span>
                </div>
              )}
            </div>

            {/* Quick Actions (shown when messages are empty) */}
            {messages.length === 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 shrink-0">
                {QUICK_ACTIONS.map((action, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleQuickPrompt(action.prompt)}
                    disabled={isProcessing}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-surface-100/70 hover:bg-brand-600/20 text-slate-300 hover:text-white border border-white/[0.08] hover:border-brand-500/40 transition-all whitespace-nowrap focus-ring disabled:opacity-50"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}

            {/* Voice Status Notice */}
            {voiceNotice && (
              <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
                <span>{voiceNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoiceNotice(null)}
                  className="text-amber-300 hover:text-white"
                  aria-label="Dismiss voice notice"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
              className="relative flex items-center shrink-0 pt-1"
            >
              <input
                ref={inputRef}
                id="ronin-modal-input"
                type="text"
                value={inputQuery}
                onChange={(e) => setInputQuery(e.target.value)}
                placeholder={
                  isRecording
                    ? 'Listening... tap mic again to send'
                    : isTranscribing
                      ? 'Transcribing offline with Whisper...'
                      : "Ask Ronin or type a command... (e.g., 'What should I watch?', 'Which is shortest?')"
                }
                disabled={isProcessing || isTranscribing}
                className={`w-full pl-3.5 ${voiceEnabled ? 'pr-20' : 'pr-12'} py-2.5 rounded-xl bg-surface-100/90 border border-white/10 text-white text-sm placeholder-slate-400 focus:outline-none focus:border-brand-500/60 focus:ring-1 focus:ring-brand-500/40 transition-all disabled:opacity-60`}
              />
              <div className="absolute right-2 flex items-center gap-1">
                {voiceEnabled && (
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={isProcessing || isTranscribing}
                    aria-label={isRecording ? 'Stop recording and send' : 'Start voice command'}
                    title={isRecording ? 'Stop & send' : 'Speak to Ronin (Offline Whisper)'}
                    className={`p-1.5 rounded-lg transition-all focus-ring disabled:opacity-40 ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                        : isTranscribing
                          ? 'bg-brand-500/20 text-brand-300'
                          : 'bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white'
                    }`}
                  >
                    {isTranscribing ? (
                      <Sparkles className="w-3.5 h-3.5 animate-spin" />
                    ) : isRecording ? (
                      <MicOff className="w-3.5 h-3.5" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!inputQuery.trim() || isProcessing || isTranscribing}
                  aria-label="Send message"
                  className="p-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 disabled:opacity-40 disabled:hover:bg-brand-600 text-white transition-all shadow-sm focus-ring"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>

            {/* Footer / Keyboard Hints */}
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-400 shrink-0">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 font-mono">
                  <kbd className="px-1 py-0.5 rounded bg-white/10 text-slate-300 font-sans">Enter</kbd> Send
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 font-mono">
                  <kbd className="px-1 py-0.5 rounded bg-white/10 text-slate-300 font-sans">Esc</kbd> Close
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Command className="w-3 h-3 text-slate-400" />
                <span>Ctrl+K</span>
              </div>
            </div>
          </div>
        </PremiumGlowBorder>
      </div>
    </div>
  );
};
