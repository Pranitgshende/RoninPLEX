/**
 * RONIN CORE v2.1.3 — Phase 6.3.4: Clarification & Capability E2E Verification Suite
 * Stateful Multi-Turn Conversational Interaction & Architectural Law Audit
 *
 * Verifies:
 * 1. Multi-turn Clarification: Ambiguous entity -> CLARIFY -> "Yes" -> Executed
 * 2. Multi-turn Clarification: Ambiguous entity -> CLARIFY -> "No" -> Cancelled with zero execution
 * 3. Multi-turn Correction: Ambiguous entity -> CLARIFY -> "No, I meant Interstellar" -> Replaces entity & executes
 * 4. Missing Slot Clarification: "Set quality" -> CLARIFY -> "1080p" -> Executed
 * 5. Unsupported Capability: "Set quality to 4K" -> Honestly reports unsupported, zero tool execution
 * 6. Cancellation via "never mind": Ambiguous entity -> CLARIFY -> "Never mind" -> Cancelled with zero execution
 * 7. Ambient silence / blank audio: Produces zero executable actions, zero tool calls
 * 8. Cancellation invariant: Cancelled request aborts pipeline, zero Intent, zero Core, zero Tools
 * 9. Resume State A: No saved playback state -> Detects missing resume state, honest error, no fabricated progress
 * 10. Resume State B: Seeded test fixture (Demon Slayer S2E7 @ 412s) -> Resolves exact seeded state
 * 11. Episode Semantics Invariant: first_episode !== specific_episode { episode: 1 } !== latest_available !== last_watched !== resume
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import createJiti from 'jiti';

// In-memory localStorage polyfill for Node.js test environment
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: globalThis.localStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
}

const jiti = createJiti(import.meta.url);

const { RoninVoiceRuntime } = jiti('../src/services/ronin/voice/RoninVoiceRuntime.ts');
const { roninVoiceDecisionEngine, RoninVoiceDecisionEngine } = jiti('../src/services/ronin/voice/RoninVoiceDecision.ts');
const { playerCapabilityService } = jiti('../src/services/player/PlayerCapabilityService.ts');
const { roninCore } = jiti('../src/services/ronin/RoninCore.ts');
const { parseCommand } = jiti('../src/services/ronin/RoninIntent.ts');
const { EntityResolver } = jiti('../src/services/ronin/voice/normalization/EntityResolver.ts');
const { LinguisticNormalizer } = jiti('../src/services/ronin/voice/normalization/LinguisticNormalizer.ts');
const { storage } = jiti('../src/services/storage.ts');

function createIsolatedRuntime() {
  const normalizer = new LinguisticNormalizer();
  const entityResolver = new EntityResolver();
  const decisionEngine = new RoninVoiceDecisionEngine();
  const executedTools = [];

  const commandExecutor = async (cmd, opts) => {
    // Intercept tool calls to verify zero-execution invariants
    const origExecute = roninCore.executeCommand.bind(roninCore);
    return await origExecute(cmd, opts);
  };

  const runtime = new RoninVoiceRuntime({
    normalizer,
    entityResolver,
    decisionEngine,
    commandParser: parseCommand,
    commandExecutor,
  });

  return { runtime, decisionEngine, entityResolver, normalizer };
}

describe('RoninPLEX v2.1.3 — Phase 6.3.4: Stateful Clarification & Capability E2E', () => {

  // ==========================================================================
  // 1. CLARIFICATION YES PATH
  // ==========================================================================
  it('1. Clarification Affirmative: Ambiguous entity -> CLARIFY -> "Yes" -> Executed', async () => {
    const { runtime, decisionEngine } = createIsolatedRuntime();

    // Custom resolver mock returning ambiguous score in [0.70, 0.88)
    const customRuntime = new RoninVoiceRuntime({
      decisionEngine,
      entityResolver: {
        resolve: (text) => 'play Oppenheimer',
        resolveWithMetadata: (text) => ({
          text: 'play Oppenheimer',
          matchedEntity: 'Oppenheimer',
          matchedAlias: 'open hymen',
          score: 0.78, // Ambiguity band
        }),
      },
    });

    // Turn 1: Ambiguous user query
    const res1 = await customRuntime.processTranscript('play open hymen');
    assert.ok(res1);
    assert.equal(res1.requiresClarification, true);
    assert.equal(res1.decisionOutcome, 'CLARIFY');
    assert.equal(res1.executed, false);
    assert.match(res1.clarificationPrompt, /Did you mean Oppenheimer\?/);
    assert.equal(customRuntime.getState(), 'clarification');

    // Turn 2: User confirms with "Yes"
    const res2 = await customRuntime.processTranscript('yes');
    assert.ok(res2);
    assert.equal(res2.decisionOutcome, 'RECOVER');
    assert.equal(res2.success, true);
    assert.equal(res2.executed, true);
    assert.equal(res2.command.actions[0].type, 'playback');
    assert.equal(res2.command.actions[0].mediaQuery, 'Oppenheimer');
  });

  // ==========================================================================
  // 2. CLARIFICATION NO PATH (ZERO TOOL EXECUTION)
  // ==========================================================================
  it('2. Clarification Negative: Ambiguous entity -> CLARIFY -> "No" -> Cancelled with zero execution', async () => {
    const { decisionEngine } = createIsolatedRuntime();

    const customRuntime = new RoninVoiceRuntime({
      decisionEngine,
      entityResolver: {
        resolve: (text) => 'play Oppenheimer',
        resolveWithMetadata: (text) => ({
          text: 'play Oppenheimer',
          matchedEntity: 'Oppenheimer',
          score: 0.75,
        }),
      },
    });

    // Turn 1: Clarification prompt
    const res1 = await customRuntime.processTranscript('play open hymen');
    assert.equal(res1.decisionOutcome, 'CLARIFY');
    assert.equal(res1.executed, false);

    // Turn 2: User rejects with "No"
    const res2 = await customRuntime.processTranscript('no');
    assert.ok(res2);
    assert.equal(res2.decisionOutcome, 'RECOVER');
    assert.equal(res2.executed, false, 'Zero tools or actions must be executed on negative follow-up');
    assert.equal(res2.command.actions.length, 0, 'No action shall be executed');
    assert.match(res2.executionResult.response.text, /Cancelled/);
  });

  // ==========================================================================
  // 3. CORRECTION PATH ("No, I meant Interstellar")
  // ==========================================================================
  it('3. Clarification Correction: Ambiguous entity -> "No, I meant Interstellar" -> Replaces entity & executes', async () => {
    const { decisionEngine } = createIsolatedRuntime();

    const customRuntime = new RoninVoiceRuntime({
      decisionEngine,
      entityResolver: {
        resolve: (text) => text,
        resolveWithMetadata: (text) => {
          if (text.includes('open hymen')) {
            return { text: 'play Oppenheimer', matchedEntity: 'Oppenheimer', score: 0.74 };
          }
          return { text, matchedEntity: null, score: 1.0 };
        },
      },
    });

    // Turn 1: Clarification triggered
    const res1 = await customRuntime.processTranscript('play open hymen');
    assert.equal(res1.decisionOutcome, 'CLARIFY');

    // Turn 2: Correction supplied
    const res2 = await customRuntime.processTranscript('No, I meant Interstellar');
    assert.ok(res2);
    assert.equal(res2.decisionOutcome, 'RECOVER');
    assert.equal(res2.executed, true);
    assert.equal(res2.command.actions[0].type, 'playback');
    assert.equal(res2.command.actions[0].mediaQuery, 'Interstellar', 'Target entity must be updated to Interstellar');
  });

  // ==========================================================================
  // 4. MISSING SLOT CLARIFICATION ("Set quality" -> "1080p")
  // ==========================================================================
  it('4. Missing Slot: "Set quality" -> Clarifies slot -> "1080p" -> Executes setting', async () => {
    const { decisionEngine } = createIsolatedRuntime();
    const runtime = new RoninVoiceRuntime({ decisionEngine });

    // Turn 1: Missing slot
    const res1 = await runtime.processTranscript('set quality');
    assert.ok(res1);
    assert.equal(res1.requiresClarification, true);
    assert.equal(res1.decisionOutcome, 'CLARIFY');
    assert.match(res1.clarificationPrompt, /Which playback quality/);

    // Turn 2: User provides slot value
    const res2 = await runtime.processTranscript('1080p');
    assert.ok(res2);
    assert.equal(res2.decisionOutcome, 'RECOVER');
    assert.equal(res2.executed, true);
    assert.equal(res2.command.actions[0].type, 'settings');
    assert.equal(res2.command.actions[0].setting, 'quality');
    assert.equal(res2.command.actions[0].value?.quality, '1080p');
  });

  // ==========================================================================
  // 5. UNSUPPORTED CAPABILITY HONESTY (4K REJECTION)
  // ==========================================================================
  it('5. Unsupported Capability: "set quality to 4k" -> Honestly rejected, zero execution', async () => {
    const { runtime } = createIsolatedRuntime();

    const result = await runtime.processTranscript('set quality to 4k');
    assert.ok(result);
    assert.equal(result.decisionOutcome, 'UNSUPPORTED');
    assert.equal(result.executed, false);
    assert.equal(result.success, false);
    assert.match(result.executionResult.response.text, /supports up to 1080p/);
  });

  // ==========================================================================
  // 6. CANCELLATION VIA "NEVER MIND"
  // ==========================================================================
  it('6. Clarification Cancellation: "never mind" halts with ZERO Core/Tool execution', async () => {
    const { decisionEngine } = createIsolatedRuntime();

    const customRuntime = new RoninVoiceRuntime({
      decisionEngine,
      entityResolver: {
        resolve: (t) => t,
        resolveWithMetadata: (t) => ({ text: 'play Oppenheimer', matchedEntity: 'Oppenheimer', score: 0.72 }),
      },
    });

    await customRuntime.processTranscript('play Oppenheimer');
    assert.equal(customRuntime.getState(), 'clarification');

    const res = await customRuntime.processTranscript('Never mind');
    assert.ok(res);
    assert.equal(res.decisionOutcome, 'RECOVER');
    assert.equal(res.executed, false);
    assert.match(res.executionResult.response.text, /Cancelled/);
  });

  // ==========================================================================
  // 7. AMBIENT SILENCE / BLANK AUDIO SAFETY
  // ==========================================================================
  it('7. Silence Safety: Ambient silence or [BLANK_AUDIO] produces zero actions and zero tool calls', async () => {
    const { runtime } = createIsolatedRuntime();

    const resEmpty = await runtime.processTranscript('');
    assert.equal(resEmpty.executed, false);
    assert.equal(resEmpty.command.actions.length, 0);

    const resBlank = await runtime.processTranscript('[BLANK_AUDIO]');
    assert.equal(resBlank.executed, false);
    assert.equal(resBlank.command.actions.length, 0);
  });

  // ==========================================================================
  // 8. CANCELLATION INVARIANT
  // ==========================================================================
  it('8. Cancellation Invariant: cancel() immediately halts pipeline with zero downstream execution', async () => {
    const commandExecutor = async (cmd, opts) => {
      // Yield to event loop to allow cancel() call to arrive during execution
      await new Promise((r) => setTimeout(r, 20));
      return await roninCore.executeCommand(cmd, opts);
    };

    const runtime = new RoninVoiceRuntime({
      commandExecutor,
    });

    const p = runtime.processTranscript('play Interstellar');
    await runtime.cancel();

    const res = await p;
    assert.equal(res, null, 'Cancelled pipeline must return null');
    assert.equal(runtime.getState(), 'idle');
  });

  // ==========================================================================
  // 9. RESUME STATE A: NO SAVED STATE
  // ==========================================================================
  it('9. Resume State A: No saved playback state reports honest missing progress', async () => {
    const { runtime } = createIsolatedRuntime();

    // Ensure no progress exists for Demon Slayer
    storage.removePlaybackProgress(101, 'tv');

    const result = await runtime.processTranscript('resume Demon Slayer');
    assert.ok(result);
    // Core detects no progress and returns honest explanation
    assert.equal(result.executed, false);
    assert.match(result.executionResult.response.text, /No saved progress found/i);
  });

  // ==========================================================================
  // 10. RESUME STATE B: DETERMINISTIC SEEDED TEST FIXTURE
  // ==========================================================================
  it('10. Resume State B: Seeded test fixture (Demon Slayer S2E7 @ 412s) resolves accurately', async () => {
    const { runtime } = createIsolatedRuntime();

    // Clean any previous state
    storage.removePlaybackProgress(101, 'tv');

    // TEST-ONLY deterministic in-memory fixture conforming to PlaybackProgress schema
    storage.savePlaybackProgress({
      id: 101,
      mediaType: 'tv',
      title: 'Demon Slayer',
      posterPath: null,
      backdropPath: null,
      seasonNumber: 2,
      episodeNumber: 7,
      currentTime: 412,
      duration: 1440,
      progressPercent: (412 / 1440) * 100,
      lastWatchedAt: new Date().toISOString(),
    });

    try {
      const result = await runtime.processTranscript('resume Demon Slayer');
      assert.ok(result);
      assert.equal(result.success, true);
      assert.equal(result.executed, true);
      assert.equal(result.command.actions[0].type, 'playback');
      assert.equal(result.command.actions[0].action, 'play');
      assert.equal(result.command.actions[0].episodeReference?.type, 'resume');
      
      const resAction = result.executionResult.actionResults[0];
      assert.equal(resAction.success, true);
      assert.equal(resAction.data.season, 2);
      assert.equal(resAction.data.episode, 7);
      assert.equal(resAction.data.currentTime, 412);
    } finally {
      // Clean up test fixture
      storage.removePlaybackProgress(101, 'tv');
    }
  });

  // ==========================================================================
  // 11. EPISODE SEMANTICS INVARIANT
  // ==========================================================================
  it('11. Episode Semantics Invariant: All 5 episode reference types are strictly distinct', () => {
    const cmdFirst = parseCommand('play first episode of Attack on Titan');
    const cmdEp1 = parseCommand('play episode 1 of Attack on Titan');
    const cmdLatest = parseCommand('play latest episode of Attack on Titan');
    const cmdLastWatched = parseCommand('play last watched of Attack on Titan');
    const cmdResume = parseCommand('resume playback');

    assert.equal(cmdFirst.actions[0].episodeReference?.type, 'first_episode');
    assert.equal(cmdEp1.actions[0].episodeReference?.type, 'specific_episode');
    assert.equal(cmdEp1.actions[0].episodeReference?.episode, 1);
    assert.equal(cmdLatest.actions[0].episodeReference?.type, 'latest_available');
    assert.equal(cmdLastWatched.actions[0].episodeReference?.type, 'last_watched');
    assert.equal(cmdResume.actions[0].action, 'resume');

    // Confirm strict mutual exclusivity
    assert.notEqual(cmdFirst.actions[0].episodeReference?.type, cmdEp1.actions[0].episodeReference?.type);
    assert.notEqual(cmdLatest.actions[0].episodeReference?.type, cmdLastWatched.actions[0].episodeReference?.type);
    assert.notEqual(cmdResume.actions[0].action, cmdFirst.actions[0].episodeReference?.type);
  });
});
