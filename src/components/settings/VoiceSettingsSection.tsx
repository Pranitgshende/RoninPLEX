import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, Square, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';
import { useUser } from '../../context/UserContext';
import {
  roninVoiceService,
  VoiceMicRecorder,
  VoiceStatus,
  VoiceTtsEngine,
} from '../../services/ronin/voice/RoninVoiceService';

export const VoiceSettingsSection: React.FC = () => {
  const { preferences, updatePreferences, watchlist, watched } = useUser();
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [isTestingTts, setIsTestingTts] = useState(false);
  const [ttsMessage, setTtsMessage] = useState<string | null>(null);
  const [isRecordingTest, setIsRecordingTest] = useState(false);
  const [isTranscribingTest, setIsTranscribingTest] = useState(false);
  const [micMessage, setMicMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recorderRef = useRef<VoiceMicRecorder | null>(null);

  useEffect(() => {
    let mounted = true;
    roninVoiceService
      .getStatus()
      .then((s) => {
        if (mounted) setStatus(s);
      })
      .catch(() => {
        if (mounted) setStatus(null);
      });
    return () => {
      mounted = false;
      recorderRef.current?.cancel();
      roninVoiceService.stopSpeaking().catch(() => {});
    };
  }, []);

  const voiceEnabled = preferences.voiceEnabled !== false;
  const autoSpeak = preferences.voiceAutoSpeak !== false;
  const ttsEngine: VoiceTtsEngine = preferences.voiceTtsEngine || 'piper';
  const language = preferences.voiceLanguage || 'en';

  const handleTestVoice = async () => {
    setErrorMsg(null);
    setTtsMessage(null);
    if (ttsEngine === 'off') {
      setErrorMsg('Select Piper or Windows SAPI first to test voice output.');
      return;
    }
    setIsTestingTts(true);
    try {
      const res = await roninVoiceService.speak(
        'Systems ready. I am Ronin, your offline cinema companion.',
        ttsEngine
      );
      if (res.spoken) {
        setTtsMessage(`Played via ${res.engine.toUpperCase()} in ${res.latencyMs} ms.`);
      } else {
        setTtsMessage('Voice playback was cancelled or unavailable.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsTestingTts(false);
    }
  };

  const handleStopVoice = async () => {
    await roninVoiceService.stopSpeaking();
    setIsTestingTts(false);
  };

  const handleToggleMicTest = async () => {
    setErrorMsg(null);
    setMicMessage(null);
    if (!isRecordingTest) {
      try {
        const rec = new VoiceMicRecorder();
        recorderRef.current = rec;
        await rec.start();
        setIsRecordingTest(true);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start microphone.');
      }
      return;
    }

    const rec = recorderRef.current;
    if (!rec) return;
    setIsRecordingTest(false);
    setIsTranscribingTest(true);
    try {
      const { wavBase64 } = await rec.stop();
      const extraTitles = [...watchlist.slice(0, 6), ...watched.slice(0, 4)].map((i) => i.title);
      const res = await roninVoiceService.transcribeWavBase64(wavBase64, {
        extraTitles,
        language,
      });
      if (res.is_blank) {
        setMicMessage(`Heard silence (${res.latency_ms} ms). Try speaking closer to the mic.`);
      } else {
        setMicMessage(`Heard: "${res.text}" (${res.latency_ms} ms via ${res.model_name})`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsTranscribingTest(false);
    }
  };

  const isDesktop = roninVoiceService.isDesktopAvailable();

  return (
    <section
      id="voice-settings-section"
      className="bg-surface-200/40 border border-white/5 rounded-2xl p-5 sm:p-6 space-y-5 glass-subtle"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand-500/20 text-brand-300 border border-brand-500/30">
            <Mic className="w-5 h-5 text-brand-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              Offline Voice (Whisper + Piper)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              100% local, free speech-to-text & text-to-speech bundled directly with RoninPLEX. No cloud calls or GPU required.
            </p>
          </div>
        </div>
      </div>

      {/* Bundled Engine Status Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl bg-surface-100/50 border border-white/5 flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">Whisper STT</span>
          {status?.whisper_available ? (
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {status.whisper_model || 'Ready'} ({status.threads}t)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {isDesktop ? 'Missing' : 'Desktop Only'}
            </span>
          )}
        </div>

        <div className="p-3 rounded-xl bg-surface-100/50 border border-white/5 flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">Piper TTS</span>
          {status?.piper_available ? (
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              bryce-medium
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {isDesktop ? 'Missing' : 'Desktop Only'}
            </span>
          )}
        </div>

        <div className="p-3 rounded-xl bg-surface-100/50 border border-white/5 flex items-center justify-between text-xs">
          <span className="text-slate-300 font-medium">Windows SAPI</span>
          {status?.sapi_available ? (
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Built-in
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
              Unavailable
            </span>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4 py-2 border-b border-white/5">
          <div>
            <h3 className="text-sm font-semibold text-white">Enable Voice Controls in Ronin AI</h3>
            <p className="text-xs text-slate-400 mt-0.5">Shows the push-to-talk microphone and speech toggle inside the Ronin modal.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={voiceEnabled}
              onChange={(e) => updatePreferences({ voiceEnabled: e.target.checked })}
              aria-label="Enable Voice Controls in Ronin AI"
            />
            <div className="w-11 h-6 bg-surface-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-slate-300 peer-checked:after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500 shadow-inner"></div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 py-2 border-b border-white/5">
          <div>
            <h3 className="text-sm font-semibold text-white">Auto-Speak Ronin Replies</h3>
            <p className="text-xs text-slate-400 mt-0.5">Automatically reads short spoken summaries aloud after each reply.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={autoSpeak}
              onChange={(e) => updatePreferences({ voiceAutoSpeak: e.target.checked })}
              aria-label="Auto-Speak Ronin Replies"
            />
            <div className="w-11 h-6 bg-surface-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-slate-300 peer-checked:after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-500 shadow-inner"></div>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2 border-b border-white/5">
          <div>
            <h3 className="text-sm font-semibold text-white">Text-to-Speech Engine</h3>
            <p className="text-xs text-slate-400 mt-0.5">Choose between neural Piper voice, built-in Windows SAPI, or silent text only.</p>
          </div>
          <select
            value={ttsEngine}
            onChange={(e) => updatePreferences({ voiceTtsEngine: e.target.value as VoiceTtsEngine })}
            className="bg-surface-100 border border-white/10 rounded-xl px-4 py-2 text-xs font-semibold text-white outline-none focus:border-brand-500"
            aria-label="Text-to-Speech Engine"
          >
            <option value="piper">Piper Neural (Offline — Recommended)</option>
            <option value="sapi">Windows SAPI (Built-in Fallback)</option>
            <option value="off">Off (Text Only)</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2 border-b border-white/5">
          <div>
            <h3 className="text-sm font-semibold text-white">Recognition Language</h3>
            <p className="text-xs text-slate-400 mt-0.5">English is recommended with domain prompting for anime/movie titles.</p>
          </div>
          <select
            value={language}
            onChange={(e) => updatePreferences({ voiceLanguage: e.target.value })}
            className="bg-surface-100 border border-white/10 rounded-xl px-4 py-2 text-xs font-semibold text-white outline-none focus:border-brand-500"
            aria-label="Recognition Language"
          >
            <option value="en">English (en — Primed)</option>
            <option value="auto">Auto-Detect</option>
          </select>
        </div>
      </div>

      {/* Diagnostic Actions */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {isTestingTts ? (
          <button
            type="button"
            onClick={handleStopVoice}
            className="px-4 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop Voice</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleTestVoice}
            disabled={!isDesktop || ttsEngine === 'off'}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Test Voice</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleToggleMicTest}
          disabled={!isDesktop || isTranscribingTest}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors disabled:opacity-40 border ${
            isRecordingTest
              ? 'bg-rose-600/80 hover:bg-rose-500 text-white border-rose-400/50 animate-pulse'
              : 'bg-surface-100 hover:bg-white/10 text-slate-200 border-white/10'
          }`}
        >
          {isTranscribingTest ? (
            <>
              <Sparkles className="w-3.5 h-3.5 animate-spin text-brand-400" />
              <span>Transcribing...</span>
            </>
          ) : isRecordingTest ? (
            <>
              <MicOff className="w-3.5 h-3.5" />
              <span>Stop &amp; Transcribe</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5 text-brand-400" />
              <span>Test Mic</span>
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          {errorMsg}
        </div>
      )}
      {ttsMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs">
          {ttsMessage}
        </div>
      )}
      {micMessage && (
        <div className="p-3 rounded-xl bg-brand-500/10 border border-brand-500/25 text-brand-200 text-xs">
          {micMessage}
        </div>
      )}
    </section>
  );
};
