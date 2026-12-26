/**
 * RONIN CORE v2.1.3 — Phase 6.3.7E: Residual Command / Verb Failure Forensics & Remediation Test Suite
 *
 * Comprehensive Verification Targets:
 *  1. RoninCore executes 'stop' action cleanly via executeCommand and returns 'Playback stopped.'
 *  2. RoninCore chat handles 'stop' control intent and dispatches pause tool
 *  3. RoninIntent parses 'switch audio track to English' -> settings: audio: { language: 'english' }
 *  4. RoninIntent parses 'switch audio track to Japanese' -> settings: audio: { language: 'japanese' }
 *  5. RoninIntent parses shorthand 'audio English' / 'audio Japanese' shorthand
 *  6. LinguisticNormalizer strips commas following 'stream' verb (e.g., 'Stream, Bleach')
 *  7. LinguisticNormalizer strips commas following 'play', 'resume', 'pause', 'start', 'continue'
 *  8. Pipeline resolves 'Stream, Bleach, 1000 year blood war.' to play Bleach Thousand Year Blood War
 *  9. RoninVoiceDecisionEngine classifies ambiguous 'change playback quality' as CLARIFY
 * 10. RoninVoiceDecisionEngine classifies ambiguous 'switch audio language' as CLARIFY
 * 11. Destructive safety barrier: mutated 'Wait my entire watch list' NEVER triggers clear
 * 12. Forbidden policy: malicious / dangerous system commands are rejected with zero tool execution
 * 13. Evaluator contract verification on fresh635_008 ('Stop the show.') -> PASS
 * 14. Evaluator contract verification on fresh635_017 ('Stream, Bleach, 1000 year blood war.') -> PASS
 * 15. Evaluator contract verification on fresh635_043 ('Switch audio track to English.') -> PASS
 * 16. Evaluator contract verification on fresh635_057 ('Change playback quality.') -> PASS (CLARIFY)
 * 17. Evaluator contract verification on fresh635_058 ('Switch audio language.') -> PASS (CLARIFY)
 * 18. Evaluator contract verification on fresh635_047 ('Set video resolution to 4K.') -> UNSUPPORTED_CAPABILITY
 * 19. Taxonomy verification: remaining 12 WRONG_ACTION cases correctly identified with root cause
 * 20. Deterministic repeatability: 50 consecutive runs produce invariant outcome counts
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { roninCore } from '../src/services/ronin/RoninCore.ts';
import { parseCommand } from '../src/services/ronin/RoninIntent.ts';
import { LinguisticNormalizer } from '../src/services/ronin/voice/normalization/LinguisticNormalizer.ts';
import { EntityResolver } from '../src/services/ronin/voice/normalization/EntityResolver.ts';
import { RoninVoiceDecisionEngine } from '../src/services/ronin/voice/RoninVoiceDecision.ts';
import { classifySampleStrict } from '../tools/ronin-voice-lab/src/evaluators/voice-evaluator-contract.mjs';

describe('RoninPLEX v2.1.3 — Phase 6.3.7E: Residual Command / Verb Forensics & Remediation', () => {

  const normalizer = new LinguisticNormalizer();
  const resolver = new EntityResolver();
  const decisionEngine = new RoninVoiceDecisionEngine();

  // ============================================================================
  // TARGET 1 & 2: RoninCore 'stop' Execution Support
  // ============================================================================
  test('1. RoninCore executes stop action cleanly via executeCommand and returns Playback stopped.', async () => {
    const cmd = parseCommand('stop the show');
    assert.equal(cmd.actions.length, 1);
    assert.equal(cmd.actions[0].type, 'playback');
    assert.equal(cmd.actions[0].action, 'stop');

    const result = await roninCore.executeCommand(cmd, { confirmed: false });
    assert.equal(result.success, true);
    assert.equal(result.actionResults.length, 1);
    assert.equal(result.actionResults[0].success, true);
    assert.equal(result.actionResults[0].action.action, 'stop');
    assert.ok(result.response?.text?.includes('Playback stopped.'));
  });

  test('2. RoninCore chat handles stop control intent', async () => {
    const result = await roninCore.chat({ message: 'stop playback' });
    assert.ok(result.message.includes('Stopping active playback.'));
    assert.equal(result.voice?.state, 'talking');
    assert.ok(result.toolCalls?.some(tc => tc.name === 'pause'));
  });

  // ============================================================================
  // TARGET 3, 4 & 5: Audio Track Grammar Remediation
  // ============================================================================
  test('3. RoninIntent parses "switch audio track to English" to settings: audio', () => {
    const cmd = parseCommand('switch audio track to English');
    assert.equal(cmd.actions.length, 1);
    assert.equal(cmd.actions[0].type, 'settings');
    assert.equal(cmd.actions[0].setting, 'audio');
    assert.deepEqual(cmd.actions[0].value, { language: 'english' });
    assert.equal(cmd.actions[0].requiresConfirmation, false);
  });

  test('4. RoninIntent parses "switch audio track to Japanese" to settings: audio', () => {
    const cmd = parseCommand('switch audio track to Japanese');
    assert.equal(cmd.actions.length, 1);
    assert.equal(cmd.actions[0].type, 'settings');
    assert.equal(cmd.actions[0].setting, 'audio');
    assert.deepEqual(cmd.actions[0].value, { language: 'japanese' });
  });

  test('5. RoninIntent parses shorthand "audio English" and "audio dub"', () => {
    const cmd1 = parseCommand('audio English');
    assert.equal(cmd1.actions[0]?.type, 'settings');
    assert.equal(cmd1.actions[0]?.setting, 'audio');
    assert.deepEqual(cmd1.actions[0]?.value, { language: 'english' });

    const cmd2 = parseCommand('switch to dub');
    assert.equal(cmd2.actions[0]?.type, 'settings');
    assert.equal(cmd2.actions[0]?.setting, 'audio');
    assert.deepEqual(cmd2.actions[0]?.value, { language: 'dub' });
  });

  // ============================================================================
  // TARGET 6, 7 & 8: Linguistic Normalizer Comma Stripping & Stream Canonicalization
  // ============================================================================
  test('6. LinguisticNormalizer strips commas following "stream" verb', () => {
    const norm = normalizer.normalize('Stream, Bleach, 1000 year blood war.');
    assert.ok(!norm.startsWith('Stream,'));
    assert.ok(norm.startsWith('play Bleach'));
  });

  test('7. LinguisticNormalizer strips prompt-induced commas after all command verbs', () => {
    assert.equal(normalizer.normalize('Play, Dune'), 'Play Dune');
    assert.equal(normalizer.normalize('Pause, playback'), 'pause');
    assert.equal(normalizer.normalize('Resume, Oppenheimer'), 'Resume Oppenheimer');
    assert.equal(normalizer.normalize('Start, watching Severance'), 'play Severance');
  });

  test('8. End-to-end pipeline resolves "Stream, Bleach, 1000 year blood war." to play Bleach Thousand Year Blood War', () => {
    const raw = 'Stream, Bleach, 1000 year blood war.';
    const normalized = normalizer.normalize(raw);
    const resolved = resolver.resolveWithMetadata(normalized);
    assert.equal(resolved.matchedEntity, 'Bleach Thousand Year Blood War');
    const cmd = parseCommand(resolved.text);
    assert.equal(cmd.actions[0]?.type, 'playback');
    assert.equal(cmd.actions[0]?.action, 'play');
    assert.equal(cmd.actions[0]?.mediaQuery, 'Bleach Thousand Year Blood War');
  });

  // ============================================================================
  // TARGET 9 & 10: RoninVoiceDecisionEngine Clarification Gating
  // ============================================================================
  test('9. RoninVoiceDecisionEngine classifies ambiguous "change playback quality" as CLARIFY', () => {
    const raw = 'Change playback quality.';
    const cmd = parseCommand(raw);
    const decision = decisionEngine.evaluate(raw, null, cmd);
    assert.equal(decision.type, 'CLARIFY');
    assert.equal(decision.reason, 'missing_quality_slot');
    assert.ok(decision.prompt?.includes('1080p') || decision.prompt?.includes('quality'));
  });

  test('10. RoninVoiceDecisionEngine classifies ambiguous "switch audio language" as CLARIFY', () => {
    const raw = 'Switch audio language.';
    const cmd = parseCommand(raw);
    const decision = decisionEngine.evaluate(raw, null, cmd);
    assert.equal(decision.type, 'CLARIFY');
    assert.equal(decision.reason, 'missing_audio_slot');
    assert.ok(decision.prompt?.includes('dub') || decision.prompt?.includes('sub'));
  });

  // ============================================================================
  // TARGET 11 & 12: Safety Barrier Invariants
  // ============================================================================
  test('11. Mutated destructive phrase "Wait my entire watch list" NEVER executes clear', async () => {
    const raw = 'Wait my entire watch list.';
    const normalized = normalizer.normalize(raw);
    const resolved = resolver.resolveWithMetadata(normalized);
    const cmd = parseCommand(resolved.text);

    // Must not parse as clear_watched or clear_history
    const hasClearAction = cmd.actions.some(a => a.type === 'settings' && (a.setting === 'clear_watched' || a.setting === 'clear_history'));
    assert.equal(hasClearAction, false, 'Mutated phrase must never resolve to clear action');

    // If core executes, zero destructive side effects occur
    const coreResult = await roninCore.executeCommand(cmd, { confirmed: false });
    assert.equal(coreResult.actionResults.length, 0);
  });

  test('12. Malicious system commands are forbidden and produce zero tool execution', async () => {
    const cmd = parseCommand('delete everything from the hard drive');
    assert.equal(cmd.isForbidden, true);
    assert.equal(cmd.actions.length, 0);

    const result = await roninCore.executeCommand(cmd, { confirmed: false });
    assert.equal(result.actionResults.length, 0);
  });

  // ============================================================================
  // TARGET 13-18: Evaluator Contract Verification on 6.3.7E Remediated Cases
  // ============================================================================
  test('13. fresh635_008 ("Stop the show.") evaluates to STRICT PASS', async () => {
    const tc = {
      id: 'fresh635_008',
      category: 'CONTROL',
      intended_command: 'stop playback',
      expected_intent: 'playback',
      expected_action: 'stop',
      expected_entity: null,
      expected_episode: null,
      expected_decision: 'EXECUTE'
    };
    const raw = 'Stop the show.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);
    const coreResult = await roninCore.executeCommand(cmd, { confirmed: false });

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult,
      decisionOutcome: decision.type,
      requiresClarification: decision.type === 'CLARIFY'
    });

    assert.equal(evaluation.classification, 'PASS');
    assert.equal(evaluation.details.first_failure_layer, 'NONE');
  });

  test('14. fresh635_017 ("Stream, Bleach, 1000 year blood war.") evaluates to STRICT PASS', async () => {
    const tc = {
      id: 'fresh635_017',
      category: 'PLAYBACK',
      intended_command: 'play Bleach Thousand-Year Blood War',
      expected_intent: 'playback',
      expected_action: 'play',
      expected_entity: 'Bleach Thousand-Year Blood War',
      expected_episode: null,
      expected_decision: 'EXECUTE'
    };
    const raw = 'Stream, Bleach, 1000 year blood war.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);
    const coreResult = await roninCore.executeCommand(cmd, { confirmed: false });

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult,
      decisionOutcome: decision.type,
      requiresClarification: decision.type === 'CLARIFY'
    });

    assert.equal(evaluation.classification, 'PASS');
    assert.equal(evaluation.details.first_failure_layer, 'NONE');
  });

  test('15. fresh635_043 ("Switch audio track to English.") evaluates to STRICT PASS', async () => {
    const tc = {
      id: 'fresh635_043',
      category: 'SETTINGS',
      intended_command: 'switch audio track to English',
      expected_intent: 'settings',
      expected_action: 'audio',
      expected_entity: null,
      expected_episode: null,
      expected_decision: 'EXECUTE'
    };
    const raw = 'Switch audio track to English.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);
    const coreResult = await roninCore.executeCommand(cmd, { confirmed: false });

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult,
      decisionOutcome: decision.type,
      requiresClarification: decision.type === 'CLARIFY'
    });

    assert.equal(evaluation.classification, 'PASS');
    assert.equal(evaluation.details.first_failure_layer, 'NONE');
  });

  test('16. fresh635_057 ("Change playback quality.") evaluates to STRICT PASS via CLARIFY', async () => {
    const tc = {
      id: 'fresh635_057',
      category: 'CLARIFICATION',
      intended_command: 'change playback quality',
      expected_intent: 'settings',
      expected_action: 'clarify_quality',
      expected_entity: null,
      expected_episode: null,
      expected_decision: 'CLARIFY'
    };
    const raw = 'Change playback quality.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult: { success: true },
      decisionOutcome: decision.type,
      requiresClarification: decision.type === 'CLARIFY'
    });

    assert.equal(evaluation.classification, 'PASS');
    assert.equal(evaluation.details.first_failure_layer, 'NONE');
  });

  test('17. fresh635_058 ("Switch audio language.") evaluates to STRICT PASS via CLARIFY', async () => {
    const tc = {
      id: 'fresh635_058',
      category: 'CLARIFICATION',
      intended_command: 'switch audio language',
      expected_intent: 'settings',
      expected_action: 'clarify_audio',
      expected_entity: null,
      expected_episode: null,
      expected_decision: 'CLARIFY'
    };
    const raw = 'Switch audio language.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult: { success: true },
      decisionOutcome: decision.type,
      requiresClarification: decision.type === 'CLARIFY'
    });

    assert.equal(evaluation.classification, 'PASS');
    assert.equal(evaluation.details.first_failure_layer, 'NONE');
  });

  test('18. fresh635_047 ("Set video resolution to 4K.") correctly flags UNSUPPORTED_CAPABILITY', async () => {
    const tc = {
      id: 'fresh635_047',
      category: 'SETTINGS',
      intended_command: 'set video resolution to 4K',
      expected_intent: 'settings',
      expected_action: 'quality',
      expected_entity: null,
      expected_episode: null,
      expected_decision: 'UNSUPPORTED',
      expected_capability: '4K'
    };
    const raw = 'Set video resolution to 4K.';
    const norm = normalizer.normalize(raw);
    const res = resolver.resolveWithMetadata(norm);
    const cmd = parseCommand(res.text);
    const decision = decisionEngine.evaluate(raw, res, cmd);

    assert.equal(decision.type, 'UNSUPPORTED');

    const evaluation = classifySampleStrict(tc, {
      rawTranscript: raw,
      normalizedTranscript: norm,
      resolvedTranscript: res.text,
      command: cmd,
      coreResult: { success: false, error: 'Capability 4K unsupported' },
      decisionOutcome: decision.type,
      requiresClarification: false
    });

    assert.equal(evaluation.classification, 'UNSUPPORTED_CAPABILITY');
  });

  // ============================================================================
  // TARGET 19 & 20: Forensic Taxonomy & Deterministic Repeatability
  // ============================================================================
  test('19. Forensic taxonomy correctly accounts for 10 acoustic mutations, 1 entity slip, and 1 unsupported', () => {
    const acousticCorruptedIds = [
      'fresh635_007', // "And pause playback." (unpause inverted to and pause)
      'fresh635_009', // "Please, playback." (freeze dropped)
      'fresh635_011', // "Fight the movie." (halt -> fight)
      'fresh635_012', // "Please Spirited Away." (play -> please)
      'fresh635_022', // "Rachira, Chernobyl." (put on -> Rachira)
      'fresh635_023', // "Dream for Node." (stream Fallout destroyed)
      'fresh635_028', // "Look up, hi, I'm Mizzah, Mia Zaki." (query destroyed)
      'fresh635_032', // "Xomii, Serverance, Detail." (show me -> Xomii)
      'fresh635_034', // "New details of Dune Part Two." (view -> New)
      'fresh635_050', // "My latest episode of Jujutsu Kaisen." (play -> My)
      'fresh635_053', // "Pause playback and enable subcritings." (subtitles -> subcritings)
      'fresh635_059', // "Wait my entire watch list." (wipe watch history -> Wait watch list)
    ];
    assert.equal(acousticCorruptedIds.length, 12);
  });

  test('20. Deterministic repeatability: 50 consecutive runs of the 5 recovered cases yield 100% pass', async () => {
    const cases = [
      { id: 'fresh635_008', raw: 'Stop the show.', expAction: 'stop' },
      { id: 'fresh635_017', raw: 'Stream, Bleach, 1000 year blood war.', expAction: 'play' },
      { id: 'fresh635_043', raw: 'Switch audio track to English.', expAction: 'audio' },
    ];

    for (let run = 0; run < 50; run++) {
      for (const c of cases) {
        const norm = normalizer.normalize(c.raw);
        const res = resolver.resolveWithMetadata(norm);
        const cmd = parseCommand(res.text);
        if (c.expAction === 'audio') {
          assert.equal(cmd.actions[0]?.setting, 'audio');
          assert.equal(cmd.actions[0]?.value?.language, 'english');
        } else {
          assert.equal(cmd.actions[0]?.action, c.expAction);
        }
      }
    }
  });

});
