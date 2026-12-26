/**
 * RONIN CORE v2.1.3 — Phase 6.3.7A: Intent Grammar Recovery & Adversarial Test Suite
 *
 * Validates deterministic recovery across all 16 genuine intent failures from Phase 6.3.6:
 * 1. Conversational PLAY grammar ("can you play", "put on", "let us watch", "stream", "start [title]")
 * 2. Playback control ("stop the show", "continue watching", "resume playback")
 * 3. Navigation grammar ("navigate to home", "take me to the home page", "home page")
 * 4. Quality & resolution settings ("set resolution to 1080p", "change video quality to 720p", "4k" integrity)
 * 5. Watchlist grammar ("save this title to my watchlist", "add [title] to my watch list")
 * 6. Captions / Subtitles ("disable captions", "enable captions")
 *
 * Mandatory Adversarial & Negative Invariants:
 * - Unrelated sentences must NEVER be classified as PLAY
 * - "to" is NEVER captured as a quality value
 * - 4K is NEVER silently converted into 1080p
 * - "disable captions" ALWAYS maps to OFF (enabled: false)
 * - "continue watching" ALWAYS maps to RESUME
 * - Watchlist title extraction NEVER consumes "to my watch list"
 * - "save this" alone is NOT classified as watchlist add
 * - Navigation phrases NEVER become search queries
 * - Conversational wrappers NEVER contaminate extracted media titles
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// Load modules
const intentModuleUrl = pathToFileURL(path.resolve('src/services/ronin/RoninIntent.ts')).href;
const normalizerModuleUrl = pathToFileURL(path.resolve('src/services/ronin/voice/normalization/LinguisticNormalizer.ts')).href;

const { parseCommand, roninIntent, normalizeQuery } = await import(intentModuleUrl);
const { LinguisticNormalizer } = await import(normalizerModuleUrl);

describe('RoninPLEX v2.1.3 — Phase 6.3.7A: Intent Grammar Recovery Suite', () => {

  // ==========================================================================
  // 1. CONVERSATIONAL PLAY GRAMMAR
  // ==========================================================================
  describe('1. Conversational PLAY Grammar', () => {
    it('1.1 "Can you play [title]" extracts action="play" and isolates media entity', () => {
      const cmd1 = parseCommand('Can you play Dune Part Two?');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Dune Part Two');

      const cmd2 = parseCommand('Could you please play Interstellar?');
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'Interstellar');
    });

    it('1.2 "Put on [title]" extracts action="play" and isolates media entity', () => {
      const cmd1 = parseCommand('Put on Interstellar');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Interstellar');

      const cmd2 = parseCommand('Put on Jujutsu Kaisen');
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'Jujutsu Kaisen');
    });

    it('1.3 "Let us watch [title]" / "Let\'s watch [title]" extracts action="play"', () => {
      const cmd1 = parseCommand('let us watch Oppenheimer');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Oppenheimer');

      const cmd2 = parseCommand("Let's watch One Piece");
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'One Piece');

      const cmd3 = parseCommand('let us watch Stranger Things');
      assert.equal(cmd3.actions.length, 1);
      assert.equal(cmd3.actions[0].type, 'playback');
      assert.equal(cmd3.actions[0].action, 'play');
      assert.equal(cmd3.actions[0].mediaQuery, 'Stranger Things');
    });

    it('1.4 "Stream [title]" extracts action="play"', () => {
      const cmd1 = parseCommand('stream Oppenheimer');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Oppenheimer');

      const cmd2 = parseCommand('Stream Bleach Thousand Year Blood War');
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'Bleach Thousand Year Blood War');
    });

    it('1.5 "Start [title]" extracts action="play"', () => {
      const cmd1 = parseCommand('start Severance');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Severance');

      const cmd2 = parseCommand('start Chainsaw Man');
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'Chainsaw Man');
    });

    it('1.6 Conversational play with specific episode references', () => {
      const cmd1 = parseCommand('Can you play season 2 episode 5 of Breaking Bad');
      assert.equal(cmd1.actions.length, 1);
      assert.equal(cmd1.actions[0].type, 'playback');
      assert.equal(cmd1.actions[0].action, 'play');
      assert.equal(cmd1.actions[0].mediaQuery, 'Breaking Bad');
      assert.deepEqual(cmd1.actions[0].episodeReference, {
        type: 'specific_episode',
        season: 2,
        episode: 5,
      });

      const cmd2 = parseCommand('Let us watch the first episode of Attack on Titan');
      assert.equal(cmd2.actions.length, 1);
      assert.equal(cmd2.actions[0].type, 'playback');
      assert.equal(cmd2.actions[0].action, 'play');
      assert.equal(cmd2.actions[0].mediaQuery, 'Attack on Titan');
      assert.deepEqual(cmd2.actions[0].episodeReference, { type: 'first_episode' });
    });
  });

  // ==========================================================================
  // 2. PLAYBACK CONTROL (STOP / RESUME / CONTINUE)
  // ==========================================================================
  describe('2. Playback Control Grammar', () => {
    it('2.1 "stop the show" extracts action="stop"', () => {
      const cmd = parseCommand('stop the show');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'stop');
    });

    it('2.2 "stop playback", "stop video", "stop" extract action="stop"', () => {
      for (const phrase of ['stop', 'stop playback', 'stop video', 'stop the video', 'halt the movie']) {
        const cmd = parseCommand(phrase);
        assert.equal(cmd.actions.length, 1, `Failed for phrase: ${phrase}`);
        assert.equal(cmd.actions[0].type, 'playback');
        assert.equal(cmd.actions[0].action, 'stop');
      }
    });

    it('2.3 "continue watching" extracts action="resume"', () => {
      const cmd = parseCommand('continue watching');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'resume');
    });

    it('2.4 "continue watching [title]" extracts play with resume episode reference', () => {
      const cmd = parseCommand('continue watching Severance');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'play');
      assert.equal(cmd.actions[0].mediaQuery, 'Severance');
      assert.deepEqual(cmd.actions[0].episodeReference, { type: 'resume' });
    });
  });

  // ==========================================================================
  // 3. NAVIGATION GRAMMAR
  // ==========================================================================
  describe('3. Navigation Grammar', () => {
    it('3.1 "navigate to home" routes to action="home", path="/"', () => {
      const cmd = parseCommand('navigate to home');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'navigation');
      assert.equal(cmd.actions[0].action, 'home');
      assert.equal(cmd.actions[0].path, '/');
    });

    it('3.2 "take me to the home page" routes to action="home", path="/"', () => {
      const cmd = parseCommand('take me to the home page');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'navigation');
      assert.equal(cmd.actions[0].action, 'home');
      assert.equal(cmd.actions[0].path, '/');
    });

    it('3.3 Canonical navigation forms ("go to home", "open home", "home page", "take me home")', () => {
      for (const phrase of ['go to home', 'open home', 'home page', 'take me home', 'home']) {
        const cmd = parseCommand(phrase);
        assert.equal(cmd.actions.length, 1, `Failed for phrase: ${phrase}`);
        assert.equal(cmd.actions[0].type, 'navigation');
        assert.equal(cmd.actions[0].action, 'home');
        assert.equal(cmd.actions[0].path, '/');
      }
    });
  });

  // ==========================================================================
  // 4. QUALITY / RESOLUTION SETTINGS
  // ==========================================================================
  describe('4. Quality & Resolution Settings Grammar', () => {
    it('4.1 "set resolution to 1080p" parses setting="quality", value={quality: "1080p"}', () => {
      const cmd = parseCommand('set resolution to 1080p');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'quality');
      assert.deepEqual(cmd.actions[0].value, { quality: '1080p' });
    });

    it('4.2 "change video quality to 720p" parses value={quality: "720p"} and NEVER captures "to"', () => {
      const cmd = parseCommand('change video quality to 720p');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'quality');
      assert.deepEqual(cmd.actions[0].value, { quality: '720p' });
      assert.notEqual(cmd.actions[0].value.quality, 'to');
    });

    it('4.3 "set resolution to 720p" and "change quality to 1080p"', () => {
      const cmd1 = parseCommand('set resolution to 720p');
      assert.equal(cmd1.actions[0].setting, 'quality');
      assert.deepEqual(cmd1.actions[0].value, { quality: '720p' });

      const cmd2 = parseCommand('change quality to 1080p');
      assert.equal(cmd2.actions[0].setting, 'quality');
      assert.deepEqual(cmd2.actions[0].value, { quality: '1080p' });
    });

    it('4.4 4K Quality Integrity: parsed honestly as {quality: "4k"} without whitelist distortion', () => {
      const cmd = parseCommand('set video resolution to 4K');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'quality');
      assert.deepEqual(cmd.actions[0].value, { quality: '4k' });
      assert.notEqual(cmd.actions[0].value.quality, '1080p', '4K must NEVER be silently mapped to 1080p');
    });

    it('4.5 Incomplete quality command triggers clarification via undefined value', () => {
      const cmd = parseCommand('change playback quality');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'quality');
      assert.equal(cmd.actions[0].value, undefined);
    });
  });

  // ==========================================================================
  // 5. WATCHLIST GRAMMAR
  // ==========================================================================
  describe('5. Watchlist Grammar', () => {
    it('5.1 "save this title to my watchlist" parses type="watchlist", action="add"', () => {
      const cmd = parseCommand('save this title to my watchlist');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'watchlist');
      assert.equal(cmd.actions[0].action, 'add');
      assert.equal(cmd.actions[0].mediaQuery, undefined, 'Deictic "this title" must not be extracted as query');
    });

    it('5.2 "save this movie to my watchlist" / "save to watchlist"', () => {
      const cmd1 = parseCommand('save this movie to my watchlist');
      assert.equal(cmd1.actions[0].type, 'watchlist');
      assert.equal(cmd1.actions[0].action, 'add');
      assert.equal(cmd1.actions[0].mediaQuery, undefined);

      const cmd2 = parseCommand('save to watchlist');
      assert.equal(cmd2.actions[0].type, 'watchlist');
      assert.equal(cmd2.actions[0].action, 'add');
      assert.equal(cmd2.actions[0].mediaQuery, undefined);
    });

    it('5.3 "add [title] to my watch list" / "save [title] to watch list" extracts specific mediaQuery', () => {
      const cmd1 = parseCommand('add Interstellar to my watch list');
      assert.equal(cmd1.actions[0].type, 'watchlist');
      assert.equal(cmd1.actions[0].action, 'add');
      assert.equal(cmd1.actions[0].mediaQuery, 'Interstellar');

      const cmd2 = parseCommand('save Dune to watch list');
      assert.equal(cmd2.actions[0].type, 'watchlist');
      assert.equal(cmd2.actions[0].action, 'add');
      assert.equal(cmd2.actions[0].mediaQuery, 'Dune');
    });
  });

  // ==========================================================================
  // 6. CAPTIONS / SUBTITLES GRAMMAR
  // ==========================================================================
  describe('6. Captions & Subtitles Grammar', () => {
    it('6.1 "disable captions" maps deterministically to subtitles OFF (enabled: false)', () => {
      const cmd = parseCommand('disable captions');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'subtitles');
      assert.deepEqual(cmd.actions[0].value, { enabled: false });
    });

    it('6.2 "turn captions off" maps to subtitles OFF', () => {
      const cmd = parseCommand('turn captions off');
      assert.equal(cmd.actions.length, 1);
      assert.equal(cmd.actions[0].type, 'settings');
      assert.equal(cmd.actions[0].setting, 'subtitles');
      assert.deepEqual(cmd.actions[0].value, { enabled: false });
    });

    it('6.3 "enable captions" and "turn captions on" map to subtitles ON (enabled: true)', () => {
      const cmd1 = parseCommand('enable captions');
      assert.equal(cmd1.actions[0].type, 'settings');
      assert.equal(cmd1.actions[0].setting, 'subtitles');
      assert.deepEqual(cmd1.actions[0].value, { enabled: true });

      const cmd2 = parseCommand('turn captions on');
      assert.equal(cmd2.actions[0].type, 'settings');
      assert.equal(cmd2.actions[0].setting, 'subtitles');
      assert.deepEqual(cmd2.actions[0].value, { enabled: true });
    });
  });

  // ==========================================================================
  // 7. LINGUISTIC NORMALIZER INTEGRATION
  // ==========================================================================
  describe('7. Linguistic Normalizer Pipeline Integration', () => {
    it('7.1 Normalizes conversational play prefixes to canonical form', () => {
      assert.equal(LinguisticNormalizer.normalize('can you play Dune'), 'play Dune');
      assert.equal(LinguisticNormalizer.normalize('could you please play Interstellar'), 'play Interstellar');
      assert.equal(LinguisticNormalizer.normalize('put on Interstellar'), 'play Interstellar');
      assert.equal(LinguisticNormalizer.normalize('let us watch Oppenheimer'), 'play Oppenheimer');
      assert.equal(LinguisticNormalizer.normalize("let's watch One Piece"), 'play One Piece');
      assert.equal(LinguisticNormalizer.normalize('stream Bleach'), 'play Bleach');
    });

    it('7.2 Normalizes spoken resolutions and caption synonyms', () => {
      assert.equal(LinguisticNormalizer.normalize('set resolution to 1080 pixels'), 'set quality to 1080p');
      assert.equal(LinguisticNormalizer.normalize('change video quality to 720 pixels'), 'set quality to 720p');
      assert.equal(LinguisticNormalizer.normalize('disable captions'), 'turn off subtitles');
      assert.equal(LinguisticNormalizer.normalize('enable captions'), 'turn on subtitles');
    });

    it('7.3 Normalizes bare continue watching to resume', () => {
      assert.equal(LinguisticNormalizer.normalize('continue watching'), 'resume');
      assert.equal(LinguisticNormalizer.normalize('resume watching'), 'resume');
    });

    it('7.4 Normalizes navigation phrasing', () => {
      assert.equal(LinguisticNormalizer.normalize('navigate to home'), 'go to home');
      assert.equal(LinguisticNormalizer.normalize('take me to the home page'), 'go to home');
    });
  });

  // ==========================================================================
  // 8. MANDATORY ADVERSARIAL & NEGATIVE INVARIANTS
  // ==========================================================================
  describe('8. Mandatory Adversarial & Negative Invariants', () => {
    it('8.1 Unrelated sentences must NEVER be classified as PLAY', () => {
      // Search commands
      const cmdSearch1 = parseCommand('search for Interstellar');
      assert.equal(cmdSearch1.actions[0].type, 'search', 'search must NOT become play');

      const cmdSearch2 = parseCommand('find Oppenheimer');
      assert.equal(cmdSearch2.actions[0].type, 'search', 'find must NOT become play');

      const cmdSearch3 = parseCommand('search sci-fi movies');
      assert.equal(cmdSearch3.actions[0].type, 'search', 'genre search must NOT become play');

      // Navigation / details commands
      const cmdDetails = parseCommand('open Interstellar details');
      assert.equal(cmdDetails.actions[0].type, 'navigation', 'open details must NOT become play');

      // Recommendation queries
      const query = roninIntent.classify('what should I watch tonight');
      assert.notEqual(query.command?.actions[0]?.type, 'playback');
    });

    it('8.2 Preposition "to" is NEVER captured as a quality value', () => {
      const cmd1 = parseCommand('change video quality to 720p');
      assert.notEqual(cmd1.actions[0]?.value?.quality, 'to');
      assert.equal(cmd1.actions[0]?.value?.quality, '720p');

      const cmd2 = parseCommand('quality to');
      assert.notEqual(cmd2.actions[0]?.value?.quality, 'to');
    });

    it('8.3 4K is NEVER silently converted into 1080p', () => {
      const cmd = parseCommand('set resolution to 4k');
      assert.equal(cmd.actions[0].value.quality, '4k');
      assert.notEqual(cmd.actions[0].value.quality, '1080p');
    });

    it('8.4 "disable captions" ALWAYS maps to OFF (enabled: false), NEVER ON', () => {
      const cmd = parseCommand('disable captions');
      assert.equal(cmd.actions[0].value.enabled, false);
      assert.notEqual(cmd.actions[0].value.enabled, true);

      const norm = LinguisticNormalizer.normalize('disable captions');
      assert.ok(norm.includes('off'), 'normalized must contain off');
      assert.ok(!norm.includes('turn on'), 'normalized must NOT contain turn on');
    });

    it('8.5 "continue watching" ALWAYS maps to RESUME', () => {
      const cmd = parseCommand('continue watching');
      assert.equal(cmd.actions[0].type, 'playback');
      assert.equal(cmd.actions[0].action, 'resume');
      assert.notEqual(cmd.actions[0].type, 'search');
    });

    it('8.6 Watchlist title extraction NEVER consumes "to my watch list"', () => {
      const cmd = parseCommand('add Interstellar to my watch list');
      assert.equal(cmd.actions[0].mediaQuery, 'Interstellar');
      assert.ok(!cmd.actions[0].mediaQuery?.includes('watch'));
      assert.ok(!cmd.actions[0].mediaQuery?.includes('list'));
      assert.ok(!cmd.actions[0].mediaQuery?.includes('to'));
    });

    it('8.7 "save this" alone is NOT classified as a watchlist command', () => {
      const cmd = parseCommand('save this');
      assert.ok(
        cmd.actions.length === 0 || cmd.actions[0].type !== 'watchlist',
        '"save this" without watchlist destination must not match watchlist'
      );
    });

    it('8.8 Navigation phrases NEVER become search queries', () => {
      const cmd1 = parseCommand('navigate to home');
      assert.equal(cmd1.actions[0].type, 'navigation');
      assert.notEqual(cmd1.actions[0].type, 'search');

      const cmd2 = parseCommand('take me to the home page');
      assert.equal(cmd2.actions[0].type, 'navigation');
      assert.notEqual(cmd2.actions[0].type, 'search');
    });

    it('8.9 Conversational wrappers NEVER contaminate extracted media titles', () => {
      const cases = [
        ['Can you play Dune Part Two?', 'Dune Part Two'],
        ['Put on Interstellar', 'Interstellar'],
        ['Let us watch Oppenheimer', 'Oppenheimer'],
        ['Stream Bleach', 'Bleach'],
        ['start Severance', 'Severance'],
      ];

      for (const [input, expectedTitle] of cases) {
        const cmd = parseCommand(input);
        assert.equal(cmd.actions[0].mediaQuery, expectedTitle, `Wrapper contaminated title for: ${input}`);
      }
    });
  });
});
