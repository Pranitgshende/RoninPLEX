/**
 * RONIN VOICE SERVICE (Batch 2 — Bundled Offline Whisper.cpp + Piper + Windows SAPI)
 *
 * Bridges the renderer with Rust Tauri IPC commands (`src-tauri/src/voice.rs`) and
 * provides pure-WebAudio 16 kHz mono 16-bit PCM WAV recording with zero Python/FFmpeg deps.
 */

export interface VoiceStatus {
  whisper_available: boolean;
  piper_available: boolean;
  sapi_available: boolean;
  bundled: boolean;
  whisper_model?: string | null;
  piper_voice?: string | null;
  resource_root?: string | null;
  threads: number;
}

export interface TranscribeResponse {
  ok: boolean;
  text: string;
  is_blank: boolean;
  latency_ms: number;
  model_name: string;
  prompt_chars: number;
}

export interface SynthesizeResponse {
  ok: boolean;
  cancelled: boolean;
  audio_base64: string;
  mime_type: string;
  engine: string;
  latency_ms: number;
}

export type VoiceTtsEngine = 'piper' | 'sapi' | 'off';

const TARGET_SAMPLE_RATE = 16000;

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__)
  );
}

async function invokeVoice<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error('Offline voice requires the RoninPLEX desktop app.');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/**
 * Downsamples arbitrary Float32 PCM audio (e.g., 44.1 / 48 kHz) to 16 kHz mono
 * and encodes a standard 44-byte RIFF/WAVE 16-bit signed PCM buffer.
 */
export function encodePcm16Wav(samples: Float32Array, inputSampleRate: number): Uint8Array {
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const buffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, outLength * 2, true);

  let offset = 44;
  for (let i = 0; i < outLength; i++) {
    const startIdx = Math.floor(i * ratio);
    const endIdx = Math.min(samples.length, Math.max(startIdx + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    let count = 0;
    for (let j = startIdx; j < endIdx; j++) {
      sum += samples[j];
      count++;
    }
    const sample = Math.max(-1, Math.min(1, count > 0 ? sum / count : 0));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function base64ToBlob(base64: string, mimeType: string = 'audio/wav'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function buildDynamicVoicePrompt(titles: string[] = []): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of titles) {
    const clean = String(raw || '')
      .replace(/[:\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!clean || clean.length < 2 || clean.length > 48) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
    if (unique.length >= 10) break;
  }
  return unique.join(', ');
}

export class VoiceMicRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleRate = 48000;
  private active = false;

  public isRecording(): boolean {
    return this.active;
  }

  public async start(): Promise<void> {
    if (this.active) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not available in this environment.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);

    this.chunks = [];
    this.sampleRate = ctx.sampleRate || 48000;

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (!this.active) return;
      const input = event.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(input));
    };

    source.connect(processor);
    processor.connect(ctx.destination);

    this.stream = stream;
    this.audioCtx = ctx;
    this.source = source;
    this.processor = processor;
    this.active = true;
  }

  public async stop(): Promise<{ wavBase64: string; durationMs: number }> {
    if (!this.active) {
      throw new Error('Microphone is not currently recording.');
    }
    this.active = false;

    const totalLen = this.chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const durationMs = Math.round((totalLen / this.sampleRate) * 1000);
    this.cleanup();

    if (durationMs < 200) {
      throw new Error('Recording was too short. Hold or speak for at least half a second.');
    }

    const wavBytes = encodePcm16Wav(merged, this.sampleRate);
    return {
      wavBase64: uint8ToBase64(wavBytes),
      durationMs,
    };
  }

  public cancel(): void {
    this.active = false;
    this.cleanup();
  }

  private cleanup(): void {
    try {
      this.processor?.disconnect();
    } catch {}
    try {
      this.source?.disconnect();
    } catch {}
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {}
    try {
      if (this.audioCtx && this.audioCtx.state !== 'closed') {
        this.audioCtx.close().catch(() => {});
      }
    } catch {}
    this.processor = null;
    this.source = null;
    this.stream = null;
    this.audioCtx = null;
    this.chunks = [];
  }
}

