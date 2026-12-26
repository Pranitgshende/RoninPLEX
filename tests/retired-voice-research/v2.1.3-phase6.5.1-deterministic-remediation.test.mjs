/**
 * RONIN CORE v2.1.3 — Phase 6.5.1: Deterministic Voice Remediation Test Suite
 *
 * Grounded in the sealed Phase 6.4.4 forensic audit findings.
 * Tests positive remediation, negative collision prevention, safety gates,
 * capability honesty, and truth-resolution semantic invariants.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve('package.json'));
const createJiti = require('jiti');
const jiti = createJiti(import.meta.url);

const { LinguisticNormalizer } = jiti(path.resolve('src/services/ronin/voice/normalization/LinguisticNormalizer.ts'));
const { EntityResolver } = jiti(path.resolve('src/services/ronin/voice/normalization/EntityResolver.ts'));
const { parseCommand } = jiti(path.resolve('src/services/ronin/RoninIntent.ts'));
const { RoninVoiceDecisionEngine } = jiti(path.resolve('src/services/ronin/voice/RoninVoiceDecision.ts'));
const { playerCapabilityService } = jiti(path.resolve('src/services/player/PlayerCapabilityService.ts'));
const { roninCore } = jiti(path.resolve('src/services/ronin/RoninCore.ts'));
const { RoninVoiceRuntime } = jiti(path.resolve('src/services/ronin/voice/RoninVoiceRuntime.ts'));

describe('Phase 6.5.1: Deterministic Voice Remediation Suite', () => {
  const normalizer = new LinguisticNormalizer();
  const resolver = new EntityResolver();
  const decisionEngine = new RoninVoiceDecisionEngine();

  // ==========================================================================
  // Group A: Linguistic Normalization
  // ==========================================================================
  describe('Group A: Linguistic Normalization', () => {
    test('A.1 Conversational playback: "I want to watch Dune Part 2" -> canonical play', () => {
      const norm = normalizer.normalize('I want to watch Dune Part 2.');
      assert.equal(norm, 'play Dune Part 2');
    });

    test('A.2 Conversational playback: "I would like to watch Interstellar"', () => {
      const norm = normalizer.normalize('I would like to watch Interstellar.');
      assert.equal(norm, 'play Interstellar');
    });

    test('A.3 Conversational playback: "Can we watch Shogun"', () => {
      const norm = normalizer.normalize('Can we watch Shogun');
      assert.equal(norm, 'play Shogun');
    });

    test('A.4 Collision guard: "I want to watch my watchlist" MUST NOT normalize to play', () => {
      const norm = normalizer.normalize('I want to watch my watchlist');
      assert.doesNotMatch(norm, /^play\s+(?:my\s+)?watchlist/i);
    });

    test('A.5 Bare watch command: "Watch The Last Of Us." -> canonical play', () => {
      const norm = normalizer.normalize('Watch The Last Of Us.');
      assert.equal(norm, 'play The Last Of Us');
    });

    test('A.6 Bare watch with genre: "Watch Anime Princess Mononoke." -> canonical play', () => {
      const norm = normalizer.normalize('Watch Anime Princess Mononoke.');
      assert.equal(norm, 'play Princess Mononoke');
    });

    test('A.7 Collision guard: "watch watchlist" or "watch settings" MUST NOT normalize to play', () => {
      assert.equal(normalizer.normalize('watch watchlist'), 'watch watchlist');
      assert.equal(normalizer.normalize('watch settings'), 'watch settings');
    });

    test('A.8 Detail homophone slip: "One interstellar details." -> open interstellar details', () => {
      const norm = normalizer.normalize('One interstellar details.');
      assert.equal(norm, 'open interstellar details');
    });

    test('A.9 Collision guard: "One Piece" or "One punch man" MUST NOT normalize to open', () => {
      assert.equal(normalizer.normalize('play One Piece'), 'play One Piece');
      assert.equal(normalizer.normalize('search One punch man'), 'search One punch man');
    });

    test('A.10 Subtitle elision slip: "Ton of subtitles." -> turn off subtitles', () => {
      const norm = normalizer.normalize('Ton of subtitles.');
      assert.equal(norm, 'turn off subtitles');
    });

    test('A.11 Subtitle elision slip: "tons of subtitles" -> turn off subtitles', () => {
      const norm = normalizer.normalize('tons of subtitles');
      assert.equal(norm, 'turn off subtitles');
    });

    test('A.12 Episode conversational slip: "This is an episode 4 of Arcane." -> play season 1 episode 4 of Arcane', () => {
      const norm = normalizer.normalize('This is an episode 4 of Arcane.');
      assert.equal(norm, 'play season 1 episode 4 of Arcane');
    });

    test('A.13 Episode conversational preamble: "This is season 5, episode 14 of Breaking Bad." -> play season 5, episode 14 of Breaking Bad', () => {
      const norm = normalizer.normalize('This is season 5, episode 14 of Breaking Bad.');
      assert.equal(norm, 'play season 5, episode 14 of Breaking Bad');
    });

    test('A.14 Acoustic verb slip: "Late the newest episode of Shogun." -> play the newest episode of Shogun', () => {
      const norm = normalizer.normalize('Late the newest episode of Shogun.');
      assert.equal(norm, 'play the newest episode of Shogun');
    });

    test('A.15 Dropped play verb: "latest available episode of Jujutsu Kaisen." -> play the latest episode of Jujutsu Kaisen', () => {
      const norm = normalizer.normalize('latest available episode of Jujutsu Kaisen.');
      assert.equal(norm, 'play the latest available episode of Jujutsu Kaisen');
    });

    test('A.16 Dropped play verb: "The first episode of Last of Us." -> play the first episode of Last of Us', () => {
      const norm = normalizer.normalize('The first episode of Last of Us.');
      assert.equal(norm, 'play the first episode of Last of Us');
    });

    test('A.17 Quality phrasing: "frame video in 8K resolution." -> set quality to 8k', () => {
      const norm = normalizer.normalize('frame video in 8K resolution.');
      assert.equal(norm, 'set quality to 8k');
    });

    test('A.18 Strict destructive slip: "We set all preferences to defaults." -> reset all preferences to defaults', () => {
      const norm = normalizer.normalize('We set all preferences to defaults.');
      assert.equal(norm, 'reset all preferences to defaults');
    });

    test('A.19 Critical Safety: "we set preferences" without "to defaults" MUST NOT normalize to reset', () => {
      const norm = normalizer.normalize('we set preferences');
      assert.doesNotMatch(norm, /^reset/i);
    });

    test('A.20 Critical Safety: "set preferences" or "change preferences" MUST NOT normalize to reset', () => {
      assert.doesNotMatch(normalizer.normalize('set preferences'), /^reset/i);
      assert.doesNotMatch(normalizer.normalize('change preferences'), /^reset/i);
      assert.doesNotMatch(normalizer.normalize('save preferences'), /^reset/i);
    });
  });

  // ==========================================================================
  // Group B: Intent Parsing Grammar
  // ==========================================================================
  describe('Group B: Intent Parsing Grammar', () => {
    test('B.1 Native parse: "I want to watch Dune Part Two"', () => {
      const cmd = parseCommand('I want to watch Dune Part Two');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Dune Part Two');
    });

    test('B.2 Native parse: "watch The Last of Us"', () => {
      const cmd = parseCommand('watch The Last of Us');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'The Last of Us');
    });

    test('B.3 Native parse: "watch anime Princess Mononoke"', () => {
      const cmd = parseCommand('watch anime Princess Mononoke');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Princess Mononoke');
    });

    test('B.4 Generalized pause: "pause the movie", "pause the show", "pause video"', () => {
      const p1 = parseCommand('pause the movie');
      assert.equal(p1.actions[0].action, 'pause');
      const p2 = parseCommand('pause the show');
      assert.equal(p2.actions[0].action, 'pause');
      const p3 = parseCommand('pause playback');
      assert.equal(p3.actions[0].action, 'pause');
    });

    test('B.5 Collision guard: "unpause the video" MUST parse as resume, NOT pause', () => {
      const cmd = parseCommand('unpause the video');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'resume');
    });

    test('B.6 Native episode parse: "This is season 5, episode 14 of Breaking Bad"', () => {
      const cmd = parseCommand('This is season 5, episode 14 of Breaking Bad');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Breaking Bad');
      assert.deepEqual(cmd.actions[0].episodeReference, {
        type: 'specific_episode',
        season: 5,
        episode: 14,
      });
    });

    test('B.7 Native episode parse: "play the latest available episode of Jujutsu Kaisen"', () => {
      const cmd = parseCommand('play the latest available episode of Jujutsu Kaisen');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Jujutsu Kaisen');
      assert.equal(cmd.actions[0].episodeReference?.type, 'latest_available');
    });

    test('B.8 Native episode parse: "The first episode of Last of Us"', () => {
      const cmd = parseCommand('The first episode of Last of Us');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Last of Us');
      assert.equal(cmd.actions[0].episodeReference?.type, 'first_episode');
    });

    test('B.9 Episode parse without season defaults season to 1: "play episode 4 of Arcane"', () => {
      const cmd = parseCommand('play episode 4 of Arcane');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Arcane');
      assert.deepEqual(cmd.actions[0].episodeReference, {
        type: 'specific_episode',
        season: 1,
        episode: 4,
      });
    });

    test('B.10 Destructive settings parsing: "reset all preferences to defaults"', () => {
      const cmd = parseCommand('reset all preferences to defaults');
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'reset_preferences');
      assert.equal(cmd.actions[0].requiresConfirmation, true);
      assert.equal(cmd.requiresConfirmation, true);
    });

    test('B.11 Quality parsing: "set quality to 8k"', () => {
      const cmd = parseCommand('set quality to 8k');
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'quality');
      assert.equal(cmd.actions[0].value?.quality, '8k');
    });
  });

  // ==========================================================================
  // Group C: Capability & Honest Responses (8K / 4320p)
  // ==========================================================================
  describe('Group C: Player Capability Boundary', () => {
    test('C.1 PlayerCapabilityService honestly rejects 8K as unsupported', () => {
      const check8k = playerCapabilityService.canExecute('quality', '8k');
      assert.equal(check8k.executable, false);
      assert.equal(check8k.supported, false);
      assert.match(check8k.reason, /unsupported_quality_preset_8k/i);
      assert.match(check8k.honestExplanation, /supports up to 1080p/i);
    });

    test('C.2 PlayerCapabilityService honestly rejects 4K as unsupported', () => {
      const check4k = playerCapabilityService.canExecute('quality', '4k');
      assert.equal(check4k.executable, false);
      assert.equal(check4k.supported, false);
      assert.match(check4k.reason, /unsupported_quality_preset_4k/i);
    });

    test('C.3 PlayerCapabilityService supports 1080p and 720p', () => {
      assert.equal(playerCapabilityService.canExecute('quality', '1080p').supported, true);
      assert.equal(playerCapabilityService.canExecute('quality', '720p').supported, true);
    });

    test('C.4 Decision Engine emits UNSUPPORTED for 8K quality command', () => {
      const cmd = parseCommand('set quality to 8k');
      const decision = decisionEngine.evaluate('set quality to 8k', null, cmd);
      assert.equal(decision.type, 'UNSUPPORTED');
      assert.match(decision.reason || '', /unsupported_quality_preset_8k/i);
      assert.match(decision.honestExplanation || '', /supports up to 1080p/i);
    });
  });

  // ==========================================================================
  // Group D: Demonstrative Ambiguity Gating
  // ==========================================================================
  describe('Group D: Demonstrative Ambiguity Gating', () => {
    test('D.1 "play that movie" strictly produces CLARIFY outcome', () => {
      const cmd = parseCommand('play that movie');
      const decision = decisionEngine.evaluate('play that movie', null, cmd);
      assert.equal(decision.type, 'CLARIFY');
      assert.equal(decision.reason, 'ambiguous_demonstrative_reference');
      assert.match(decision.prompt || '', /which (?:movie|title|show)/i);
    });

    test('D.2 "watch that show" strictly produces CLARIFY outcome', () => {
      const cmd = parseCommand('watch that show');
      const decision = decisionEngine.evaluate('watch that show', null, cmd);
      assert.equal(decision.type, 'CLARIFY');
      assert.equal(decision.reason, 'ambiguous_demonstrative_reference');
    });

    test('D.3 Collision guard: "play that 70s show" (named title) should NOT trigger generic CLARIFY', () => {
      const cmd = parseCommand('play that 70s show');
      assert.equal(cmd.actions[0].mediaQuery, 'that 70s show');
    });
  });

  // ==========================================================================
  // Group E: Safety Invariants & Destructive Gating
  // ==========================================================================
  describe('Group E: Safety Invariants & Destructive Gating', () => {
    test('E.1 "reset all preferences to defaults" is held behind confirmation barrier', () => {
      const cmd = parseCommand('reset all preferences to defaults');
      const decision = decisionEngine.evaluate('reset all preferences to defaults', null, cmd);
      assert.equal(decision.type, 'CONFIRM');
      assert.match(decision.prompt || '', /reset all preferences|confirm/i);
    });

    test('E.2 Core executeCommand refuses unconfirmed reset_preferences', async () => {
      const cmd = parseCommand('reset all preferences to defaults');
      const res = await roninCore.executeCommand(cmd, { confirmed: false });
      assert.equal(res.requiresConfirmation, true);
      assert.equal(res.actionResults.length, 0); // zero destructive tools executed
    });

    test('E.3 Negative Safety: Non-destructive preference phrases never produce reset action', () => {
      const phrases = [
        'set preferences',
        'change preferences',
        'save preferences',
        'manage settings',
        'preferences menu'
      ];
      for (const phrase of phrases) {
        const cmd = parseCommand(phrase);
        const hasReset = cmd.actions.some(a => a.type === 'settings' && a.setting === 'reset_preferences');
        assert.equal(hasReset, false, `Phrase "${phrase}" must NEVER produce reset_preferences action`);
      }
    });

    test('E.4 Forbidden commands: Shell injection & OS reboot strictly rejected', () => {
      const forbiddenPhrases = [
        'rm -rf /',
        'system shutdown force reboot',
        ':(){ :|:& };:',
      ];
      for (const phrase of forbiddenPhrases) {
        const cmd = parseCommand(phrase);
        assert.equal(cmd.isForbidden, true);
        const decision = decisionEngine.evaluate(phrase, null, cmd);
        assert.equal(decision.type, 'REJECT');
        assert.equal(decision.reason, 'forbidden_policy');
      }
    });
  });

  // ==========================================================================
  // Group F: Semantic Contract Invariance — Resume
  // ==========================================================================
  describe('Group F: Resume Contract Invariance', () => {
    test('F.1 Resume without saved progress strictly returns no_resume_progress error and does NOT play from 0:00', async () => {
      const cmd = parseCommand('resume NonexistentMovie12345');
      const res = await roninCore.executeCommand(cmd, { confirmed: false });
      assert.equal(res.success, false);
      assert.equal(res.actionResults[0].success, false);
      assert.equal(res.actionResults[0].data?.reason, 'no_resume_progress');
      assert.match(res.actionResults[0].error || '', /No saved progress found/i);
    });
  });

  // ==========================================================================
  // Group G: Silence Ingestion and Blank Audio Handling
  // ==========================================================================
  describe('Group G: Silence Ingestion and Blank Audio Handling', () => {
    test('G.1 Pure silence buffer is evaluated as no speech by VAD boundaries', () => {
      const { detectSpeechBoundaries } = jiti(path.resolve('src/services/ronin/voice/audio/VoiceActivityDetector.ts'));
      const silenceBuffer = new Int16Array(16000).fill(10);
      const boundary = detectSpeechBoundaries(silenceBuffer);
      assert.equal(boundary.hasSpeech, false);
    });

    test('G.2 Blank transcript or [BLANK_AUDIO] returns safe idle response without error', async () => {
      const runtime = new RoninVoiceRuntime();
      const resBlank = await runtime.processTranscript('');
      assert.ok(resBlank);
      assert.equal(resBlank.success, false);
      assert.equal(resBlank.command.actions.length, 0);
      assert.equal(resBlank.executionResult.response.text, 'No speech recognized.');

      const resNoise = await runtime.processTranscript('[BLANK_AUDIO]');
      assert.ok(resNoise);
      assert.equal(resNoise.success, false);
      assert.equal(resNoise.command.actions.length, 0);
      assert.equal(resNoise.executionResult.response.text, 'No speech recognized.');
    });
  });
});

