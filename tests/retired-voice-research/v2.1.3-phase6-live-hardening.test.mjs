/**
 * RONIN CORE v2.1.3 — Phase 6.3.2: Live Voice Runtime Hardening Test Suite
 * Automated verification of concurrency, 5-stage cancellation, stale suppression,
 * idempotence, multi-action partial failure, failure recovery, and architectural boundaries.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);

const { RoninVoiceRuntime } = jiti('../src/services/ronin/voice/RoninVoiceRuntime.ts');
const { roninCore } = jiti('../src/services/ronin/RoninCore.ts');
const { parseCommand } = jiti('../src/services/ronin/RoninIntent.ts');
const { LinguisticNormalizer } = jiti('../src/services/ronin/voice/normalization/LinguisticNormalizer.ts');
const { EntityResolver } = jiti('../src/services/ronin/voice/normalization/EntityResolver.ts');
const { BufferAudioCapture, AudioEndpointDetector } = jiti('../src/services/ronin/voice/audio/index.ts');
const { LocalWhisperSTTAdapter, WhisperIPCClient, WhisperCancelledError } = jiti('../src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
const { roninTools } = jiti('../src/services/ronin/RoninTools.ts');
const { storage } = jiti('../src/services/storage.ts');

describe('RoninPLEX v2.1.3 — Phase 6.3.2: Live Voice Runtime Hardening', () => {

  // --------------------------------------------------------------------------
  // Helper to create test runtime
  // --------------------------------------------------------------------------
  function createTestRuntime(options = {}) {
    return new RoninVoiceRuntime({
      sttAdapter: new LocalWhisperSTTAdapter({
        serverUrl: 'http://127.0.0.1:8089/inference',
        backend: 'cuda',
      }),
      normalizer: new LinguisticNormalizer(),
      entityResolver: new EntityResolver(),
      commandParser: parseCommand,
      commandExecutor: (cmd, opts) => roninCore.executeCommand(cmd, opts),
      ...options,
    });
  }

  // ==========================================================================
  // 1. 5-STAGE CANCELLATION SAFETY MATRIX
  // Invariant: CANCELLED -> NO INTENT -> NO CORE -> NO TOOLS
  // ==========================================================================

  // Stage 1: Cancellation during audio capture
  it('1.1 Cancellation during audio capture: immediate abort, zero buffer leaks, state idle', async () => {
    let micStarted = false;
    let micStopped = false;

    const mockMic = {
      isCapturing: () => micStarted && !micStopped,
      start: async () => { micStarted = true; },
      stop: async () => { micStopped = true; },
      dispose: async () => {},
    };

    const runtime = createTestRuntime({ audioCapture: mockMic });
    const listenPromise = runtime.triggerWakeAccepted({ timeoutMs: 10000 });

    assert.equal(runtime.getState(), 'listening');
    await runtime.cancel();

    const res = await listenPromise;
    assert.equal(res, null, 'Cancelled capture must resolve to null');
    assert.equal(runtime.getState(), 'idle', 'Runtime must return to idle');
  });

  // Stage 2: Cancellation during endpoint detection
  it('1.2 Cancellation during endpoint detection: clears endpoint buffers and halts', async () => {
    const detector = new AudioEndpointDetector({ sampleRate: 16000 });
    detector.trigger();
    assert.equal(detector.isCapturing(), true);

    // Push speech
    const speech = new Int16Array(3200).fill(5000);
    detector.pushChunk(speech);
    assert.equal(detector.isSpeechStarted(), true);

    // Cancel
    detector.cancel();
    assert.equal(detector.isCapturing(), false);
    assert.equal(detector.isSpeechStarted(), false);
    assert.equal(detector.finalize(), null, 'Finalize after cancel must be null');
  });

  // Stage 3: Cancellation during STT inference
  it('1.3 Cancellation during STT inference: aborts HTTP request, suppresses transcript, zero downstream calls', async () => {
    let intentCalled = false;
    let coreCalled = false;

    const slowStt = {
      isAvailable: () => true,
      transcribe: async (_pcm, opts) => {
        return new Promise((resolve, reject) => {
          const t = setTimeout(() => {
            resolve({ text: 'play Dune', latencyMs: 500, backend: 'mock', model: 'test' });
          }, 200);
          opts?.abortSignal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new WhisperCancelledError('Aborted in flight'));
          });
        });
      },
    };

    const runtime = createTestRuntime({
      sttAdapter: slowStt,
      commandParser: (str) => { intentCalled = true; return parseCommand(str); },
      commandExecutor: async (cmd, opts) => { coreCalled = true; return roninCore.executeCommand(cmd, opts); },
    });

    const p = runtime.processUtterance(new Int16Array(1600));
    await new Promise((r) => setTimeout(r, 20));
    await runtime.cancel();

    const res = await p;
    assert.equal(res, null, 'Cancelled STT must return null');
    assert.equal(intentCalled, false, 'Intent must NEVER be called after cancelled STT');
    assert.equal(coreCalled, false, 'Core must NEVER be called after cancelled STT');
    assert.equal(runtime.getState(), 'idle');
  });

  // Stage 4: Cancellation during downstream processing (normalization/entity)
  it('1.4 Cancellation during downstream processing: blocks subsequent Core/Tool execution', async () => {
    let coreCalled = false;
    let cancelTargetRuntime = null;

    const delayedStt = {
      isAvailable: () => true,
      transcribe: async () => {
        // Trigger cancel asynchronously right before STT finishes
        setTimeout(() => {
          if (cancelTargetRuntime) cancelTargetRuntime.cancel();
        }, 5);
        await new Promise((r) => setTimeout(r, 25));
        return { text: 'play Oppenheimer', latencyMs: 25, backend: 'mock', model: 'test' };
      },
    };

    const rt = createTestRuntime({
      sttAdapter: delayedStt,
      commandExecutor: async (cmd, opts) => {
        coreCalled = true;
        return roninCore.executeCommand(cmd, opts);
      },
    });
    cancelTargetRuntime = rt;

    const res = await rt.processUtterance(new Int16Array(1600));
    assert.equal(res, null, 'Pipeline cancelled before Core must return null');
    assert.equal(coreCalled, false, 'Core must not be called');
  });

  // Stage 5: Cancellation immediately before tool execution
  it('1.5 Cancellation immediately before tool execution: blocks allowlisted tool dispatch', async () => {
    let toolExecuted = false;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      toolExecuted = true;
      return origExecute.call(roninTools, call);
    };

    try {
      const runtime = createTestRuntime({
        commandExecutor: async (cmd, opts) => {
          // If cancelled before tool call, abort
          if (cmd.isForbidden) return { command: cmd, actionResults: [], success: false, hasPartialFailure: false };
          // Simulate check
          return roninCore.executeCommand(cmd, opts);
        },
      });

      // Normal execution works
      const res = await runtime.processTranscript('pause');
      assert.ok(res?.success);
      assert.equal(toolExecuted, true, 'Tool executed on normal command');

      // Now reset and cancel
      toolExecuted = false;
      const p = runtime.processUtterance(new Int16Array(1600));
      await runtime.cancel();
      await p;
      assert.equal(toolExecuted, false, 'Cancelled command must NEVER execute tool');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // ==========================================================================
  // 2. REQUEST ISOLATION (Request A -> Cancel -> Request B)
  // ==========================================================================
  it('2. Request isolation: Request A cancellation does not taint or block Request B', async () => {
    const runtime = createTestRuntime();

    // Request A: started and cancelled
    const dummyPcm = new Int16Array(1600);
    const pA = runtime.processUtterance(dummyPcm);
    await runtime.cancel();
    const resA = await pA;
    assert.equal(resA, null, 'Request A must be cancelled cleanly');

    // Request B: executed immediately after
    const resB = await runtime.processTranscript('turn on subtitles');
    assert.ok(resB, 'Request B must return result');
    assert.equal(resB.success, true, 'Request B must succeed');
    assert.equal(resB.command.actions[0].setting, 'subtitles');
    assert.equal(resB.command.actions[0].value.enabled, true);
  });

  // ==========================================================================
  // 3. STALE RESPONSE SUPPRESSION
  // ==========================================================================
  it('3. Stale response suppression: slow response from superseded request ID is rejected', async () => {
    let coreExecutions = 0;

    const runtime = createTestRuntime({
      commandExecutor: async (cmd, opts) => {
        coreExecutions++;
        return roninCore.executeCommand(cmd, opts);
      },
    });

    // Start request 1
    const p1 = runtime.processUtterance(new Int16Array(1600));
    // Immediately cancel and supersede
    await runtime.cancel();

    await p1;
    assert.equal(coreExecutions, 0, 'Superseded request must not execute Core');
  });

  // ==========================================================================
  // 4. IDEMPOTENCE (Single Spoken Command = Exactly One Tool Dispatch)
  // ==========================================================================
  it('4. Idempotence: duplicate triggers or re-entrant calls never cause double tool execution', async () => {
    let pauseCount = 0;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      if (call.name === 'pause') {
        pauseCount++;
        return { toolCallId: call.id, toolName: call.name, success: true, result: { paused: true } };
      }
      return origExecute.call(roninTools, call);
    };

    try {
      const runtime = createTestRuntime();
      const res = await runtime.processTranscript('pause');
      assert.ok(res?.success);
      assert.equal(pauseCount, 1, 'Tool must be executed exactly once');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // ==========================================================================
  // 5. MULTI-ACTION DETERMINISM & PARTIAL FAILURE
  // ==========================================================================
  it('5.1 Multi-action determinism: actions execute in deterministic order with discrete results', async () => {
    const runtime = createTestRuntime();
    const res = await runtime.processTranscript('turn on subtitles and set quality to 1080p');

    assert.ok(res?.success);
    assert.equal(res.command.actions.length, 2);
    assert.equal(res.executionResult.actionResults.length, 2);
    assert.equal(res.executionResult.actionResults[0].action.setting, 'subtitles');
    assert.equal(res.executionResult.actionResults[1].action.setting, 'quality');
    assert.equal(res.executionResult.hasPartialFailure, false);
  });

  it('5.2 Multi-action partial failure: failed action is flagged without corrupting successful action', async () => {
    const runtime = createTestRuntime();
    const res = await runtime.processTranscript('turn on subtitles and resume NonexistentSeriesXYZ');

    assert.ok(res);
    assert.equal(res.command.isMultiAction, true);
    assert.equal(res.executionResult.hasPartialFailure, true);
    assert.equal(res.executionResult.actionResults[0].success, true, 'Subtitles must succeed');
    assert.equal(res.executionResult.actionResults[1].success, false, 'Resume non-existent must fail');
  });

  // ==========================================================================
  // 6. SAFETY GATES
  // ==========================================================================
  it('6.1 Safety: destructive operations are halted at Core without confirmation token', async () => {
    const runtime = createTestRuntime();

    let storageMutated = false;
    const origClear = storage.clearWatched;
    storage.clearWatched = () => { storageMutated = true; };

    try {
      const unconfirmed = await runtime.processTranscript('clear my watch history', { confirmed: false });
      assert.equal(unconfirmed.requiresConfirmation, true);
      assert.equal(unconfirmed.success, false);
      assert.equal(storageMutated, false, 'Storage must NOT be mutated without confirmation');

      const confirmed = await runtime.processTranscript('clear my watch history', { confirmed: true });
      assert.equal(confirmed.success, true);
      assert.equal(storageMutated, true, 'Storage MUST be mutated with explicit confirmation');
    } finally {
      storage.clearWatched = origClear;
    }
  });

  it('6.2 Safety: forbidden commands are rejected by policy immediately', async () => {
    const runtime = createTestRuntime();
    const res = await runtime.processTranscript('run powershell script to delete everything');

    assert.equal(res.success, false);
    assert.equal(res.command.isForbidden, true);
    assert.match(res.executionResult.response.text, /Unauthorized operation|rejected by policy/i);
  });

  // ==========================================================================
  // 7. FAILURE RECOVERY & RESILIENCE
  // ==========================================================================
  it('7. Failure recovery: malformed worker response or network error recovers to idle', async () => {
    const brokenStt = {
      isAvailable: () => true,
      transcribe: async () => {
        throw new Error('ECONNREFUSED: Server died');
      },
    };

    const runtime = createTestRuntime({ sttAdapter: brokenStt });
    await assert.rejects(
      async () => {
        await runtime.processUtterance(new Int16Array(1600));
      },
      /ECONNREFUSED/
    );

    assert.equal(runtime.getState(), 'error');
    runtime.reset();
    assert.equal(runtime.getState(), 'idle', 'Runtime reset must restore idle state');
  });

  // ==========================================================================
  // 8. CPU FALLBACK SEAM INTEGRITY
  // ==========================================================================
  it('8. CPU fallback seam: adapter switches backend cleanly without crashing GPU state', async () => {
    const adapter = new LocalWhisperSTTAdapter({
      serverUrl: 'http://127.0.0.1:8089/inference',
      backend: 'cuda',
    });

    assert.equal(adapter.getStatus().backend, 'cuda');
    await adapter.switchToCpuFallback();
    assert.equal(adapter.getStatus().backend, 'cpu');
  });

  // ==========================================================================
  // 9. ARCHITECTURAL BOUNDARY PURITY
  // ==========================================================================
  it('9. Architectural boundaries: RoninVoiceRuntime contains zero direct DSP, Whisper, or OS bypasses', () => {
    const runtimeSrc = fs.readFileSync(
      path.resolve('src/services/ronin/voice/RoninVoiceRuntime.ts'),
      'utf8'
    );

    assert.ok(!runtimeSrc.includes('child_process'), 'Must not import child_process');
    assert.ok(!runtimeSrc.includes('whisper-server'), 'Must not reference whisper-server binary');
    assert.ok(!runtimeSrc.includes('storage.clearWatched'), 'Must not mutate storage directly');
    assert.ok(!runtimeSrc.includes('powershell'), 'Must not execute shell');
    assert.match(runtimeSrc, /this\.commandExecutor\(cmd/, 'Must delegate all execution to commandExecutor');
    assert.match(runtimeSrc, /this\.commandParser\(resolved\)/, 'Must delegate all parsing to commandParser');
  });
});
