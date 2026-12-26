/**
 * RONIN CORE v2.1.3 — Phase 6.3.1B: Audio Capture & Endpoint Detection Test Suite
 * Deterministic verification of 16kHz PCM audio capture, 500ms pre-roll,
 * energy-based VAD, 600ms trailing silence hangover, and real cancellation.
 *
 * 15 Specific Test Targets:
 *  1. 16kHz mono PCM format acceptance
 *  2. Silence does not trigger false utterance
 *  3. Speech onset detection
 *  4. 500ms pre-roll preservation
 *  5. Trailing silence around 600ms terminates utterance
 *  6. Continuous speech reaches 8.0s maximum duration ceiling
 *  7. Short utterance handling
 *  8. Empty input safety
 *  9. Real cancellation at capture/detector layer
 * 10. Repeated start/stop cycles
 * 11. Cleanup and idempotence
 * 12. Zero utterance emitted after cancellation
 * 13. Zero dependency on Whisper / STT
 * 14. Zero dependency on RoninCore
 * 15. Clean interface compatibility
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { RONIN_AUDIO_FORMAT } from '../src/services/ronin/voice/audio/AudioCaptureTypes.ts';
import {
  AudioPreRollBuffer,
  CircularPreRollEndpointDetector,
} from '../src/services/ronin/voice/audio/AudioEndpointDetector.ts';
import { BufferAudioCapture } from '../src/services/ronin/voice/audio/BufferAudioCapture.ts';

describe('RoninPLEX v2.1.3 — Phase 6.3.1B: Audio Capture & Endpoint Detection', () => {

  // ============================================================================
  // TEST 1: 16kHz mono PCM format acceptance
  // ============================================================================
  test('1. 16kHz mono PCM format: enforces 16000Hz, 1 channel, 16-bit linear PCM', () => {
    assert.equal(RONIN_AUDIO_FORMAT.sampleRate, 16000);
    assert.equal(RONIN_AUDIO_FORMAT.channels, 1);
    assert.equal(RONIN_AUDIO_FORMAT.bitDepth, 16);

    const capture = new BufferAudioCapture();
    assert.equal(capture.isCapturing(), false);
  });

  // ============================================================================
  // TEST 2: Silence does not create an utterance
  // ============================================================================
  test('2. Silence rejection: continuous ambient noise below threshold never triggers an utterance', () => {
    const detector = new CircularPreRollEndpointDetector({
      sampleRate: 16000,
      energyThresholdRms: 0.015,
    });

    detector.trigger();
    assert.equal(detector.isCapturing(), true);

    // Feed 2 seconds (32,000 samples) of low ambient noise (amplitude 50 -> RMS ~ 0.0015 < 0.015)
    const ambientNoise = new Int16Array(1600).fill(50); // 100ms chunks
    for (let i = 0; i < 20; i++) {
      const res = detector.pushChunk(ambientNoise);
      assert.equal(res.endpointReached, false);
      assert.equal(res.speechDetected, false);
      assert.equal(res.audioBuffer, null);
    }

    assert.equal(detector.isSpeechStarted(), false);
    detector.reset();
  });

  // ============================================================================
  // TEST 3: Speech onset detection
  // ============================================================================
  test('3. Speech onset detection: RMS above 0.015 immediately activates speech state', () => {
    const detector = new CircularPreRollEndpointDetector({
      sampleRate: 16000,
      energyThresholdRms: 0.015,
    });

    detector.trigger();

    // 100ms speech chunk with amplitude 4000 (RMS = 4000/32768 ~ 0.122 > 0.015)
    const speechChunk = new Int16Array(1600).fill(4000);
    const res = detector.pushChunk(speechChunk);

    assert.equal(res.speechDetected, true);
    assert.equal(detector.isSpeechStarted(), true);
    assert.equal(res.endpointReached, false);

    detector.reset();
  });

  // ============================================================================
  // TEST 4: 500ms pre-roll preservation
  // ============================================================================
  test('4. 500ms pre-roll preservation: retains 8000 samples of audio before speech onset', () => {
    const detector = new CircularPreRollEndpointDetector({
      sampleRate: 16000,
      preRollMs: 500, // 8000 samples
      hangoverMs: 600, // 9600 samples
      energyThresholdRms: 0.015,
    });

    // Populate pre-roll with 8000 marker samples before trigger
    const marker = new Int16Array(8000);
    for (let i = 0; i < 8000; i++) marker[i] = 1000 + (i % 500);
    detector.pushChunk(marker);

    // Trigger active capture
    const initialSamples = detector.trigger();
    assert.equal(initialSamples, 8000, 'Pre-roll buffer must pre-populate 8000 samples');

    // Feed 300ms speech (4800 samples)
    detector.pushChunk(new Int16Array(4800).fill(6000));

    // Feed 600ms trailing silence (9600 samples) to trigger hangover
    const res = detector.pushChunk(new Int16Array(9600).fill(0));
    assert.equal(res.endpointReached, true);
    assert.ok(res.audioBuffer);

    // Total samples = 8000 (pre-roll) + 4800 (speech) + 9600 (hangover) = 22400
    assert.equal(res.audioBuffer.length, 22400);

    // Verify first 8000 samples match the marker pre-roll
    assert.equal(res.audioBuffer[0], marker[0]);
    assert.equal(res.audioBuffer[7999], marker[7999]);
  });

  // ============================================================================
  // TEST 5: Trailing silence around 600ms ends utterance
  // ============================================================================
  test('5. Trailing silence hangover: 600ms silence completes utterance with reason hangover', () => {
    const detector = new CircularPreRollEndpointDetector({
      sampleRate: 16000,
      hangoverMs: 600, // 9600 samples
      energyThresholdRms: 0.015,
    });

    detector.trigger();

    // 200ms speech
    detector.pushChunk(new Int16Array(3200).fill(5000));

    // 500ms silence (< 600ms) -> should NOT trigger
    let res = detector.pushChunk(new Int16Array(8000).fill(0));
    assert.equal(res.endpointReached, false);

    // Another 150ms silence (total 650ms > 600ms) -> MUST trigger
    res = detector.pushChunk(new Int16Array(2400).fill(0));
    assert.equal(res.endpointReached, true);
    assert.equal(res.reason, 'hangover');
    assert.ok(res.audioBuffer);
  });

  // ============================================================================
  // TEST 6: Continuous speech reaches 8s maximum duration ceiling
  // ============================================================================
  test('6. Safety ceiling: continuous loud speech forces cutoff at 8.0s (128,000 samples)', () => {
    const detector = new CircularPreRollEndpointDetector({
      sampleRate: 16000,
      maxDurationSec: 8.0, // 128,000 samples
      energyThresholdRms: 0.015,
    });

    detector.trigger();

    // Push 500ms loud speech chunks continuously (8000 samples each)
    let triggered = false;
    let finalResult = null;

    // 17 chunks of 500ms = 8.5 seconds (136,000 samples)
    for (let i = 0; i < 17; i++) {
      const res = detector.pushChunk(new Int16Array(8000).fill(4000));
      if (res.endpointReached) {
        triggered = true;
        finalResult = res;
        break;
      }
    }

    assert.equal(triggered, true, 'Continuous speech must hit safety ceiling');
    assert.equal(finalResult.reason, 'max_duration');
    assert.equal(finalResult.audioBuffer.length, 128000);
  });

  // ============================================================================
  // TEST 7: Short utterance handling
  // ============================================================================
  test('7. Short utterance: brief command (e.g. "pause") cleanly captures and endpoints', () => {
    const detector = new CircularPreRollEndpointDetector();
    detector.trigger();

    // 150ms short pulse (2400 samples)
    detector.pushChunk(new Int16Array(2400).fill(5000));

    // 650ms trailing silence (10400 samples)
    const res = detector.pushChunk(new Int16Array(10400).fill(0));
    assert.equal(res.endpointReached, true);
    assert.equal(res.speechDetected, true);
    assert.ok(res.audioBuffer.length >= 12800);
  });

  // ============================================================================
  // TEST 8: Empty input safety
  // ============================================================================
  test('8. Empty input safety: 0-length buffer does not crash or corrupt internal state', () => {
    const detector = new CircularPreRollEndpointDetector();
    detector.trigger();

    const empty = new Int16Array(0);
    const res = detector.pushChunk(empty);
    assert.equal(res.endpointReached, false);
    assert.equal(res.audioBuffer, null);

    detector.reset();
  });

  // ============================================================================
  // TEST 9: Real cancellation at capture/detector layer
  // ============================================================================
  test('9. Real cancellation: cancel() immediately halts capture and clears in-flight buffers', () => {
    const detector = new CircularPreRollEndpointDetector();
    detector.trigger();

    // Feed some speech
    detector.pushChunk(new Int16Array(4000).fill(5000));
    assert.equal(detector.isCapturing(), true);
    assert.equal(detector.isSpeechStarted(), true);

    // Cancel
    detector.cancel();
    assert.equal(detector.isCapturing(), false);
    assert.equal(detector.isSpeechStarted(), false);
    assert.equal(detector.finalize(), null);
  });

  // ============================================================================
  // TEST 10: Repeated start/stop cycles
  // ============================================================================
  test('10. Repeated start/stop cycles: multiple sequential capture runs execute without leaks', () => {
    const detector = new CircularPreRollEndpointDetector();

    for (let cycle = 0; cycle < 5; cycle++) {
      detector.trigger();
      assert.equal(detector.isCapturing(), true);

      // Speech
      detector.pushChunk(new Int16Array(3200).fill(4500));
      // Trailing silence
      const res = detector.pushChunk(new Int16Array(9600).fill(0));
      assert.equal(res.endpointReached, true);
      assert.ok(res.audioBuffer);
      assert.equal(detector.isCapturing(), false);
    }
  });

  // ============================================================================
  // TEST 11: Cleanup and idempotence
  // ============================================================================
  test('11. Cleanup and idempotence: multiple stop/reset/dispose calls are safe and non-throwing', async () => {
    const capture = new BufferAudioCapture();
    await capture.start(() => {});
    assert.equal(capture.isCapturing(), true);

    await capture.stop();
    assert.equal(capture.isCapturing(), false);
    await capture.stop(); // duplicate stop
    await capture.cancel(); // duplicate cancel
    await capture.dispose(); // duplicate dispose
    assert.equal(capture.isCapturing(), false);

    const detector = new CircularPreRollEndpointDetector();
    detector.reset();
    detector.reset();
    detector.cancel();
  });

  // ============================================================================
  // TEST 12: Zero utterance emitted after cancellation
  // ============================================================================
  test('12. Post-cancellation isolation: chunks pushed after cancel() never emit an utterance', () => {
    const detector = new CircularPreRollEndpointDetector();
    detector.trigger();
    detector.pushChunk(new Int16Array(3200).fill(5000));

    detector.cancel();

    // Push loud speech while cancelled
    const res1 = detector.pushChunk(new Int16Array(3200).fill(5000));
    assert.equal(res1.endpointReached, false);
    assert.equal(res1.audioBuffer, null);

    // Push silence while cancelled
    const res2 = detector.pushChunk(new Int16Array(9600).fill(0));
    assert.equal(res2.endpointReached, false);
    assert.equal(res2.audioBuffer, null);
  });

  // ============================================================================
  // TEST 13: Zero dependency on Whisper / STT
  // ============================================================================
  test('13. Boundary Law: Audio layer has ZERO dependency on Whisper or STT', () => {
    const audioDir = path.resolve('src/services/ronin/voice/audio');
    const files = fs.readdirSync(audioDir);

    for (const f of files) {
      const content = fs.readFileSync(path.join(audioDir, f), 'utf8');
      assert.ok(!content.includes('whisper'), `${f} must not mention whisper`);
      assert.ok(!content.includes('WhisperServer'), `${f} must not import WhisperServer`);
    }
  });

  // ============================================================================
  // TEST 14: Zero dependency on RoninCore
  // ============================================================================
  test('14. Boundary Law: Audio layer has ZERO dependency on RoninCore or Command execution', () => {
    const audioDir = path.resolve('src/services/ronin/voice/audio');
    const files = fs.readdirSync(audioDir);

    for (const f of files) {
      const content = fs.readFileSync(path.join(audioDir, f), 'utf8');
      assert.ok(!content.includes('RoninCore'), `${f} must not reference RoninCore`);
      assert.ok(!content.includes('executeCommand'), `${f} must not execute commands`);
    }
  });

  // ============================================================================
  // TEST 15: BufferAudioCapture chunk dispatch
  // ============================================================================
  test('15. BufferAudioCapture streaming: delivers chunks to callback and respects cancellation', async () => {
    const capture = new BufferAudioCapture();
    const delivered = [];

    await capture.start((chunk) => {
      delivered.push(chunk);
    });

    capture.pushChunk(new Int16Array([1, 2, 3]));
    capture.pushChunk(new Int16Array([4, 5, 6]));
    assert.equal(delivered.length, 2);

    await capture.cancel();
    capture.pushChunk(new Int16Array([7, 8, 9]));
    assert.equal(delivered.length, 2, 'No chunks delivered after cancellation');
  });
});
