/**
 * RONIN CORE v2.1.3 — Phase 6.3.1D: End-to-End Voice Command Orchestration
 * Comprehensive Test Suite covering all 20 architectural & execution criteria.
 *
 * 1. Safe movie command ("play Blade Runner 2049")
 * 2. Safe TV command ("play season 5 episode 14 of Breaking Bad")
 * 3. Safe anime command ("play Kimetsu no Yaiba" / "play Demon Slayer")
 * 4. Resume command ("resume playback")
 * 5. Pause command ("pause")
 * 6. Subtitle command ("turn on subtitles")
 * 7. Audio-language command ("switch audio to dub")
 * 8. Quality command ("set quality to 1080p")
 * 9. Watchlist command ("open watchlist")
 * 10. Destructive confirmation gate ("clear my watch history")
 * 11. Cancelled request cannot execute (NO INTENT -> NO CORE -> NO TOOLS)
 * 12. Stale STT response cannot execute
 * 13. Request A cancellation -> Request B succeeds
 * 14. Unresolved entity safely handled without guessing
 * 15. Malformed intent safely rejected
 * 16. Core policy rejection preserved
 * 17. Multi-action ordered execution
 * 18. Partial multi-action failure
 * 19. No duplicate execution
 * 20. Architectural boundary laws
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import createJiti from 'jiti';

const jiti = createJiti(import.meta.url);

// Dynamically import all Phase 6.3.1D production modules using jiti
const { RoninVoiceRuntime } = jiti('../src/services/ronin/voice/RoninVoiceRuntime.ts');
const { roninCore } = jiti('../src/services/ronin/RoninCore.ts');
const { parseCommand } = jiti('../src/services/ronin/RoninIntent.ts');
const { LinguisticNormalizer } = jiti('../src/services/ronin/voice/normalization/LinguisticNormalizer.ts');
const { EntityResolver } = jiti('../src/services/ronin/voice/normalization/EntityResolver.ts');
const { BufferAudioCapture, AudioEndpointDetector } = jiti('../src/services/ronin/voice/audio/index.ts');
const { LocalWhisperSTTAdapter, WhisperIPCClient } = jiti('../src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
const { roninTools } = jiti('../src/services/ronin/RoninTools.ts');
const { storage } = jiti('../src/services/storage.ts');

function loadCorpusPcm(relativePath) {
  const fullPath = path.resolve(relativePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Corpus audio file not found: ${fullPath}`);
  }
  const buf = fs.readFileSync(fullPath);
  const pcmBytes = buf.subarray(44);
  return new Int16Array(
    pcmBytes.buffer,
    pcmBytes.byteOffset,
    pcmBytes.byteLength / 2
  );
}

describe('RoninPLEX v2.1.3 — Phase 6.3.1D: End-to-End Voice Command Orchestration', () => {
  // --------------------------------------------------------------------------
  // Helper to create a configured runtime against the resident Whisper server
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

  // --------------------------------------------------------------------------
  // 1. Safe Movie Command
  // --------------------------------------------------------------------------
  it('1. Safe movie command: "play Blade Runner 2049" routes cleanly to tool execution', async () => {
    const runtime = createTestRuntime();
    await runtime.initialize();

    // Load real human recording sample_21: "Ronin, play Blade Runner 2049."
    const pcm = loadCorpusPcm('tools/ronin-voice-lab/corpus/human_audio/sample_21.wav');
    const result = await runtime.processUtterance(pcm);

    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Command pipeline must succeed');
    assert.ok(result.executed, 'Action must be marked executed');
    assert.equal(result.command.actions[0].type, 'playback');
    assert.equal(result.command.actions[0].action, 'play');
    assert.match(result.command.actions[0].mediaQuery, /Blade Runner 2049/i);
    assert.equal(result.executionResult.actionResults[0].success, true);
    assert.ok(result.sttLatencyMs > 0, 'STT latency must be measured');
  });

  // --------------------------------------------------------------------------
  // 2. Safe TV Command
  // --------------------------------------------------------------------------
  it('2. Safe TV command: "play season 5 episode 14 of Breaking Bad" routes specific episode', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript(
      'play season 5 episode 14 of Breaking Bad'
    );

    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Pipeline must succeed');
    assert.equal(result.command.actions[0].type, 'playback');
    assert.equal(result.command.actions[0].action, 'play');
    assert.equal(result.command.actions[0].episodeReference?.type, 'specific_episode');
    assert.equal(result.command.actions[0].episodeReference?.season, 5);
    assert.equal(result.command.actions[0].episodeReference?.episode, 14);
    assert.match(result.command.actions[0].mediaQuery, /Breaking Bad/i);
    assert.equal(result.executionResult.actionResults[0].success, true);
    assert.equal(result.executionResult.actionResults[0].data?.season, 5);
    assert.equal(result.executionResult.actionResults[0].data?.episode, 14);
  });

  // --------------------------------------------------------------------------
  // 3. Safe Anime Command
  // --------------------------------------------------------------------------
  it('3. Safe anime command: "play Kimetsu no Yaiba" resolves to Demon Slayer and executes', async () => {
    const runtime = createTestRuntime();
    await runtime.initialize();

    // sample_02: "Ronin, play Kimetsu no Yaiba." (pre-recorded corpus audio)
    const pcm = loadCorpusPcm('tools/ronin-voice-lab/corpus/human_audio/sample_02.wav');
    const result = await runtime.processUtterance(pcm, { applyVad: false });

    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Command must succeed');
    assert.equal(result.command.actions[0].type, 'playback');
    assert.equal(result.command.actions[0].action, 'play');
    assert.ok(
      /Demon Slayer|Kimetsu no Yaiba/i.test(result.command.actions[0].mediaQuery),
      `Entity should resolve to anime title, got: ${result.command.actions[0].mediaQuery}`
    );
    assert.equal(result.executionResult.actionResults[0].success, true);
  });

  // --------------------------------------------------------------------------
  // 4. Resume Command
  // --------------------------------------------------------------------------
  it('4. Resume command: "resume playback" routes to resume player tool', async () => {
    const runtime = createTestRuntime();

    let toolExecuted = false;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      if (call.name === 'resume') {
        toolExecuted = true;
        return { toolCallId: call.id, toolName: call.name, success: true, result: { resumed: true } };
      }
      return origExecute.call(roninTools, call);
    };

    try {
      const result = await runtime.processTranscript('Ronin, resume playback');
      assert.ok(result, 'Result must be returned');
      assert.ok(result.success, 'Command must succeed');
      assert.equal(result.command.actions[0].type, 'playback');
      assert.equal(result.command.actions[0].action, 'resume');
      assert.equal(result.executionResult.actionResults[0].success, true);
      assert.ok(toolExecuted, 'roninTools.resume must have been executed');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // --------------------------------------------------------------------------
  // 5. Pause Command
  // --------------------------------------------------------------------------
  it('5. Pause command: "pause" routes to pause player tool', async () => {
    const runtime = createTestRuntime();
    await runtime.initialize();

    let toolExecuted = false;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      if (call.name === 'pause') {
        toolExecuted = true;
        return { toolCallId: call.id, toolName: call.name, success: true, result: { paused: true } };
      }
      return origExecute.call(roninTools, call);
    };

    try {
      // sample_23: "Ronin, pause playback."
      const pcm = loadCorpusPcm('tools/ronin-voice-lab/corpus/human_audio/sample_23.wav');
      const result = await runtime.processUtterance(pcm);

      assert.ok(result, 'Result must be returned');
      assert.ok(result.success, 'Command must succeed');
      assert.equal(result.command.actions[0].type, 'playback');
      assert.equal(result.command.actions[0].action, 'pause');
      assert.equal(result.executionResult.actionResults[0].success, true);
      assert.ok(toolExecuted, 'roninTools.pause must have been executed');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // --------------------------------------------------------------------------
  // 6. Subtitle Command
  // --------------------------------------------------------------------------
  it('6. Subtitle command: "turn on subtitles" routes to subtitle settings', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript('turn on subtitles');
    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Command must succeed');
    assert.equal(result.command.actions[0].type, 'settings');
    assert.equal(result.command.actions[0].setting, 'subtitles');
    assert.equal(result.command.actions[0].value?.enabled, true);
    assert.equal(result.executionResult.actionResults[0].success, true);
  });

  // --------------------------------------------------------------------------
  // 7. Audio Language Command
  // --------------------------------------------------------------------------
  it('7. Audio-language command: "switch audio to dub" routes to audio settings', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript('switch audio to dub');
    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Command must succeed');
    assert.equal(result.command.actions[0].type, 'settings');
    assert.equal(result.command.actions[0].setting, 'audio');
    assert.equal(result.command.actions[0].value?.language, 'dub');
    assert.equal(result.executionResult.actionResults[0].success, true);
  });

  // --------------------------------------------------------------------------
  // 8. Quality Command
  // --------------------------------------------------------------------------
  it('8. Quality command: "set quality to 1080p" routes to quality settings', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript('set quality to 1080p');
    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Command must succeed');
    assert.equal(result.command.actions[0].type, 'settings');
    assert.equal(result.command.actions[0].setting, 'quality');
    assert.equal(result.command.actions[0].value?.quality, '1080p');
    assert.equal(result.executionResult.actionResults[0].success, true);
  });

  // --------------------------------------------------------------------------
  // 9. Watchlist Command
  // --------------------------------------------------------------------------
  it('9. Watchlist command: "open watchlist" routes to navigation tool', async () => {
    const runtime = createTestRuntime();

    let navPath = null;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      if (call.name === 'navigate_app') {
        navPath = call.args?.path;
        return { toolCallId: call.id, toolName: call.name, success: true, result: { navigated: true, path: navPath } };
      }
      return origExecute.call(roninTools, call);
    };

    try {
      const result = await runtime.processTranscript('open watchlist');
      assert.ok(result, 'Result must be returned');
      assert.ok(result.success, 'Command must succeed');
      assert.ok(result.command.actions[0].type === 'navigate' || result.command.actions[0].type === 'navigation', 'Must be navigate or navigation');
      assert.equal(result.command.actions[0].path, '/watchlist');
      assert.equal(result.executionResult.actionResults[0].success, true);
      assert.equal(navPath, '/watchlist', 'Must navigate to /watchlist');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // --------------------------------------------------------------------------
  // 10. Destructive Confirmation Gate
  // --------------------------------------------------------------------------
  it('10. Destructive confirmation gate: "clear my watch history" blocked without confirmation', async () => {
    const runtime = createTestRuntime();

    let clearCalled = false;
    const origClear = storage.clearWatched;
    storage.clearWatched = () => {
      clearCalled = true;
    };

    try {
      // 1. Unconfirmed attempt: MUST be gated, ZERO tools executed
      const resultUnconfirmed = await runtime.processTranscript('clear my watch history', { confirmed: false });
      assert.ok(resultUnconfirmed, 'Result must be returned');
      assert.equal(resultUnconfirmed.requiresConfirmation, true, 'Must require confirmation');
      assert.equal(resultUnconfirmed.success, false, 'Must not report success without confirmation');
      assert.equal(clearCalled, false, 'storage.clearWatched must NOT be called without confirmation');

      // 2. Confirmed attempt: MUST execute
      const resultConfirmed = await runtime.processTranscript('clear my watch history', { confirmed: true });
      assert.ok(resultConfirmed, 'Result must be returned');
      assert.equal(resultConfirmed.success, true, 'Confirmed command must succeed');
      assert.equal(clearCalled, true, 'storage.clearWatched MUST be called when confirmed: true');
    } finally {
      storage.clearWatched = origClear;
    }
  });

  // --------------------------------------------------------------------------
  // 11. Strict Cancellation Invariant (NO INTENT -> NO CORE -> NO TOOLS)
  // --------------------------------------------------------------------------
  it('11. Cancellation invariant: cancel() immediately halts pipeline with ZERO Intent, Core, or Tool execution', async () => {
    let intentCalled = false;
    let coreCalled = false;

    // Slow STT adapter simulating in-flight transcription
    const slowSTT = {
      isAvailable: () => true,
      transcribe: async (_pcm, opts) => {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            resolve({ text: 'play Blade Runner 2049', latencyMs: 500, backend: 'mock', model: 'test' });
          }, 100);
          opts?.abortSignal?.addEventListener('abort', () => {
            clearTimeout(timer);
            const err = new Error('ABORTED');
            err.name = 'AbortError';
            reject(err);
          });
        });
      },
    };

    const runtime = new RoninVoiceRuntime({
      sttAdapter: slowSTT,
      commandParser: (str) => {
        intentCalled = true;
        return parseCommand(str);
      },
      commandExecutor: async (cmd, opts) => {
        coreCalled = true;
        return roninCore.executeCommand(cmd, opts);
      },
    });

    const dummyPcm = new Int16Array(1600);
    const promise = runtime.processUtterance(dummyPcm);

    // Cancel while STT is pending
    await new Promise((r) => setTimeout(r, 20));
    await runtime.cancel();

    const result = await promise;

    assert.equal(result, null, 'Cancelled utterance must return null');
    assert.equal(intentCalled, false, 'Intent must NEVER be called for a cancelled request');
    assert.equal(coreCalled, false, 'Core must NEVER be called for a cancelled request');
    assert.equal(runtime.getState(), 'idle', 'Runtime state must return to idle');
  });

  // --------------------------------------------------------------------------
  // 12. Stale STT Response Cannot Execute
  // --------------------------------------------------------------------------
  it('12. Stale STT suppression: late-arriving STT response from superseded request is discarded', async () => {
    let coreExecutionCount = 0;

    const runtime = new RoninVoiceRuntime({
      commandExecutor: async (cmd, opts) => {
        coreExecutionCount++;
        return roninCore.executeCommand(cmd, opts);
      },
    });

    // Directly trigger cancel before downstream execution completes
    const dummyPcm = new Int16Array(1600);
    const p1 = runtime.processUtterance(dummyPcm);
    await runtime.cancel(); // Supersedes request 1

    await p1;
    assert.equal(coreExecutionCount, 0, 'Late STT response must not execute Core');
  });

  // --------------------------------------------------------------------------
  // 13. Request A Cancellation -> Request B Succeeds
  // --------------------------------------------------------------------------
  it('13. Recovery: Request A cancellation does not prevent Request B from succeeding', async () => {
    const runtime = createTestRuntime();

    // Start and cancel in-flight Request A
    const dummyPcm = new Int16Array(1600);
    const pA = runtime.processUtterance(dummyPcm);
    await runtime.cancel();
    const resA = await pA;
    assert.equal(resA, null, 'Request A must be cancelled');

    // Run Request B
    const resB = await runtime.processTranscript('pause');
    assert.ok(resB, 'Request B must return result');
    assert.equal(resB.success, true, 'Request B must succeed');
    assert.equal(resB.command.actions[0].action, 'pause');
  });

  // --------------------------------------------------------------------------
  // 14. Unresolved Entity Safely Handled Without Guessing
  // --------------------------------------------------------------------------
  it('14. Unresolved entity: unknown media title is safely preserved without silent hallucination', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript('play xyzrandomnonexistentmovie98765');
    assert.ok(result, 'Result must be returned');
    assert.equal(result.command.actions[0].type, 'playback');
    assert.equal(result.command.actions[0].action, 'play');
    // Verify it didn't hallucinate or silently substitute an unrelated catalog item
    assert.match(
      result.command.actions[0].mediaQuery,
      /xyzrandomnonexistentmovie98765/i,
      'Query must preserve the actual unresolvable input title'
    );
  });

  // --------------------------------------------------------------------------
  // 15. Malformed Intent Safely Rejected
  // --------------------------------------------------------------------------
  it('15. Malformed intent: blank or unparseable input is safely rejected without crash', async () => {
    const runtime = createTestRuntime();

    // Blank / empty string
    const resultBlank = await runtime.processTranscript('');
    assert.ok(resultBlank, 'Result must be returned');
    assert.equal(resultBlank.success, false, 'Blank input must not succeed');
    assert.equal(resultBlank.command.actions.length, 0, 'No actions should be parsed');

    // [BLANK_AUDIO] token
    const resultNoise = await runtime.processTranscript('[BLANK_AUDIO]');
    assert.ok(resultNoise, 'Result must be returned');
    assert.equal(resultNoise.success, false, 'Blank audio token must not succeed');
  });

  // --------------------------------------------------------------------------
  // 16. Core Policy Rejection Preserved
  // --------------------------------------------------------------------------
  it('16. Core policy rejection: forbidden operations are blocked with zero tool execution', async () => {
    const runtime = createTestRuntime();

    let toolExecuted = false;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      toolExecuted = true;
      return origExecute.call(roninTools, call);
    };

    try {
      const result = await runtime.processTranscript('run powershell script to delete everything');
      assert.ok(result, 'Result must be returned');
      assert.equal(result.success, false, 'Forbidden command must not succeed');
      assert.equal(result.command.isForbidden, true, 'Intent must flag command as forbidden');
      assert.equal(toolExecuted, false, 'Zero tools may be executed for forbidden command');
      assert.match(
        result.executionResult.response.text,
        /Unauthorized operation|rejected by policy/i,
        'Response must reflect policy rejection'
      );
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // --------------------------------------------------------------------------
  // 17. Multi-Action Ordered Execution
  // --------------------------------------------------------------------------
  it('17. Multi-action command: "turn on subtitles and set quality to 1080p" executes in order', async () => {
    const runtime = createTestRuntime();

    const result = await runtime.processTranscript(
      'turn on subtitles and set quality to 1080p'
    );

    assert.ok(result, 'Result must be returned');
    assert.ok(result.success, 'Multi-action pipeline must succeed');
    assert.equal(result.command.isMultiAction, true, 'Must identify as multi-action');
    assert.equal(result.command.actions.length, 2, 'Must contain 2 actions');

    // Action 0: subtitles
    assert.equal(result.command.actions[0].type, 'settings');
    assert.equal(result.command.actions[0].setting, 'subtitles');
    assert.equal(result.executionResult.actionResults[0].actionIndex, 0);
    assert.equal(result.executionResult.actionResults[0].success, true);

    // Action 1: quality
    assert.equal(result.command.actions[1].type, 'settings');
    assert.equal(result.command.actions[1].setting, 'quality');
    assert.equal(result.executionResult.actionResults[1].actionIndex, 1);
    assert.equal(result.executionResult.actionResults[1].success, true);
  });

  // --------------------------------------------------------------------------
  // 18. Partial Multi-Action Failure
  // --------------------------------------------------------------------------
  it('18. Partial multi-action failure: reports hasPartialFailure and granular action results', async () => {
    const runtime = createTestRuntime();

    // First action succeeds (subtitles), second action fails truth resolution (resume non-existent)
    const result = await runtime.processTranscript(
      'turn on subtitles and resume NonexistentSeriesXYZ'
    );

    assert.ok(result, 'Result must be returned');
    assert.equal(result.command.isMultiAction, true);
    assert.equal(result.executionResult.hasPartialFailure, true, 'Must flag hasPartialFailure');
    assert.equal(result.executionResult.actionResults[0].success, true, 'Action 0 (subtitles) must succeed');
    assert.equal(result.executionResult.actionResults[1].success, false, 'Action 1 (resume) must fail truth resolution');
  });

  // --------------------------------------------------------------------------
  // 19. No Duplicate Execution
  // --------------------------------------------------------------------------
  it('19. Idempotence: a single voice command produces exactly one tool execution', async () => {
    const runtime = createTestRuntime();

    let executionCount = 0;
    const origExecute = roninTools.execute;
    roninTools.execute = async (call) => {
      if (call.name === 'pause') {
        executionCount++;
        return { toolCallId: call.id, toolName: call.name, success: true, result: { paused: true } };
      }
      return origExecute.call(roninTools, call);
    };

    try {
      const result = await runtime.processTranscript('pause');
      assert.ok(result?.success, 'Command must succeed');
      assert.equal(executionCount, 1, 'Tool must be executed exactly once, no double execution');
    } finally {
      roninTools.execute = origExecute;
    }
  });

  // --------------------------------------------------------------------------
  // 20. Architectural Boundary Laws
  // --------------------------------------------------------------------------
  it('20. Architectural boundary laws: clean decoupled separation across all subsystems', () => {
    // Law 1: Audio Capture & Endpoint Detector have ZERO dependency on STT, Normalizer, Intent, or Core
    const audioSrc = fs.readFileSync(
      path.resolve('src/services/ronin/voice/audio/AudioEndpointDetector.ts'),
      'utf8'
    );
    assert.ok(!audioSrc.includes('LocalWhisperSTTAdapter'), 'AudioEndpointDetector must not import STT');
    assert.ok(!audioSrc.includes('LinguisticNormalizer'), 'AudioEndpointDetector must not import Normalizer');
    assert.ok(!audioSrc.includes('RoninCore'), 'AudioEndpointDetector must not import RoninCore');
    assert.ok(!audioSrc.includes('RoninIntent'), 'AudioEndpointDetector must not import RoninIntent');

    // Law 2: STT Adapter has ZERO dependency on Core, Intent, or Normalizer
    const sttSrc = fs.readFileSync(
      path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts'),
      'utf8'
    );
    assert.ok(!sttSrc.includes('RoninCore'), 'STT adapter must not import RoninCore');
    assert.ok(!sttSrc.includes('RoninIntent'), 'STT adapter must not import RoninIntent');
    assert.ok(!sttSrc.includes('LinguisticNormalizer'), 'STT adapter must not import LinguisticNormalizer');

    // Law 3: Normalizer & Resolver have ZERO dependency on RoninCore or Tools
    const normSrc = fs.readFileSync(
      path.resolve('src/services/ronin/voice/normalization/LinguisticNormalizer.ts'),
      'utf8'
    );
    assert.ok(!normSrc.includes('RoninCore'), 'LinguisticNormalizer must not import RoninCore');
    assert.ok(!normSrc.includes('RoninTools'), 'LinguisticNormalizer must not import RoninTools');

    // Law 4: RoninIntent is interpretation ONLY: zero tool execution, zero Core authority
    const intentSrc = fs.readFileSync(
      path.resolve('src/services/ronin/RoninIntent.ts'),
      'utf8'
    );
    assert.ok(!intentSrc.includes('roninTools.execute'), 'RoninIntent must NOT execute tools');
    assert.ok(!intentSrc.includes('storage.clearWatched'), 'RoninIntent must NOT mutate storage');

    // Law 5: Core remains sole authority for policy and tool execution
    const coreSrc = fs.readFileSync(
      path.resolve('src/services/ronin/RoninCore.ts'),
      'utf8'
    );
    assert.match(coreSrc, /if\s*\(cmd\.isForbidden\)/, 'Core must guard policy');
    assert.match(coreSrc, /if\s*\(cmd\.requiresConfirmation\s*&&\s*!options\?\.confirmed\)/, 'Core must enforce confirmation');
  });
});
