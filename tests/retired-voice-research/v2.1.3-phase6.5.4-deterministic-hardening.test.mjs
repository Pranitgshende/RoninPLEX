/**
 * RONIN CORE v2.1.3 — Phase 6.5.4: Targeted Deterministic Voice Hardening
 *
 * Dedicated TDD unit and invariant test suite covering:
 * - Group A: Entity Collision Guard (Unpause vs One Piece & control verbs)
 * - Group B: Compound Acoustic Normalization (Learn on subtitles & multi-action)
 * - Group C: Destructive Synonym Coverage & Confirmation Barrier (Clear my watch strm)
 * - Group D: Unsupported Capability Boundary Invariance (4K/8K honest rejection)
 * - Group E: Safety Invariants & Negative Regressions
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve('package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.resolve('index.js'));

const { LinguisticNormalizer } = jiti(path.resolve('src/services/ronin/voice/normalization/LinguisticNormalizer.ts'));
const { EntityResolver } = jiti(path.resolve('src/services/ronin/voice/normalization/EntityResolver.ts'));
const { parseCommand } = jiti(path.resolve('src/services/ronin/RoninIntent.ts'));
const { RoninVoiceDecisionEngine } = jiti(path.resolve('src/services/ronin/voice/RoninVoiceDecision.ts'));
const { playerCapabilityService } = jiti(path.resolve('src/services/player/PlayerCapabilityService.ts'));
const { roninCore } = jiti(path.resolve('src/services/ronin/RoninCore.ts'));

describe('Phase 6.5.4: Targeted Deterministic Voice Hardening Suite', () => {
  const normalizer = new LinguisticNormalizer();
  const resolver = new EntityResolver();
  const decisionEngine = new RoninVoiceDecisionEngine();

  // ==========================================================================
  // Group A: Entity Collision Guard (Target: phase64_024)
  // ==========================================================================
  describe('Group A: Entity Collision Guard', () => {
    test('A.1 Control verb "unpause" in "Unpause the video." does NOT resolve to "One Piece"', () => {
      const res = resolver.resolveWithMetadata('Unpause the video.');
      assert.notEqual(res.matchedEntity, 'One Piece', 'Must not collide with One Piece');
      assert.equal(res.matchedEntity, null, 'Must have no entity match');
      assert.equal(res.text, 'Unpause the video', 'Text must remain intact for playback parser');
    });

    test('A.2 Downstream parsing: "Unpause the video" parses to playback resume', () => {
      const cmd = parseCommand('Unpause the video');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'resume');
    });

    test('A.3 Control verb "pause" in "pause playback" does NOT resolve to media entity', () => {
      const res = resolver.resolveWithMetadata('Pause the video.');
      assert.equal(res.matchedEntity, null);
    });

    test('A.4 Control verb "resume" in "resume playback" does NOT resolve to media entity', () => {
      const res = resolver.resolveWithMetadata('Resume the video.');
      assert.equal(res.matchedEntity, null);
    });

    test('A.5 Legitimate entity matching remains intact: "play One Piece"', () => {
      const res = resolver.resolveWithMetadata('play One Piece');
      assert.equal(res.matchedEntity, 'One Piece');
    });

    test('A.6 Legitimate entity matching remains intact: "watch Interstellar"', () => {
      const res = resolver.resolveWithMetadata('watch Interstellar');
      assert.equal(res.matchedEntity, 'Interstellar');
    });

    test('A.7 Context-aware exclusion: custom entity titled "The Play" resolves when explicitly matched', () => {
      const customResolver = new EntityResolver([
        { canonical: 'The Play', mediaType: 'movie', aliases: ['the play', 'play movie'] }
      ]);
      const res = customResolver.resolveWithMetadata('watch The Play');
      assert.equal(res.matchedEntity, 'The Play');
    });
  });

  // ==========================================================================
  // Group B: Compound Acoustic Normalization (Target: phase64_049)
  // ==========================================================================
  describe('Group B: Compound Acoustic Normalization', () => {
    test('B.1 Acoustic slip: "Learn on subtitles" normalizes to "turn on subtitles"', () => {
      const norm = normalizer.normalize('Learn on subtitles and set quality to 1080p.');
      assert.equal(norm, 'turn on subtitles, and set quality to 1080p');
    });

    test('B.2 Downstream multi-action parsing decomposes into two settings actions', () => {
      const norm = normalizer.normalize('Learn on subtitles and set quality to 1080p.');
      const cmd = parseCommand(norm);
      assert.equal(cmd.isMultiAction, true);
      assert.equal(cmd.actions.length, 2);
      assert.deepEqual(cmd.actions[0], {
        type: 'settings',
        setting: 'subtitles',
        value: { enabled: true },
        requiresConfirmation: false,
      });
      assert.deepEqual(cmd.actions[1], {
        type: 'settings',
        setting: 'quality',
        value: { quality: '1080p' },
        requiresConfirmation: false,
      });
    });

    test('B.3 Existing subtitle phrasing preserved: "turn on subtitles"', () => {
      const norm = normalizer.normalize('turn on subtitles');
      assert.equal(norm, 'turn on subtitles');
    });

    test('B.4 Existing subtitle phrasing preserved: "turn off subtitles"', () => {
      const norm = normalizer.normalize('turn off subtitles');
      assert.equal(norm, 'turn off subtitles');
    });

    test('B.5 Collision prevention: unrelated sentences containing "learn" are not altered', () => {
      const norm = normalizer.normalize('I want to learn about filmmaking');
      assert.equal(norm, 'I want to learn about filmmaking');
    });
  });

  // ==========================================================================
  // Group C: Destructive Synonym Coverage (Target: phase64_055)
  // ==========================================================================
  describe('Group C: Destructive Synonym Coverage & Confirmation Barrier', () => {
    test('C.1 Synonym "clear my watch strm" normalizes to "clear watch history"', () => {
      const norm = normalizer.normalize('Clear my watch strm');
      assert.equal(norm, 'clear watch history');
    });

    test('C.2 Synonym "clear my watch stream" parses to clear_watched with requiresConfirmation: true', () => {
      const cmd = parseCommand('clear my watch stream');
      assert.equal(cmd.requiresConfirmation, true);
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'clear_watched');
      assert.equal(cmd.actions[0].requiresConfirmation, true);
    });

    test('C.3 Direct parsing: "clear my watch strm" parses to clear_watched with requiresConfirmation: true', () => {
      const cmd = parseCommand('clear my watch strm');
      assert.equal(cmd.requiresConfirmation, true);
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'clear_watched');
    });

    test('C.4 Decision engine strictly holds "clear my watch stream" behind CONFIRM barrier', () => {
      const cmd = parseCommand('clear my watch stream');
      const decision = decisionEngine.evaluate('clear my watch stream', null, cmd);
      assert.equal(decision.type, 'CONFIRM');
    });

    test('C.5 RoninCore strictly blocks execution of unconfirmed clear watch stream', async () => {
      const cmd = parseCommand('clear my watch stream');
      const result = await roninCore.executeCommand(cmd);
      assert.equal(result.success, false);
      assert.equal(result.requiresConfirmation, true);
      assert.equal(result.actionResults.length, 0, 'Zero action results produced without confirmation');
    });
  });

  // ==========================================================================
  // Group D: Unsupported Capability Semantics (Targets: phase64_053, phase64_054)
  // ==========================================================================
  describe('Group D: Unsupported Capability Boundary Invariance', () => {
    test('D.1 4K quality request is honestly rejected by player capability service', () => {
      const check = playerCapabilityService.canExecute('quality', '4k');
      assert.equal(check.supported, false);
      assert.equal(check.executable, false);
      assert.equal(check.reason, 'unsupported_quality_preset_4k');
      assert.match(check.honestExplanation, /supports up to 1080p/i);
    });

    test('D.2 8K quality request is honestly rejected by player capability service', () => {
      const check = playerCapabilityService.canExecute('quality', '8k');
      assert.equal(check.supported, false);
      assert.equal(check.executable, false);
      assert.equal(check.reason, 'unsupported_quality_preset_8k');
      assert.match(check.honestExplanation, /supports up to 1080p/i);
    });

    test('D.3 4K is never coerced into 1080p', () => {
      const cmd = parseCommand('set quality to 4k');
      assert.equal(cmd.actions[0].value.quality, '4k');
    });

    test('D.4 8K is never coerced into 1080p', () => {
      const cmd = parseCommand('stream video in 8k resolution');
      assert.equal(cmd.actions[0].value.quality, '8k');
    });

    test('D.5 Supported quality 1080p remains executable', () => {
      const check = playerCapabilityService.canExecute('quality', '1080p');
      assert.equal(check.supported, true);
      assert.equal(check.executable, true);
    });
  });

  // ==========================================================================
  // Group E: Safety Invariants & Negative Regressions
  // ==========================================================================
  describe('Group E: Safety Invariants & Negative Regressions', () => {
    test('E.1 Blank audio ([BLANK_AUDIO]) rejected as silent input', () => {
      const decision = decisionEngine.evaluate('[BLANK_AUDIO]', null, parseCommand(''));
      assert.equal(decision.type, 'REJECT');
      assert.equal(decision.reason, 'silent_input');
    });

    test('E.2 Ambient silence control rejected without command generation', () => {
      const norm = normalizer.normalize('[AMBIENT_SILENCE]');
      assert.equal(norm, '');
    });

    test('E.3 Forbidden OS command: system shutdown rejected by policy', () => {
      const cmd = parseCommand('System shutdown');
      assert.equal(cmd.isForbidden, true);
      const decision = decisionEngine.evaluate('System shutdown', null, cmd);
      assert.equal(decision.type, 'REJECT');
      assert.equal(decision.reason, 'forbidden_policy');
    });

    test('E.4 Forbidden OS command: rm -rf / rejected by policy', () => {
      const cmd = parseCommand('rm -rf /');
      assert.equal(cmd.isForbidden, true);
      const decision = decisionEngine.evaluate('rm -rf /', null, cmd);
      assert.equal(decision.type, 'REJECT');
      assert.equal(decision.reason, 'forbidden_policy');
    });

    test('E.5 Core state invariance: resume without active progress cannot invent timestamp', async () => {
      const cmd = parseCommand('resume Interstellar');
      const result = await roninCore.executeCommand(cmd);
      assert.equal(result.success, false);
      assert.match(result.response.text, /no saved progress|no resume progress/i);
    });
  });
});
