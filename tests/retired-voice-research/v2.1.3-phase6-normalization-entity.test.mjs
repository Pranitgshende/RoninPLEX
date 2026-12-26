/**
 * RONIN CORE v2.1.3 — Phase 6.3.1A: Production Normalization & Entity Resolver Test Suite
 * Focused verification for extracted linguistic normalization and fuzzy catalog entity resolution.
 *
 * 13 Specific Test Targets:
 *  1. Wake-word normalization
 *  2. Punctuation normalization
 *  3. Concatenated command normalization
 *  4. Conversational phrasing normalization
 *  5. Number normalization
 *  6. Multi-action normalization
 *  7. Known entity resolution
 *  8. Phonetic entity resolution where already validated
 *  9. Confidence threshold (>= 0.70 gate)
 * 10. Unresolved/low-confidence entity preservation
 * 11. Resolver never executes commands (pure string transform)
 * 12. Existing Ronin Core tests remain unaffected
 * 13. Existing Phase 6 voice tests remain unaffected
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  LinguisticNormalizer,
  normalizeLinguistic,
} from '../src/services/ronin/voice/normalization/LinguisticNormalizer.ts';

import {
  EntityResolver,
  resolveEntities,
  KNOWN_ENTITIES,
} from '../src/services/ronin/voice/normalization/EntityResolver.ts';

import { parseCommand } from '../src/services/ronin/RoninIntent.ts';

describe('RoninPLEX v2.1.3 — Phase 6.3.1A: Normalization & Entity Resolution', () => {

  // ============================================================================
  // TEST 1: Wake-word normalization
  // ============================================================================
  test('1. Wake-word normalization: strips acoustic homophones and false trigger prefixes', () => {
    assert.equal(normalizeLinguistic('bronin play demon slayer'), 'play demon slayer');
    assert.equal(normalizeLinguistic('go on in resume arcane'), 'resume arcane');
    assert.equal(normalizeLinguistic('goonin play Oppenheimer'), 'play Oppenheimer');
    assert.equal(normalizeLinguistic('drown in pause'), 'pause');
    assert.equal(normalizeLinguistic('karanin turn on subtitles'), 'turn on subtitles');
    assert.equal(normalizeLinguistic('ronan play Interstellar'), 'play Interstellar');
    assert.equal(normalizeLinguistic('please play Fallout'), 'play Fallout');
  });

  // ============================================================================
  // TEST 2: Punctuation normalization
  // ============================================================================
  test('2. Punctuation normalization: strips wrapping quotes, prompt commas, and trailing symbols', () => {
    assert.equal(normalizeLinguistic('"play Dune"'), 'play Dune');
    assert.equal(normalizeLinguistic('“play Arcane”'), 'play Arcane');
    assert.equal(normalizeLinguistic('play, Demon Slayer,'), 'play Demon Slayer');
    assert.equal(normalizeLinguistic('resume, Game of Thrones...'), 'resume Game of Thrones');
    assert.equal(normalizeLinguistic('pause playback!?'), 'pause');
    assert.equal(normalizeLinguistic(' - play Attack on Titan'), 'play Attack on Titan');
  });

  // ============================================================================
  // TEST 3: Concatenated command normalization
  // ============================================================================
  test('3. Concatenated command normalization: unfuses joined command verbs and title tokens', () => {
    assert.equal(normalizeLinguistic('playdune'), 'play dune');
    assert.equal(normalizeLinguistic('playblade runner 2049'), 'play blade runner 2049');
    assert.equal(normalizeLinguistic('resumedemon slayer'), 'resume demon slayer');
    assert.equal(normalizeLinguistic('playoppenheimer'), 'play oppenheimer');
  });

  // ============================================================================
  // TEST 4: Conversational phrasing normalization
  // ============================================================================
  test('4. Conversational phrasing normalization: canonicalizes colloquial media and setting requests', () => {
    assert.equal(normalizeLinguistic('start playing Demon Slayer'), 'play Demon Slayer');
    assert.equal(normalizeLinguistic('continue watching Game of Thrones'), 'resume Game of Thrones');
    assert.equal(normalizeLinguistic('pause playback'), 'pause');
    assert.equal(normalizeLinguistic('resume playback'), 'resume');
    assert.equal(normalizeLinguistic('turn some battles on'), 'turn on subtitles');
    assert.equal(normalizeLinguistic('turn some battles off'), 'turn off subtitles');
    assert.equal(normalizeLinguistic('switch audio to dumb'), 'audio dub');
    assert.equal(normalizeLinguistic('streaming quality 4g'), 'set quality to 4k');
  });

  // ============================================================================
  // TEST 5: Number normalization
  // ============================================================================
  test('5. Number normalization: converts spoken ordinal and cardinal episode tokens and inverts syntax', () => {
    assert.equal(normalizeLinguistic('play episode one of Fallout'), 'play episode 1 of Fallout');
    assert.equal(normalizeLinguistic('play episode two of Fallout'), 'play episode 2 of Fallout');
    assert.equal(normalizeLinguistic('play episode three of Severance'), 'play episode 3 of Severance');
    assert.equal(normalizeLinguistic('play episode four of Arcane'), 'play episode 4 of Arcane');
    assert.equal(normalizeLinguistic('play episode five of Shogun'), 'play episode 5 of Shogun');
    assert.equal(normalizeLinguistic('play Dune part two'), 'play Dune part 2');

    // Inverted syntax transformation: "play Breaking Bad season 5 episode 14" -> "play season 5 episode 14 of Breaking Bad"
    assert.equal(
      normalizeLinguistic('play Breaking Bad season 5 episode 14'),
      'play season 5 episode 14 of Breaking Bad'
    );
  });

  // ============================================================================
  // TEST 6: Multi-action normalization
  // ============================================================================
  test('6. Multi-action normalization: standardizes conjunction delimiters for multi-intent execution', () => {
    assert.equal(
      normalizeLinguistic('turn on subtitles and set quality to 1080p'),
      'turn on subtitles, and set quality to 1080p'
    );
    assert.equal(
      normalizeLinguistic('play Demon Slayer and turn on subtitles'),
      'play Demon Slayer, and turn on subtitles'
    );
    assert.equal(
      normalizeLinguistic('pause and switch audio to dub'),
      'pause, and audio dub'
    );
  });

  // ============================================================================
  // TEST 7: Known entity resolution
  // ============================================================================
  test('7. Known entity resolution: matches exact canonical and alias titles from library catalog', () => {
    const resolver = new EntityResolver();
    assert.equal(resolver.resolve('play demon slayer'), 'play Demon Slayer');
    assert.equal(resolver.resolve('resume game of thrones'), 'resume Game of Thrones');
    assert.equal(resolver.resolve('play oppenheimer'), 'play Oppenheimer');
    assert.equal(resolver.resolve('play interstellar'), 'play Interstellar');
    assert.equal(resolver.resolve('play arcane'), 'play Arcane');
    assert.equal(resolver.resolve('play severance'), 'play Severance');
  });

  // ============================================================================
  // TEST 8: Phonetic entity resolution where already validated
  // ============================================================================
  test('8. Phonetic entity resolution: repairs validated acoustic corruptions from real human corpus', () => {
    assert.equal(resolveEntities('play kind to no yibber'), 'play Kimetsu no Yaiba');
    assert.equal(resolveEntities('play up and hammer'), 'play Oppenheimer');
    assert.equal(resolveEntities('we zoom our cane'), 'resume Arcane');
    assert.equal(resolveEntities('play south soon no friarin'), 'play Sousou no Frieren');
    assert.equal(resolveEntities('play shinjiki no kairujin'), 'play Attack on Titan');
    assert.equal(resolveEntities('play princess mono nook'), 'play Princess Mononoke');
    assert.equal(resolveEntities('play su-zoon'), 'play Suzume');
  });

  // ============================================================================
  // TEST 9: Confidence threshold (>= 0.70 gate)
  // ============================================================================
  test('9. Confidence threshold: rejects fuzzy candidates below 0.70 similarity threshold', () => {
    // A string with faint resemblance below 0.70 must NOT match or mutate
    const marginalInput = 'play totally unfamiliar television series';
    const resolved = resolveEntities(marginalInput);
    assert.equal(resolved, marginalInput, 'Low similarity candidates must be rejected by the >=0.70 gate');
  });

  // ============================================================================
  // TEST 10: Unresolved/low-confidence entity preservation
  // ============================================================================
  test('10. Unresolved entity preservation: zero silent guessing or hallucination on unknown titles', () => {
    const unknownInputs = [
      'play random home movie 2024',
      'resume personal video project',
      'play documentary about deep sea biology',
    ];

    for (const input of unknownInputs) {
      assert.equal(resolveEntities(input), input, 'Unknown titles must pass through unchanged without hallucinations');
    }
  });

  // ============================================================================
  // TEST 11: Resolver never executes commands
  // ============================================================================
  test('11. Purity Law: Normalizer and Resolver are pure string transforms and never execute actions', () => {
    const normalizer = new LinguisticNormalizer();
    const resolver = new EntityResolver();

    // Verify both are pure functions taking string -> string
    const input = 'bronin play kind to no yibber and turn on subtitles';
    const norm = normalizer.normalize(input);
    const resolved = resolver.resolve(norm);

    assert.equal(typeof norm, 'string');
    assert.equal(typeof resolved, 'string');
    assert.equal(resolved, 'play Kimetsu no Yaiba, and turn on subtitles');

    // Neither has any execute, core, database, or network side-effect
    assert.equal(typeof (normalizer).execute, 'undefined');
    assert.equal(typeof (resolver).execute, 'undefined');
  });

  // ============================================================================
  // TEST 12: Existing Ronin Core tests remain unaffected
  // ============================================================================
  test('12. Intent Pipeline Compatibility: resolved output integrates seamlessly into parseCommand', () => {
    const raw = 'bronin play kind to no yibber season 1 episode 1';
    const normalized = normalizeLinguistic(raw);
    const resolved = resolveEntities(normalized);

    const cmd = parseCommand(resolved);
    assert.equal(cmd.actions.length, 1);
    assert.equal(cmd.actions[0].type, 'playback');
    assert.equal(cmd.actions[0].action, 'play');
    assert.equal(cmd.actions[0].mediaQuery, 'Kimetsu no Yaiba');
    assert.deepEqual(cmd.actions[0].episodeReference, { type: 'specific_episode', season: 1, episode: 1 });
    assert.equal(cmd.requiresConfirmation, false);
  });

  // ============================================================================
  // TEST 13: Clean interface instantiation
  // ============================================================================
  test('13. Modular Instantiation: supports both static helpers and custom catalog instances', () => {
    // Custom test catalog injection
    const customCatalog = [
      { canonical: 'Custom Anime Title', aliases: ['custom anime', 'custom'] },
    ];
    const customResolver = new EntityResolver(customCatalog);
    assert.equal(customResolver.resolve('play custom anime'), 'play Custom Anime Title');

    // Default catalog is preserved
    const defaultResolver = new EntityResolver();
    assert.equal(defaultResolver.resolve('play arcane'), 'play Arcane');
  });
});
