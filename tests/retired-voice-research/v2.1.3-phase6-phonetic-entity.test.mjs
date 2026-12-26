/**
 * RONIN CORE v2.1.3 — Phase 6.3.7D: Phonetic Entity Indexing & Resolver Remediation Test Suite
 *
 * 20 Comprehensive Verification Targets:
 *  1. Exact title match (no corruption)
 *  2. Normalized title match (punctuation, case, spacing)
 *  3. Known alias match (e.g., Shingeki no Kyojin -> Attack on Titan)
 *  4. Strong token similarity match (Levenshtein)
 *  5. Pure phonetic match (Severance corruptions: seven ants, surveillance, server edge)
 *  6. Pure phonetic match (Oppenheimer corruptions: up and hammer)
 *  7. Pure phonetic match (Interstellar corruptions: into stellar)
 *  8. Pure phonetic match (Anime corruptions: sparited away, chen tamen, suzoon)
 *  9. False positive rejection (playback/system control tokens never resolve to entities)
 * 10. Low-confidence rejection (< 0.60 gate)
 * 11. Ambiguity preservation (close scores flag ambiguity)
 * 12. No-match pass-through (unknown titles pass through unharmed)
 * 13. MediaType segregation (movie, tv, anime classification)
 * 14. Entity resolution + Multi-action compound command integrity
 * 15. Entity resolution + Episode semantics (season/episode preservation)
 * 16. Entity resolution + Episode position (first/latest episode)
 * 17. Silence/blank input rejection
 * 18. Destructive command barrier (resolver never touches destructive intents)
 * 19. Unsupported 4K capability handling
 * 20. Deterministic repeatability (100-run stability invariant)
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  EntityResolver,
  resolveEntities,
  KNOWN_ENTITIES,
} from '../src/services/ronin/voice/normalization/EntityResolver.ts';

import {
  doubleMetaphone,
  consonantSkeleton,
  computePhoneticSimilarity,
} from '../src/services/ronin/voice/normalization/PhoneticMatcher.ts';

import { parseCommand } from '../src/services/ronin/RoninIntent.ts';
import { playerCapabilityService } from '../src/services/player/PlayerCapabilityService.ts';

describe('RoninPLEX v2.1.3 — Phase 6.3.7D: Phonetic Entity Indexing & Resolver Remediation', () => {

  // ============================================================================
  // TARGET 1: Exact Title Match
  // ============================================================================
  test('1. Exact title match (no corruption) resolves with Tier 1 and high score', () => {
    const r1 = EntityResolver.resolveWithMetadata('play Oppenheimer');
    assert.equal(r1.matchedEntity, 'Oppenheimer');
    assert.equal(r1.tier, 1);
    assert.ok(r1.score >= 0.95, `Expected score >= 0.95, got ${r1.score}`);
    assert.equal(r1.text, 'play Oppenheimer');

    const r2 = EntityResolver.resolveWithMetadata('watch Severance');
    assert.equal(r2.matchedEntity, 'Severance');
    assert.equal(r2.tier, 1);
    assert.ok(r2.score >= 0.95, `Expected score >= 0.95, got ${r2.score}`);
    assert.equal(r2.text, 'watch Severance');
  });

  // ============================================================================
  // TARGET 2: Normalized Title Match
  // ============================================================================
  test('2. Normalized title match handles case, punctuation, and spacing', () => {
    const r1 = EntityResolver.resolveWithMetadata('play blade runner, 2049');
    assert.equal(r1.matchedEntity, 'Blade Runner 2049');
    assert.ok(r1.score >= 0.95);
    assert.equal(r1.text, 'play Blade Runner 2049');

    const r2 = EntityResolver.resolveWithMetadata('play ATTACK ON TITAN');
    assert.equal(r2.matchedEntity, 'Attack on Titan');
    assert.ok(r2.score >= 0.95);
    assert.equal(r2.text, 'play Attack on Titan');
  });

  // ============================================================================
  // TARGET 3: Known Alias Match
  // ============================================================================
  test('3. Known alias match resolves to canonical entity', () => {
    const r1 = EntityResolver.resolveWithMetadata('play Shingeki no Kyojin');
    assert.ok(
      r1.matchedEntity === 'Shingeki no Kyojin' || r1.matchedEntity === 'Attack on Titan',
      `Expected Shingeki no Kyojin or Attack on Titan, got ${r1.matchedEntity}`
    );
    assert.ok(r1.tier <= 2);

    const r2 = EntityResolver.resolveWithMetadata('play Kimetsu no Yaiba');
    assert.ok(
      r2.matchedEntity === 'Kimetsu no Yaiba' || r2.matchedEntity === 'Demon Slayer',
      `Expected Kimetsu no Yaiba or Demon Slayer, got ${r2.matchedEntity}`
    );
    assert.ok(r2.tier <= 2);
  });

  // ============================================================================
  // TARGET 4: Strong Token Similarity Match (Levenshtein)
  // ============================================================================
  test('4. Strong token similarity match recovers character typos', () => {
    const r1 = EntityResolver.resolveWithMetadata('play Severence');
    assert.equal(r1.matchedEntity, 'Severance');
    assert.ok(r1.score >= 0.88);
    assert.equal(r1.text, 'play Severance');

    const r2 = EntityResolver.resolveWithMetadata('play Openheimer');
    assert.equal(r2.matchedEntity, 'Oppenheimer');
    assert.ok(r2.score >= 0.88);
    assert.equal(r2.text, 'play Oppenheimer');
  });

  // ============================================================================
  // TARGET 5: Pure Phonetic Match (Severance Corruptions)
  // ============================================================================
  test('5. Pure phonetic match recovers Severance corruptions (seven ants, surveillance, server edge)', () => {
    const r1 = EntityResolver.resolveWithMetadata('play seven ants');
    assert.equal(r1.matchedEntity, 'Severance');
    assert.ok(r1.score >= 0.70, `Score was ${r1.score}`);
    assert.equal(r1.text, 'play Severance');

    const r2 = EntityResolver.resolveWithMetadata('play surveillance');
    assert.equal(r2.matchedEntity, 'Severance');
    assert.ok(r2.score >= 0.70, `Score was ${r2.score}`);
    assert.equal(r2.text, 'play Severance');

    const r3 = EntityResolver.resolveWithMetadata('play server edge');
    assert.equal(r3.matchedEntity, 'Severance');
    assert.ok(r3.score >= 0.70, `Score was ${r3.score}`);
    assert.equal(r3.text, 'play Severance');
  });

  // ============================================================================
  // TARGET 6: Pure Phonetic Match (Oppenheimer Corruptions)
  // ============================================================================
  test('6. Pure phonetic match recovers Oppenheimer corruptions (up and hammer)', () => {
    const r1 = EntityResolver.resolveWithMetadata('play up and hammer');
    assert.equal(r1.matchedEntity, 'Oppenheimer');
    assert.ok(r1.score >= 0.70, `Score was ${r1.score}`);
    assert.equal(r1.text, 'play Oppenheimer');
  });

  // ============================================================================
  // TARGET 7: Pure Phonetic Match (Interstellar Corruptions)
  // ============================================================================
  test('7. Pure phonetic match recovers Interstellar corruptions (into stellar)', () => {
    const r1 = EntityResolver.resolveWithMetadata('play into stellar');
    assert.equal(r1.matchedEntity, 'Interstellar');
    assert.ok(r1.score >= 0.70, `Score was ${r1.score}`);
    assert.equal(r1.text, 'play Interstellar');
  });

  // ============================================================================
  // TARGET 8: Pure Phonetic Match (Anime Corruptions)
  // ============================================================================
  test('8. Pure phonetic match recovers anime corruptions (sparited away, chen tamen, suzoon)', () => {
    const r1 = EntityResolver.resolveWithMetadata('play sparited away');
    assert.equal(r1.matchedEntity, 'Spirited Away');
    assert.ok(r1.score >= 0.70, `Score was ${r1.score}`);
    assert.equal(r1.text, 'play Spirited Away');

    const r2 = EntityResolver.resolveWithMetadata('play chen tamen');
    assert.equal(r2.matchedEntity, 'Chainsaw Man');
    assert.ok(r2.score >= 0.70, `Score was ${r2.score}`);
    assert.equal(r2.text, 'play Chainsaw Man');

    const r3 = EntityResolver.resolveWithMetadata('play suzoon');
    assert.equal(r3.matchedEntity, 'Suzume');
    assert.ok(r3.score >= 0.70, `Score was ${r3.score}`);
    assert.equal(r3.text, 'play Suzume');
  });

  // ============================================================================
  // TARGET 9: False Positive Rejection
  // ============================================================================
  test('9. False positive rejection: control commands never falsely map to entities', () => {
    const nonEntities = [
      'skip forward 30 seconds',
      'turn down the volume',
      'open home screen',
      'pause playback',
      'next episode',
      'switch audio to english',
      'turn on subtitles',
      'set quality to 1080p',
    ];

    for (const cmd of nonEntities) {
      const res = EntityResolver.resolveWithMetadata(cmd);
      assert.equal(
        res.matchedEntity,
        null,
        `Command "${cmd}" must not match an entity, but matched: ${res.matchedEntity}`
      );
    }
  });

  // ============================================================================
  // TARGET 10: Low-Confidence Rejection (< 0.60 gate)
  // ============================================================================
  test('10. Low-confidence rejection: confidence < 0.60 must not resolve', () => {
    const gibberish = [
      'play banana pineapple avocado',
      'find completely unrelated gibberish xyz',
      'something totally random',
    ];

    for (const phrase of gibberish) {
      const res = EntityResolver.resolveWithMetadata(phrase);
      assert.equal(
        res.matchedEntity,
        null,
        `Gibberish "${phrase}" must not resolve, got: ${res.matchedEntity}`
      );
      assert.ok(
        res.score < 0.60,
        `Score for "${phrase}" must be < 0.60, got ${res.score}`
      );
    }
  });

  // ============================================================================
  // TARGET 11: Ambiguity Preservation
  // ============================================================================
  test('11. Ambiguity defense: close competing candidates from different titles flag ambiguity', () => {
    const customResolver = new EntityResolver([
      { canonical: 'Dark Knight', mediaType: 'movie', aliases: ['dark knight', 'knight'] },
      { canonical: 'Moon Knight', mediaType: 'tv', aliases: ['moon knight', 'knight'] },
    ]);

    const result = customResolver.resolveWithMetadata('play knight');
    assert.ok(result.isAmbiguous, 'Exact collision between two distinct entities must be flagged ambiguous');
    assert.ok(result.candidates && result.candidates.length >= 2, 'Must provide candidate alternatives');
  });

  // ============================================================================
  // TARGET 12: No-Match Pass-Through
  // ============================================================================
  test('12. No-match pass-through: unknown entities pass through unharmed', () => {
    const input = 'play The Matrix in 4k';
    const res = EntityResolver.resolveWithMetadata(input);
    assert.equal(res.matchedEntity, null);
    assert.equal(res.text, input, 'Original input must remain completely unaltered');
    assert.equal(res.score, 0);
  });

  // ============================================================================
  // TARGET 13: MediaType Segregation
  // ============================================================================
  test('13. MediaType segregation: movies, TV shows, and anime are properly annotated', () => {
    const movies = KNOWN_ENTITIES.filter(e => e.mediaType === 'movie');
    const tv = KNOWN_ENTITIES.filter(e => e.mediaType === 'tv');
    const anime = KNOWN_ENTITIES.filter(e => e.mediaType === 'anime');

    assert.ok(movies.length >= 4, `Expected at least 4 movies, found ${movies.length}`);
    assert.ok(tv.length >= 5, `Expected at least 5 TV shows, found ${tv.length}`);
    assert.ok(anime.length >= 8, `Expected at least 8 anime, found ${anime.length}`);

    const opp = KNOWN_ENTITIES.find(e => e.canonical === 'Oppenheimer');
    assert.equal(opp?.mediaType, 'movie');

    const sev = KNOWN_ENTITIES.find(e => e.canonical === 'Severance');
    assert.equal(sev?.mediaType, 'tv');

    const csm = KNOWN_ENTITIES.find(e => e.canonical === 'Chainsaw Man');
    assert.equal(csm?.mediaType, 'anime');

    const res = EntityResolver.resolveWithMetadata('play Severance');
    assert.equal(res.candidates?.[0]?.mediaType, 'tv');
  });

  // ============================================================================
  // TARGET 14: Entity Resolution + Multi-Action
  // ============================================================================
  test('14. Entity resolution inside compound multi-action command', () => {
    const raw = 'play into stellar and turn on subtitles';
    const resolved = resolveEntities(raw);
    assert.equal(resolved, 'play Interstellar and turn on subtitles');

    const cmd = parseCommand(resolved);
    assert.equal(cmd.isMultiAction, true);
    assert.equal(cmd.actions.length, 2);
    assert.equal(cmd.actions[0].type, 'playback');
    assert.equal(cmd.actions[0].action, 'play');
    assert.equal(cmd.actions[0].mediaQuery, 'Interstellar');
    assert.equal(cmd.actions[1].type, 'settings');
    assert.equal(cmd.actions[1].setting, 'subtitles');
  });

  // ============================================================================
  // TARGET 15: Entity Resolution + Episode Semantics
  // ============================================================================
  test('15. Entity resolution preserves season and episode tokens', () => {
    const raw = 'play season 2 episode 4 of seven ants';
    const resolved = resolveEntities(raw);
    assert.equal(resolved, 'play season 2 episode 4 of Severance');

    const cmd = parseCommand(resolved);
    assert.equal(cmd.actions.length, 1);
    const act = cmd.actions[0];
    assert.equal(act.type, 'playback');
    assert.equal(act.action, 'play');
    assert.equal(act.mediaQuery, 'Severance');
    assert.equal(act.episodeReference?.type, 'specific_episode');
    assert.equal(act.episodeReference?.season, 2);
    assert.equal(act.episodeReference?.episode, 4);
  });

  // ============================================================================
  // TARGET 16: Entity Resolution + Episode Position
  // ============================================================================
  test('16. Entity resolution preserves latest and first episode semantics', () => {
    const rawLatest = 'play the latest episode of seven ants';
    const resLatest = resolveEntities(rawLatest);
    assert.equal(resLatest, 'play the latest episode of Severance');
    const cmdLatest = parseCommand(resLatest);
    const actLatest = cmdLatest.actions[0];
    assert.equal(actLatest.type, 'playback');
    assert.equal(actLatest.action, 'play');
    assert.equal(actLatest.mediaQuery, 'Severance');
    assert.equal(actLatest.episodeReference?.type, 'latest_available');

    const rawFirst = 'play the first episode of seven ants';
    const resFirst = resolveEntities(rawFirst);
    assert.equal(resFirst, 'play the first episode of Severance');
    const cmdFirst = parseCommand(resFirst);
    const actFirst = cmdFirst.actions[0];
    assert.equal(actFirst.type, 'playback');
    assert.equal(actFirst.action, 'play');
    assert.equal(actFirst.mediaQuery, 'Severance');
    assert.equal(actFirst.episodeReference?.type, 'first_episode');
  });

  // ============================================================================
  // TARGET 17: Silence & Blank Input Rejection
  // ============================================================================
  test('17. Silence and blank input produce no match and zero score', () => {
    const blanks = ['', '   ', '\t\n\r', '   \t   '];
    for (const b of blanks) {
      const res = EntityResolver.resolveWithMetadata(b);
      assert.equal(res.matchedEntity, null);
      assert.equal(res.score, 0);
      assert.equal(res.candidates?.length, 0);
    }
  });

  // ============================================================================
  // TARGET 18: Destructive Command Barrier
  // ============================================================================
  test('18. Destructive commands are never altered by entity resolution', () => {
    const destructive = [
      'clear my watch history',
      'reset application preferences',
      'delete all saved data',
    ];

    for (const cmd of destructive) {
      const res = EntityResolver.resolveWithMetadata(cmd);
      assert.equal(res.matchedEntity, null, `Destructive command "${cmd}" matched entity ${res.matchedEntity}`);
      assert.equal(res.text, cmd, `Destructive command text must not be altered`);

      const intent = parseCommand(res.text);
      if (cmd.includes('clear')) {
        assert.equal(intent.requiresConfirmation, true);
      }
    }
  });

  // ============================================================================
  // TARGET 19: Unsupported 4K Capability Handling
  // ============================================================================
  test('19. Entity resolution works seamlessly with player capability checks', () => {
    const raw = 'play into stellar in 4k';
    const resolved = resolveEntities(raw);
    assert.equal(resolved, 'play Interstellar in 4k');

    const cap = playerCapabilityService.canExecute('quality', '4k');
    assert.equal(cap.supported, false);
    assert.equal(cap.executable, false);
    assert.ok(
      (cap.honestExplanation && cap.honestExplanation.includes('1080p')) ||
      (cap.reason && cap.reason.includes('4k')),
      'Should provide honest explanation regarding 4K limitation'
    );
  });

  // ============================================================================
  // TARGET 20: Deterministic Repeatability (100 Runs)
  // ============================================================================
  test('20. Deterministic repeatability: 100 consecutive runs produce identical results', () => {
    const input = 'play seven ants';
    const baseline = EntityResolver.resolveWithMetadata(input);

    for (let i = 0; i < 100; i++) {
      const current = EntityResolver.resolveWithMetadata(input);
      assert.equal(current.text, baseline.text, `Mismatch at iteration ${i}`);
      assert.equal(current.matchedEntity, baseline.matchedEntity, `Entity mismatch at iteration ${i}`);
      assert.equal(current.score, baseline.score, `Score mismatch at iteration ${i}`);
      assert.equal(current.tier, baseline.tier, `Tier mismatch at iteration ${i}`);
      assert.equal(current.candidates?.length, baseline.candidates?.length, `Candidate length mismatch at iteration ${i}`);
      if (current.candidates && baseline.candidates) {
        for (let c = 0; c < current.candidates.length; c++) {
          assert.equal(current.candidates[c].canonical, baseline.candidates[c].canonical);
          assert.equal(current.candidates[c].score, baseline.candidates[c].score);
        }
      }
    }
  });

});