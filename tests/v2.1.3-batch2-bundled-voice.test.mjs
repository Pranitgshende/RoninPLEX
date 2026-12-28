/**
 * RoninPLEX v2.1.3 — Batch 2: Bundled Offline Voice (Whisper.cpp + Piper + SAPI) Test Suite
 *
 * Verifies:
 * 1. Staging script, gitignore rule, and Tauri bundle.resources NSIS packaging config
 * 2. Rust voice.rs IPC registration, safety limits, zero shell injection for SAPI, cleanup on exit
 * 3. RoninVoiceService pure-TS PCM16 WAV encoder, base64 roundtrip, dynamic prompt sanitization
 * 4. RoninModal mic button, auto-speak toggle, Stop barge-in button (preserving isolation boundaries)
 * 5. VoiceSettingsSection UI controls and Settings.tsx mounting
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const require = createRequire(path.join(ROOT, 'package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.join(ROOT, 'index.js'));

const {
  encodePcm16Wav,
  uint8ToBase64,
  buildDynamicVoicePrompt,
} = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'voice', 'RoninVoiceService.ts'));

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('RoninPLEX v2.1.3 — Batch 2: Bundled Offline Voice', () => {
  test('1. Tauri bundling config, staging script, and .gitignore are wired', () => {
    const tauriConf = JSON.parse(read('src-tauri/tauri.conf.json'));
    assert.deepStrictEqual(tauriConf.bundle.targets, ['nsis'], 'Should target NSIS installer cleanly');
    assert.strictEqual(
      tauriConf.bundle.resources['resources/voice/'],
      'voice/',
      'Should bundle staged voice folder under resource dir voice/'
    );

    const gitignore = read('.gitignore');
    assert.ok(gitignore.includes('src-tauri/resources/voice/'), 'Staged voice assets must stay gitignored');

    const scriptSrc = read('scripts/stage-voice-assets.ps1');
    assert.ok(scriptSrc.includes('whisper-bin-x64.zip'));
    assert.ok(scriptSrc.includes('ggml-base.bin'));
    assert.ok(scriptSrc.includes('piper_windows_amd64.zip'));
    assert.ok(scriptSrc.includes('en_US-bryce-medium.onnx'));
  });

  test('2. Rust voice.rs implements Whisper --prompt, Piper TTS, safe SAPI stdin, and exit cleanup', () => {
    const rustSrc = read('src-tauri/src/voice.rs');
    assert.ok(rustSrc.includes('pub fn get_voice_status'));
    assert.ok(rustSrc.includes('pub async fn transcribe_audio'));
    assert.ok(rustSrc.includes('pub async fn synthesize_speech'));
    assert.ok(rustSrc.includes('pub fn stop_voice_tts'));
    assert.ok(rustSrc.includes('--prompt'), 'Must pass Whisper --prompt for anime/movie title accuracy');
    assert.ok(rustSrc.includes('"-tpi"'), 'Must disable Whisper temperature fallback loop');
    assert.ok(rustSrc.includes('CREATE_NO_WINDOW'), 'Must hide console windows on Windows');
    assert.ok(rustSrc.includes('[Console]::In.ReadToEnd()'), 'SAPI must receive text via stdin (zero injection)');
    assert.ok(rustSrc.includes('MAX_WAV_BYTES'), 'Must enforce max WAV size guard');

    const libSrc = read('src-tauri/src/lib.rs');
    assert.ok(libSrc.includes('pub mod voice;'));
    assert.ok(libSrc.includes('voice::VoiceState::new()'));
    assert.ok(libSrc.includes('voice::kill_active_tts_on_exit'));
    assert.ok(libSrc.includes('voice::get_voice_status'));
    assert.ok(libSrc.includes('voice::transcribe_audio'));
    assert.ok(libSrc.includes('voice::synthesize_speech'));
    assert.ok(libSrc.includes('voice::stop_voice_tts'));
  });

  test('3. encodePcm16Wav emits valid 16 kHz mono 16-bit RIFF/WAVE bytes', () => {
    // 0.1s sine wave at 48 kHz -> should downsample to 1600 samples at 16 kHz
    const sampleRate = 48000;
    const samples = new Float32Array(4800);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }
    const wav = encodePcm16Wav(samples, sampleRate);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    const ascii = (start, len) => String.fromCharCode(...wav.subarray(start, start + len));
    assert.strictEqual(ascii(0, 4), 'RIFF');
    assert.strictEqual(ascii(8, 4), 'WAVE');
    assert.strictEqual(ascii(12, 4), 'fmt ');
    assert.strictEqual(view.getUint16(20, true), 1, 'Linear PCM format');
    assert.strictEqual(view.getUint16(22, true), 1, 'Mono channel');
    assert.strictEqual(view.getUint32(24, true), 16000, '16 kHz target sample rate');
    assert.strictEqual(view.getUint16(34, true), 16, '16-bit sample depth');
    assert.strictEqual(ascii(36, 4), 'data');
    assert.strictEqual(view.getUint32(40, true), 1600 * 2, 'Data byte count for 1600 mono 16-bit samples');
    assert.strictEqual(wav.byteLength, 44 + 1600 * 2);

    const b64 = uint8ToBase64(wav);
    assert.ok(b64.startsWith('UklGR'), 'Base64 WAV must begin with RIFF signature');
  });

  test('4. buildDynamicVoicePrompt strips colons, deduplicates, and caps at 10 titles', () => {
    const prompt = buildDynamicVoicePrompt([
      'Arcane: Season 2',
      'arcane season 2',
      'Jujutsu Kaisen',
      '   ',
      'Dune: Part Two',
      'One Piece',
      'Breaking Bad',
      'Steins;Gate',
      'Frieren',
      'Attack on Titan',
      'Chainsaw Man',
      'Oppenheimer',
      'Interstellar',
      'Inception',
    ]);
    assert.ok(!prompt.includes(':'), 'Must strip colons to avoid Whisper subtitle hallucinations');
    const items = prompt.split(', ');
    assert.strictEqual(items.length, 10, 'Must cap dynamic prompt additions at 10 titles');
    assert.ok(items.includes('Arcane Season 2'));
    assert.ok(items.includes('Jujutsu Kaisen'));
  });

  test('5. RoninModal & VoiceSettingsSection UI wiring preserves isolation invariants', () => {
    const modalSrc = read('src/components/ronin/RoninModal.tsx');
    assert.ok(modalSrc.includes('roninVoiceService'), 'RoninModal must delegate voice through roninVoiceService');
    assert.ok(modalSrc.includes('handleToggleMic'), 'RoninModal must wire push-to-talk mic button');
    assert.ok(modalSrc.includes('Stop speaking'), 'RoninModal must render Stop speaking barge-in button');
    assert.ok(modalSrc.includes('Auto-speak ON'), 'RoninModal must expose auto-speak toggle');
    assert.ok(!modalSrc.includes('@tauri-apps'), 'RoninModal must not import @tauri-apps directly');

    const settingsSrc = read('src/pages/Settings.tsx');
    assert.ok(settingsSrc.includes('<VoiceSettingsSection />'), 'Settings must mount VoiceSettingsSection');

    const voiceSettingsSrc = read('src/components/settings/VoiceSettingsSection.tsx');
    assert.ok(voiceSettingsSrc.includes('Whisper STT'));
    assert.ok(voiceSettingsSrc.includes('Piper TTS'));
    assert.ok(voiceSettingsSrc.includes('Windows SAPI'));
    assert.ok(voiceSettingsSrc.includes('Test Voice'));
    assert.ok(voiceSettingsSrc.includes('Test Mic'));

    const userTypesSrc = read('src/types/user.ts');
    assert.ok(userTypesSrc.includes('voiceEnabled'));
    assert.ok(userTypesSrc.includes('voiceTtsEngine'));
    assert.ok(userTypesSrc.includes('voiceAutoSpeak'));
  });
});