class RoninVoiceService {
  private activeAudio: HTMLAudioElement | null = null;
  private activeUrl: string | null = null;
  private speakGen = 0;
  private speakingListeners = new Set<(speaking: boolean) => void>();

  public isDesktopAvailable(): boolean {
    return isTauriRuntime();
  }

  public subscribeSpeaking(listener: (speaking: boolean) => void): () => void {
    this.speakingListeners.add(listener);
    return () => {
      this.speakingListeners.delete(listener);
    };
  }

  private notifySpeaking(speaking: boolean): void {
    this.speakingListeners.forEach((cb) => {
      try {
        cb(speaking);
      } catch {}
    });
  }

  public async getStatus(): Promise<VoiceStatus> {
    if (!isTauriRuntime()) {
      return {
        whisper_available: false,
        piper_available: false,
        sapi_available: false,
        bundled: false,
        whisper_model: null,
        piper_voice: null,
        resource_root: null,
        threads: 0,
      };
    }
    return invokeVoice<VoiceStatus>('get_voice_status');
  }

  public async transcribeWavBase64(
    wavBase64: string,
    options?: { extraTitles?: string[]; language?: string }
  ): Promise<TranscribeResponse> {
    const prompt = buildDynamicVoicePrompt(options?.extraTitles);
    return invokeVoice<TranscribeResponse>('transcribe_audio', {
      req: {
        wav_base64: wavBase64,
        prompt: prompt || undefined,
        language: options?.language || 'en',
      },
    });
  }

  public async speak(
    text: string,
    engine: VoiceTtsEngine = 'piper'
  ): Promise<{ spoken: boolean; engine: string; latencyMs: number }> {
    const clean = (text || '').trim();
    if (!clean || engine === 'off') {
      return { spoken: false, engine: 'off', latencyMs: 0 };
    }
    if (!isTauriRuntime()) {
      return { spoken: false, engine: 'unavailable', latencyMs: 0 };
    }

    await this.stopSpeaking();
    const myGen = ++this.speakGen;
    this.notifySpeaking(true);

    try {
      const res = await invokeVoice<SynthesizeResponse>('synthesize_speech', {
        req: { text: clean, engine },
      });

      if (res.cancelled || myGen !== this.speakGen || !res.audio_base64) {
        if (myGen === this.speakGen) this.notifySpeaking(false);
        return { spoken: false, engine: res.engine, latencyMs: res.latency_ms };
      }

      const blob = base64ToBlob(res.audio_base64, res.mime_type || 'audio/wav');
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);

      this.activeUrl = url;
      this.activeAudio = audio;

      await new Promise<void>((resolve) => {
        const finalize = () => {
          if (this.activeAudio === audio) {
            this.cleanupAudio();
            if (myGen === this.speakGen) this.notifySpeaking(false);
          }
          resolve();
        };
        audio.onended = finalize;
        audio.onerror = finalize;
        audio.play().catch(finalize);
      });

      return { spoken: true, engine: res.engine, latencyMs: res.latency_ms };
    } catch (err) {
      if (myGen === this.speakGen) {
        this.cleanupAudio();
        this.notifySpeaking(false);
      }
      throw err;
    }
  }

  public async stopSpeaking(): Promise<void> {
    this.speakGen++;
    this.cleanupAudio();
    this.notifySpeaking(false);
    if (isTauriRuntime()) {
      try {
        await invokeVoice<boolean>('stop_voice_tts');
      } catch {}
    }
  }

  private cleanupAudio(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {}
      this.activeAudio = null;
    }
    if (this.activeUrl) {
      try {
        URL.revokeObjectURL(this.activeUrl);
      } catch {}
      this.activeUrl = null;
    }
  }
}

export const roninVoiceService = new RoninVoiceService();
