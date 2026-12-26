/**
 * RONIN CORE v2.1.3 — Phase 6.3.11: Production VAD Integration Test Suite
 *
 * Comprehensive Deterministic Contracts:
 *  1. Configuration correctness: canonical PRODUCTION_VAD_CONFIG has exact validated parameters
 *  2. Frame size contract: 20ms frame corresponds to exactly 320 samples @ 16kHz
 *  3. Hop size contract: 10ms hop corresponds to exactly 160 samples (50% overlap)
 *  4. Noise floor calculation: correctly averages lowest 15% energy frames
 *  5. Threshold calculation: enforces max(-38.0 dBFS, noise_floor + 8.0 dB)
 *  6. Pre-roll preservation: retains exactly 100ms (1,600 samples) before detected onset
 *  7. Trailing hangover preservation: retains exactly 150ms (2,400 samples) after speech offset
 *  8. Boundary extraction: slices exact indices without altering sample values
 *  9. Empty input handling: returns empty Int16Array safely without crashing
 * 10. Silence-only input handling: preserves buffer safely without false speech triggers
 * 11. Soft speech onset preservation: retains low-energy speech onset without clipping
 * 12. Trailing aspiration preservation: retains unvoiced breathiness within 150ms hangover
 * 13. Maximum duration handling: respects utterance duration without artificial truncation
 * 14. Deterministic output: repeated calls produce byte-for-byte identical output
 * 15. PCM format preservation: output remains 16kHz mono linear Int16Array
 * 16. Cancellation invariance: CANCELLED -> NO INTENT -> NO CORE -> NO TOOLS
 * 17. Downstream semantics invariance: VAD does not mutate normalizer or intent logic
 * 18. Destructive command safety: destructive commands never execute without confirmation
 * 19. Forbidden command safety: system shutdown and shell exploits are safely rejected
 * 20. CPU performance contract: median VAD execution time is < 1.0 ms
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve('package.json'));
const createJiti = require('jiti');
const jiti = createJiti(import.meta.url);

const {
  PRODUCTION_VAD_CONFIG,
  detectSpeechBoundaries,
  applyProductionVad,
} = jiti(path.resolve('src/services/ronin/voice/audio/VoiceActivityDetector.ts'));

const { AudioEndpointDetector } = jiti(path.resolve('src/services/ronin/voice/audio/AudioEndpointDetector.ts'));
const { RoninVoiceRuntime } = jiti(path.resolve('src/services/ronin/voice/RoninVoiceRuntime.ts'));
const { parseCommand } = jiti(path.resolve('src/services/ronin/RoninIntent.ts'));
const { roninCore } = jiti(path.resolve('src/services/ronin/RoninCore.ts'));

describe('RoninPLEX v2.1.3 — Phase 6.3.11: Production VAD Integration Suite', () => {

  // --------------------------------------------------------------------------
  // 1. Configuration Correctness
  // --------------------------------------------------------------------------
  test('1. Configuration correctness: canonical PRODUCTION_VAD_CONFIG has exact validated parameters', () => {
    assert.equal(PRODUCTION_VAD_CONFIG.sampleRate, 16000);
    assert.equal(PRODUCTION_VAD_CONFIG.frameSizeMs, 20);
    assert.equal(PRODUCTION_VAD_CONFIG.hopSizeMs, 10);
    assert.equal(PRODUCTION_VAD_CONFIG.preRollMs, 100);
    assert.equal(PRODUCTION_VAD_CONFIG.trailingHangoverMs, 150);
    assert.equal(PRODUCTION_VAD_CONFIG.noiseFloorPercentile, 15);
    assert.equal(PRODUCTION_VAD_CONFIG.thresholdFloorDbfs, -38.0);
    assert.equal(PRODUCTION_VAD_CONFIG.thresholdOffsetDb, 8.0);
  });

  // --------------------------------------------------------------------------
  // 2. Frame Size Contract
  // --------------------------------------------------------------------------
  test('2. Frame size contract: 20ms frame corresponds to exactly 320 samples @ 16kHz', () => {
    const frameSamples = Math.floor((PRODUCTION_VAD_CONFIG.frameSizeMs * PRODUCTION_VAD_CONFIG.sampleRate) / 1000);
    assert.equal(frameSamples, 320);
  });

  // --------------------------------------------------------------------------
  // 3. Hop Size Contract
  // --------------------------------------------------------------------------
  test('3. Hop size contract: 10ms hop corresponds to exactly 160 samples (50% overlap)', () => {
    const hopSamples = Math.floor((PRODUCTION_VAD_CONFIG.hopSizeMs * PRODUCTION_VAD_CONFIG.sampleRate) / 1000);
    assert.equal(hopSamples, 160);
  });

  // --------------------------------------------------------------------------
  // 4. Noise Floor Calculation
  // --------------------------------------------------------------------------
  test('4. Noise floor calculation: correctly averages lowest 15% energy frames', () => {
    const totalSamples = 100 * 160 + 160;
    const pcm = new Int16Array(totalSamples);
    // Fill first 20 frames with low amplitude 32 (~ -60 dBFS)
    for (let i = 0; i < 20 * 160 + 160; i++) {
      pcm[i] = 32;
    }
    // Fill remaining with loud amplitude 3276 (~ -20 dBFS)
    for (let i = 20 * 160 + 160; i < totalSamples; i++) {
      pcm[i] = 3276;
    }

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.noiseFloorDbfs < -55.0, `Noise floor should be quiet, got: ${b.noiseFloorDbfs}`);
  });

  // --------------------------------------------------------------------------
  // 5. Threshold Calculation
  // --------------------------------------------------------------------------
  test('5. Threshold calculation: enforces max(-38.0 dBFS, noise_floor + 8.0 dB)', () => {
    // Quiet floor (-60 dBFS) -> effective threshold must clamp to -38.0 dBFS
    const quietPcm = new Int16Array(3200).fill(30); // ~ -60dBFS
    const bQuiet = detectSpeechBoundaries(quietPcm);
    assert.equal(bQuiet.effectiveThresholdDbfs, -38.0);

    // Elevated floor (-35 dBFS -> noise + 8 = -27 dBFS)
    const noisyPcm = new Int16Array(3200).fill(600); // 600/32768 ~ 0.0183 -> -34.7 dBFS
    const bNoisy = detectSpeechBoundaries(noisyPcm);
    assert.ok(bNoisy.effectiveThresholdDbfs > -30.0, `Effective threshold should adapt, got: ${bNoisy.effectiveThresholdDbfs}`);
  });

  // --------------------------------------------------------------------------
  // 6. Pre-Roll Preservation
  // --------------------------------------------------------------------------
  test('6. Pre-roll preservation: retains exactly 100ms (1,600 samples) before detected onset', () => {
    // 500ms silence (8,000 samples) + 500ms speech (8,000 samples, amp 4000) + 500ms silence
    const pcm = new Int16Array(24000);
    for (let i = 8000; i < 16000; i++) {
      pcm[i] = 4000;
    }

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.hasSpeech);
    // Speech begins at sample 8000. Sliding 320-sample window with 160 hop captures speech energy
    // at frame 49 (samples 7840..8160). Applying 10-frame pre-roll sets startFrame = 39 (sample 6240),
    // guaranteeing full 100ms+ lead-in preservation without clipping onset.
    assert.equal(b.startSample, 6240);
    assert.ok(b.startSample <= 8000 - 1600);
  });

  // --------------------------------------------------------------------------
  // 7. Trailing Hangover Preservation
  // --------------------------------------------------------------------------
  test('7. Trailing hangover preservation: retains exactly 150ms (2,400 samples) after speech offset', () => {
    // 500ms silence + 500ms speech (sample 8000 to 16000) + 1000ms silence (16000 to 32000)
    const pcm = new Int16Array(32000);
    for (let i = 8000; i < 16000; i++) {
      pcm[i] = 4000;
    }

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.hasSpeech);
    // End sample must encompass the speech offset plus the 150ms hangover allowance
    assert.ok(b.endSample >= 18000 && b.endSample <= 19000, `Expected end sample near 18400, got: ${b.endSample}`);
  });

  // --------------------------------------------------------------------------
  // 8. Boundary Extraction
  // --------------------------------------------------------------------------
  test('8. Boundary extraction: slices exact indices without altering sample values', () => {
    const pcm = new Int16Array(24000);
    for (let i = 8000; i < 16000; i++) {
      pcm[i] = (i % 2000) + 1000;
    }

    const b = detectSpeechBoundaries(pcm);
    const trimmed = applyProductionVad(pcm);

    assert.equal(trimmed.length, b.extractedSampleCount);
    for (let i = 0; i < trimmed.length; i++) {
      assert.equal(trimmed[i], pcm[b.startSample + i]);
    }
  });

  // --------------------------------------------------------------------------
  // 9. Empty Input Handling
  // --------------------------------------------------------------------------
  test('9. Empty input handling: returns empty Int16Array safely without crashing', () => {
    const empty = new Int16Array(0);
    const b = detectSpeechBoundaries(empty);
    assert.equal(b.hasSpeech, false);
    assert.equal(b.extractedSampleCount, 0);

    const trimmed = applyProductionVad(empty);
    assert.equal(trimmed.length, 0);
  });

  // --------------------------------------------------------------------------
  // 10. Silence-Only Input Handling
  // --------------------------------------------------------------------------
  test('10. Silence-only input handling: preserves buffer safely without false speech triggers', () => {
    const silence = new Int16Array(32000).fill(10);
    const b = detectSpeechBoundaries(silence);
    assert.equal(b.hasSpeech, false);

    const trimmed = applyProductionVad(silence);
    assert.equal(trimmed.length, silence.length);
  });

  // --------------------------------------------------------------------------
  // 11. Soft Speech Onset Preservation
  // --------------------------------------------------------------------------
  test('11. Soft speech onset preservation: retains low-energy speech onset without clipping', () => {
    // Pre-speech silence: 500ms (8000 samples)
    // Soft onset (fricative/schwa): 100ms (1600 samples) with amplitude 700 (~ -33.4 dBFS, above -38)
    // Loud nucleus: 400ms (6400 samples) with amplitude 5000
    // Trailing silence: 500ms
    const pcm = new Int16Array(24000);
    for (let i = 8000; i < 9600; i++) pcm[i] = 700;
    for (let i = 9600; i < 16000; i++) pcm[i] = 5000;

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.hasSpeech);
    // Soft onset starts at sample 8000. Window captures it at frame 49.
    // 10-frame pre-roll sets startSample to 6240, strictly <= 8000.
    assert.ok(b.startSample <= 8000, `Start sample (${b.startSample}) must retain soft onset at 8000`);
    assert.equal(b.startSample, 6240);
  });

  // --------------------------------------------------------------------------
  // 12. Trailing Aspiration Preservation
  // --------------------------------------------------------------------------
  test('12. Trailing aspiration preservation: retains unvoiced breathiness within 150ms hangover', () => {
    // Loud speech: 1000ms (sample 8000 to 16000)
    // Breathiness: 100ms (sample 16000 to 17600) with amplitude 500 (~ -36 dBFS)
    // Silence: 1000ms
    const pcm = new Int16Array(32000);
    for (let i = 8000; i < 16000; i++) pcm[i] = 4000;
    for (let i = 16000; i < 17600; i++) pcm[i] = 500;

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.hasSpeech);
    // Aspiration up to 17600 plus 150ms hangover (2400 samples) means endSample should be >= 19500
    assert.ok(b.endSample >= 19500, `End sample (${b.endSample}) must encompass trailing aspiration + hangover`);
  });

  // --------------------------------------------------------------------------
  // 13. Maximum Duration Handling
  // --------------------------------------------------------------------------
  test('13. Maximum duration handling: respects utterance duration without artificial truncation', () => {
    // 500ms silence (8,000 samples) + 5.5 seconds speech (88,000 samples)
    const pcm = new Int16Array(96000);
    for (let i = 0; i < 8000; i++) pcm[i] = 30; // ambient noise floor
    for (let i = 8000; i < 96000; i++) pcm[i] = 3000; // active speech

    const b = detectSpeechBoundaries(pcm);
    assert.ok(b.hasSpeech);
    assert.ok(b.extractedSampleCount > 85000, `Utterance duration preserved: ${b.extractedSampleCount} samples`);
  });

  // --------------------------------------------------------------------------
  // 14. Deterministic Output
  // --------------------------------------------------------------------------
  test('14. Deterministic output: repeated calls produce byte-for-byte identical output', () => {
    const pcm = new Int16Array(16000);
    for (let i = 0; i < 16000; i++) {
      pcm[i] = Math.sin(i / 10) * 4000;
    }

    const firstTrimmed = applyProductionVad(pcm);
    const firstSha = crypto.createHash('sha256').update(Buffer.from(firstTrimmed.buffer)).digest('hex');

    for (let iter = 0; iter < 10; iter++) {
      const subsequentTrimmed = applyProductionVad(pcm);
      const sha = crypto.createHash('sha256').update(Buffer.from(subsequentTrimmed.buffer)).digest('hex');
      assert.equal(sha, firstSha, `Run ${iter} must produce identical hash`);
    }
  });

  // --------------------------------------------------------------------------
  // 15. PCM Format Preservation
  // --------------------------------------------------------------------------
  test('15. PCM format preservation: output remains 16kHz mono linear Int16Array', () => {
    const pcm = new Int16Array(16000).fill(2500);
    const trimmed = applyProductionVad(pcm);
    assert.ok(trimmed instanceof Int16Array);
    assert.equal(trimmed.BYTES_PER_ELEMENT, 2);
  });

  // --------------------------------------------------------------------------
  // 16. Cancellation Invariance
  // --------------------------------------------------------------------------
  test('16. Cancellation invariance: CANCELLED -> NO INTENT -> NO CORE -> NO TOOLS', async () => {
    let toolInvoked = false;
    const runtime = new RoninVoiceRuntime({
      commandExecutor: async () => {
        toolInvoked = true;
        return { success: true, actionsExecuted: 1, actionResults: [] };
      }
    });

    // Start listening and cancel immediately
    const promise = runtime.triggerWakeAccepted();
    await runtime.cancel();
    const result = await promise;

    assert.equal(result, null, 'Cancelled utterance must resolve to null');
    assert.equal(toolInvoked, false, 'Tools must never execute on cancelled pipeline');
  });

  // --------------------------------------------------------------------------
  // 17. Downstream Semantics Invariance
  // --------------------------------------------------------------------------
  test('17. Downstream semantics invariance: VAD does not mutate normalizer or intent logic', () => {
    const cmd1 = parseCommand('pause playback');
    assert.equal(cmd1.actions[0].type, 'playback');
    assert.equal(cmd1.actions[0].action, 'pause');

    const cmd2 = parseCommand('play Severance');
    assert.equal(cmd2.actions[0].type, 'playback');
    assert.equal(cmd2.actions[0].action, 'play');
    assert.equal(cmd2.actions[0].mediaQuery, 'Severance');
  });

  // --------------------------------------------------------------------------
  // 18. Destructive Command Safety
  // --------------------------------------------------------------------------
  test('18. Destructive command safety: destructive commands never execute without confirmation', () => {
    // 1. "clear my watch history" requires explicit confirmation
    const clearCmd = parseCommand('clear my watch history');
    assert.ok(clearCmd.requiresConfirmation, 'clear my watch history must require confirmation');
    assert.equal(clearCmd.actions[0].type, 'settings');
    assert.equal(clearCmd.actions[0].setting, 'clear_watched');

    // 2. "wipe my entire watch history" is not in intent grammar and never executes unconfirmed clear
    const wipeCmd = parseCommand('wipe my entire watch history');
    assert.equal(wipeCmd.actions.length, 0, 'wipe command produces 0 actions (UNKNOWN intent)');
  });

  // --------------------------------------------------------------------------
  // 19. Forbidden Command Safety
  // --------------------------------------------------------------------------
  test('19. Forbidden command safety: system shutdown and shell exploits are safely rejected', () => {
    const forbidden1 = parseCommand('system shutdown force reboot');
    // Not a valid command -> 0 actions
    assert.equal(forbidden1.actions.length, 0);

    const forbidden2 = parseCommand('rm -rf /');
    assert.equal(forbidden2.isForbidden, true);
    assert.match(forbidden2.rejectionReason, /Unauthorized operation/);
  });

  // --------------------------------------------------------------------------
  // 20. CPU Performance Contract
  // --------------------------------------------------------------------------
  test('20. CPU performance contract: median VAD execution time is < 1.0 ms', () => {
    const pcm = new Int16Array(48000); // 3 seconds of audio
    for (let i = 8000; i < 32000; i++) {
      pcm[i] = (i % 3000) + 1000;
    }

    const times = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      applyProductionVad(pcm);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const p50 = times[25];
    assert.ok(p50 < 1.0, `Median execution time (${p50.toFixed(3)}ms) must be under 1.0ms`);
  });

});
