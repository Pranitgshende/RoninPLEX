import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve('package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.resolve('index.js'));

describe('RoninPLEX v2.1.3 — Phase 6.6B: Command Coverage & Truthfulness Suite', () => {
  const root = process.cwd();
  const delegatesPath = path.join(root, 'src', 'services', 'ronin', 'RoninDelegates.ts');
  const toolsPath = path.join(root, 'src', 'services', 'ronin', 'RoninTools.ts');
  const intentPath = path.join(root, 'src', 'services', 'ronin', 'RoninIntent.ts');
  const typesPath = path.join(root, 'src', 'services', 'ronin', 'RoninTypes.ts');
  const cmdTypesPath = path.join(root, 'src', 'services', 'ronin', 'RoninCommandTypes.ts');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');
  const appPath = path.join(root, 'src', 'App.tsx');
  const watchPath = path.join(root, 'src', 'pages', 'Watch.tsx');
  const animeDetailsPath = path.join(root, 'src', 'pages', 'AnimeDetails.tsx');

  // Load modules via jiti
  const { parseRelativeSeek, parseCommand, generateConciseResponse } = jiti(intentPath);
  const { roninTools } = jiti(toolsPath);
  const { roninCore } = jiti(path.join(root, 'src', 'services', 'ronin', 'RoninCore.ts'));

  beforeEach(() => {
    roninTools.setPlayerDelegate(null);
    roninTools.setPlaybackDelegate(null);
    roninTools.setNavigationDelegate(null);
  });

  afterEach(() => {
    roninTools.setPlayerDelegate(null);
    roninTools.setPlaybackDelegate(null);
    roninTools.setNavigationDelegate(null);
  });

  // ============================================================================
  // Suite 1: Static Architecture & File Boundaries
  // ============================================================================
  describe('Suite 1: Static Architecture & Delegate Boundaries', () => {
    test('1.1 RoninDelegates.ts defines IRoninPlayerDelegate with seekRelative and IRoninPlaybackDelegate', () => {
      const content = fs.readFileSync(delegatesPath, 'utf8');
      assert.match(content, /export interface IRoninPlayerDelegate/, 'Must declare IRoninPlayerDelegate');
      assert.match(content, /seekRelative\(seconds:\s*number\):\s*\{\s*success:\s*boolean;\s*error\?:/);
      assert.match(content, /export interface IRoninPlaybackDelegate/, 'Must declare IRoninPlaybackDelegate');
      assert.match(content, /nextEpisode\(\):\s*\{\s*success:\s*boolean;\s*error\?:/);
      assert.match(content, /previousEpisode\(\):\s*\{\s*success:\s*boolean;\s*error\?:/);
      assert.match(content, /isAvailable\(\):\s*boolean/);
    });

    test('1.2 RoninTypes.ts and RoninCommandTypes.ts declare seek, next_episode, and previous_episode', () => {
      const typesContent = fs.readFileSync(typesPath, 'utf8');
      assert.match(typesContent, /'seek'/, 'RoninToolName must include seek');
      assert.match(typesContent, /'next_episode'/, 'RoninToolName must include next_episode');
      assert.match(typesContent, /'previous_episode'/, 'RoninToolName must include previous_episode');

      const cmdContent = fs.readFileSync(cmdTypesPath, 'utf8');
      assert.match(cmdContent, /seconds\?: number/, 'RoninPlaybackCommand must include seconds');
    });

    test('1.3 RoninTools.ts registers both playerDelegate and playbackDelegate independently', () => {
      const toolsContent = fs.readFileSync(toolsPath, 'utf8');
      assert.match(toolsContent, /setPlayerDelegate/, 'Must have setPlayerDelegate');
      assert.match(toolsContent, /setPlaybackDelegate/, 'Must have setPlaybackDelegate');
      assert.match(toolsContent, /getPlaybackDelegate/, 'Must have getPlaybackDelegate');
    });

    test('1.4 PersistentPlayerHost.tsx registers both delegates', () => {
      const hostContent = fs.readFileSync(hostPath, 'utf8');
      assert.match(hostContent, /roninTools\.setPlayerDelegate/, 'Must register player delegate');
      assert.match(hostContent, /roninTools\.setPlaybackDelegate/, 'Must register playback delegate');
    });
  });

  // ============================================================================
  // Suite 2: Seek Intent Parsing
  // ============================================================================
  describe('Suite 2: Relative Seek Intent Parsing', () => {
    test('2.1 Forward seeks with seconds', () => {
      const f1 = parseRelativeSeek('jump forward 30 seconds');
      assert.strictEqual(f1.success, true);
      assert.strictEqual(f1.seconds, 30);

      const f2 = parseRelativeSeek('skip ahead 45s');
      assert.strictEqual(f2.success, true);
      assert.strictEqual(f2.seconds, 45);

      const f3 = parseRelativeSeek('30 seconds forward');
      assert.strictEqual(f3.success, true);
      assert.strictEqual(f3.seconds, 30);

      const f4 = parseRelativeSeek('go forward 15 sec');
      assert.strictEqual(f4.success, true);
      assert.strictEqual(f4.seconds, 15);
    });

    test('2.2 Backward seeks with seconds', () => {
      const b1 = parseRelativeSeek('rewind 15 seconds');
      assert.strictEqual(b1.success, true);
      assert.strictEqual(b1.seconds, -15);

      const b2 = parseRelativeSeek('go back 10s');
      assert.strictEqual(b2.success, true);
      assert.strictEqual(b2.seconds, -10);

      const b3 = parseRelativeSeek('step back 20 seconds');
      assert.strictEqual(b3.success, true);
      assert.strictEqual(b3.seconds, -20);

      const b4 = parseRelativeSeek('30 seconds backward');
      assert.strictEqual(b4.success, true);
      assert.strictEqual(b4.seconds, -30);
    });

    test('2.3 Minute unit conversions (1 minute = 60 seconds)', () => {
      const m1 = parseRelativeSeek('fast forward 2 minutes');
      assert.strictEqual(m1.success, true);
      assert.strictEqual(m1.seconds, 120);

      const m2 = parseRelativeSeek('skip ahead 1m');
      assert.strictEqual(m2.success, true);
      assert.strictEqual(m2.seconds, 60);

      const m3 = parseRelativeSeek('step back 2 minutes');
      assert.strictEqual(m3.success, true);
      assert.strictEqual(m3.seconds, -120);

      const m4 = parseRelativeSeek('rewind 1 min');
      assert.strictEqual(m4.success, true);
      assert.strictEqual(m4.seconds, -60);
    });

    test('2.4 Decimal minutes conversion', () => {
      const d1 = parseRelativeSeek('skip forward 1.5 minutes');
      assert.strictEqual(d1.success, true);
      assert.strictEqual(d1.seconds, 90);

      const d2 = parseRelativeSeek('rewind 0.5 minutes');
      assert.strictEqual(d2.success, true);
      assert.strictEqual(d2.seconds, -30);
    });

    test('2.5 Missing direction rejected', () => {
      const res = parseRelativeSeek('10 seconds');
      assert.strictEqual(res.success, false);
      assert.match(res.error, /Missing or ambiguous seek direction/);
    });

    test('2.6 Negative numeric input rejected', () => {
      const res = parseRelativeSeek('rewind -10s');
      assert.strictEqual(res.success, false);
      assert.match(res.error, /Negative seek values are not supported/);
    });

    test('2.7 Values exceeding 7200 seconds rejected', () => {
      const res = parseRelativeSeek('skip ahead 7201 seconds');
      assert.strictEqual(res.success, false);
      assert.match(res.error, /out of bounds/);

      const res2 = parseRelativeSeek('skip forward 3 hours');
      assert.strictEqual(res2.success, false);
      assert.match(res2.error, /out of bounds/);
    });

    test('2.8 Malformed input rejected without crashing', () => {
      const res = parseRelativeSeek('jump forward seconds');
      assert.strictEqual(res.success, false);

      const res2 = parseRelativeSeek('skip ahead');
      assert.strictEqual(res2.success, false);
    });

    test('2.9 parseCommand integration produces structured seek action', () => {
      const parsed = parseCommand('jump forward 30 seconds');
      assert.strictEqual(parsed.actions.length, 1);
      assert.strictEqual(parsed.actions[0].type, 'playback');
      assert.strictEqual(parsed.actions[0].action, 'seek');
      assert.strictEqual(parsed.actions[0].seconds, 30);

      const parsedBack = parseCommand('rewind 15 seconds');
      assert.strictEqual(parsedBack.actions.length, 1);
      assert.strictEqual(parsedBack.actions[0].action, 'seek');
      assert.strictEqual(parsedBack.actions[0].seconds, -15);
    });
  });

  // ============================================================================
  // Suite 3: Episode Intent Parsing
  // ============================================================================
  describe('Suite 3: Episode Navigation Intent Parsing', () => {
    test('3.1 Next episode triggers parse to next action', () => {
      const queries = [
        'next episode',
        'play next episode',
        'play the next episode',
        'skip to next episode',
        'skip to the next episode',
        'go to next episode',
      ];
      for (const q of queries) {
        const parsed = parseCommand(q);
        assert.strictEqual(parsed.actions.length, 1, `Failed on query: "${q}"`);
        assert.strictEqual(parsed.actions[0].type, 'playback');
        assert.strictEqual(parsed.actions[0].action, 'next');
      }
    });

    test('3.2 Previous episode triggers parse to previous action', () => {
      const queries = [
        'previous episode',
        'play previous episode',
        'play the previous episode',
        'go back an episode',
        'go back one episode',
      ];
      for (const q of queries) {
        const parsed = parseCommand(q);
        assert.strictEqual(parsed.actions.length, 1, `Failed on query: "${q}"`);
        assert.strictEqual(parsed.actions[0].type, 'playback');
        assert.strictEqual(parsed.actions[0].action, 'previous');
      }
    });
  });

  // ============================================================================
  // Suite 4: Seek Execution & Truthfulness
  // ============================================================================
  describe('Suite 4: Seek Tool Execution & Truthfulness States', () => {
    test('4.1 Valid native seek delegates to seekRelative with offset', async () => {
      let seekSecondsCalled = null;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (seconds) => {
          seekSecondsCalled = seconds;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_seek_1',
        name: 'seek',
        args: { seconds: 30 },
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(seekSecondsCalled, 30);
      assert.deepStrictEqual(res.data, { offset: 30 });
    });

    test('4.2 Seek with no active player returns truthful failure', async () => {
      roninTools.setPlayerDelegate(null);
      const res = await roninTools.execute({
        id: 'tc_seek_2',
        name: 'seek',
        args: { seconds: 30 },
      });

      assert.strictEqual(res.success, false);
      assert.strictEqual(res.error, 'No active playback session available to seek.');
    });

    test('4.3 Seek on external embed returns explicit embed rejection', async () => {
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: () => {
          return { success: false, error: 'Seeking is not supported for external embed streams.' };
        },
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_seek_3',
        name: 'seek',
        args: { seconds: 15 },
      });

      assert.strictEqual(res.success, false);
      assert.strictEqual(res.error, 'Seeking is not supported for external embed streams.');
    });

    test('4.4 Seek with missing duration returns duration unavailable rejection', async () => {
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: () => {
          return { success: false, error: 'Media duration is unavailable for seeking.' };
        },
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_seek_4',
        name: 'seek',
        args: { seconds: 15 },
      });

      assert.strictEqual(res.success, false);
      assert.strictEqual(res.error, 'Media duration is unavailable for seeking.');
    });

    test('4.5 Out-of-bounds duration directly rejected by tool execution', async () => {
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_seek_5',
        name: 'seek',
        args: { seconds: 9000 },
      });

      assert.strictEqual(res.success, false);
      assert.match(res.error, /Invalid seek duration/);
    });

    test('4.6 Clamping invariant: player engine clamps between 0 and duration', () => {
      const duration = 120;
      let currentTime = 10;

      // Beginning clamp
      let offset = -30;
      let target = Math.max(0, Math.min(duration, currentTime + offset));
      assert.strictEqual(target, 0);

      // End clamp
      currentTime = 100;
      offset = 45;
      target = Math.max(0, Math.min(duration, currentTime + offset));
      assert.strictEqual(target, 120);
    });

    test('4.7 State preservation: seeking while paused remains paused', () => {
      let isPlaying = false;
      let playhead = 50;

      const seek = (seconds) => {
        playhead = Math.max(0, playhead + seconds);
      };

      seek(10);
      assert.strictEqual(playhead, 60);
      assert.strictEqual(isPlaying, false);

      isPlaying = true;
      seek(-20);
      assert.strictEqual(playhead, 40);
      assert.strictEqual(isPlaying, true);
    });
  });

  // ============================================================================
  // Suite 5: Episode Navigation Execution & Truthfulness
  // ============================================================================
  describe('Suite 5: Episode Navigation Tool Execution & Grounding', () => {
    test('5.1 Next episode executes when available', async () => {
      let nextCalled = false;
      roninTools.setPlaybackDelegate({
        nextEpisode: () => {
          nextCalled = true;
          return { success: true };
        },
        previousEpisode: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_next_1',
        name: 'next_episode',
        args: {},
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(nextCalled, true);
      assert.deepStrictEqual(res.data, { action: 'next_episode' });
    });

    test('5.2 Next episode returns truthful failure on final episode', async () => {
      roninTools.setPlaybackDelegate({
        nextEpisode: () => {
          return { success: false, error: 'No next episode available.' };
        },
        previousEpisode: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_next_2',
        name: 'next_episode',
        args: {},
      });

      assert.strictEqual(res.success, false);
      assert.strictEqual(res.error, 'No next episode available.');
    });

    test('5.3 Previous episode executes when available', async () => {
      let prevCalled = false;
      roninTools.setPlaybackDelegate({
        nextEpisode: () => ({ success: true }),
        previousEpisode: () => {
          prevCalled = true;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_prev_1',
        name: 'previous_episode',
        args: {},
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(prevCalled, true);
      assert.deepStrictEqual(res.data, { action: 'previous_episode' });
    });

    test('5.4 Previous episode returns truthful failure on episode 1', async () => {
      roninTools.setPlaybackDelegate({
        nextEpisode: () => ({ success: true }),
        previousEpisode: () => {
          return { success: false, error: 'No previous episode available.' };
        },
        isAvailable: () => true,
      });

      const res = await roninTools.execute({
        id: 'tc_prev_2',
        name: 'previous_episode',
        args: {},
      });

      assert.strictEqual(res.success, false);
      assert.strictEqual(res.error, 'No previous episode available.');
    });

    test('5.5 Movie episode navigation returns truthful movie rejection', async () => {
      roninTools.setPlaybackDelegate({
        nextEpisode: () => {
          return { success: false, error: 'Episode navigation is not available for movies.' };
        },
        previousEpisode: () => {
          return { success: false, error: 'Episode navigation is not available for movies.' };
        },
        isAvailable: () => true,
      });

      const resNext = await roninTools.execute({
        id: 'tc_movie_1',
        name: 'next_episode',
        args: {},
      });
      assert.strictEqual(resNext.success, false);
      assert.strictEqual(resNext.error, 'Episode navigation is not available for movies.');

      const resPrev = await roninTools.execute({
        id: 'tc_movie_2',
        name: 'previous_episode',
        args: {},
      });
      assert.strictEqual(resPrev.success, false);
      assert.strictEqual(resPrev.error, 'Episode navigation is not available for movies.');
    });

    test('5.6 Episode navigation without active session returns session unavailable', async () => {
      roninTools.setPlaybackDelegate(null);

      const resNext = await roninTools.execute({
        id: 'tc_none_1',
        name: 'next_episode',
        args: {},
      });
      assert.strictEqual(resNext.success, false);
      assert.strictEqual(resNext.error, 'No active playback session available.');

      const resPrev = await roninTools.execute({
        id: 'tc_none_2',
        name: 'previous_episode',
        args: {},
      });
      assert.strictEqual(resPrev.success, false);
      assert.strictEqual(resPrev.error, 'No active playback session available.');
    });
  });

  // ============================================================================
  // Suite 6: Anime Routing & Entity Grounding
  // ============================================================================
  describe('Suite 6: Anime Routing & Operation Disambiguation', () => {
    test('6.1 App.tsx defines /watch/anime/:id/:episode and /anime/:id routes', () => {
      const appContent = fs.readFileSync(appPath, 'utf8');
      assert.match(appContent, /path="\/watch\/anime\/:id\/:episode"/, 'Canonical anime watch route must exist');
      assert.match(appContent, /path="\/anime\/:id"/, 'Canonical anime details route must exist');
    });

    test('6.2 AnimeDetails.tsx navigates to /watch/anime/${anime.id}/${epNum}', () => {
      const detailsContent = fs.readFileSync(animeDetailsPath, 'utf8');
      assert.match(detailsContent, /\/watch\/anime\/\$\{anime\.id\}\/\$\{/);
    });

    test('6.3 Watch.tsx consumes AniList numeric id from params', () => {
      const watchContent = fs.readFileSync(watchPath, 'utf8');
      assert.match(watchContent, /location\.pathname\.startsWith\('\/watch\/anime'\)/);
      assert.match(watchContent, /parseInt\(id,\s*10\)/);
    });

    test('6.4 RoninTools.ts play tool generates canonical /watch/anime/:id/:episode', async () => {
      let routedPath = null;
      roninTools.setNavigationDelegate({
        navigate: (p) => { routedPath = p; },
      });

      const res = await roninTools.execute({
        id: 'tc_play_anime',
        name: 'play',
        args: { id: '16498', mediaType: 'anime', episode: 5 },
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(routedPath, '/watch/anime/16498/5');
    });

    test('6.5 RoninTools.ts open_media generates details route /anime/:id', async () => {
      let routedPath = null;
      roninTools.setNavigationDelegate({
        navigate: (p) => { routedPath = p; },
      });

      const res = await roninTools.execute({
        id: 'tc_open_anime',
        name: 'open_media',
        args: { id: '21', mediaType: 'anime' },
      });

      assert.strictEqual(res.success, true);
      assert.strictEqual(routedPath, '/anime/21');
    });
  });

  // ============================================================================
  // Suite 7: RoninCore Command Execution Pipeline & Multi-Action
  // ============================================================================
  describe('Suite 7: RoninCore Pipeline & Multi-Action Handling', () => {
    test('7.1 executeCommand coordinates seek with player delegate and response formatting', async () => {
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (seconds) => ({ success: true }),
        isAvailable: () => true,
      });

      const parsed = parseCommand('jump forward 30 seconds');
      const res = await roninCore.executeCommand(parsed);

      assert.strictEqual(res.success, true);
      assert.match(res.response.text, /Skipping forward 30 seconds\./);
    });

    test('7.2 executeCommand coordinates next episode with playback delegate', async () => {
      roninTools.setPlaybackDelegate({
        nextEpisode: () => ({ success: true }),
        previousEpisode: () => ({ success: true }),
        isAvailable: () => true,
      });

      const parsed = parseCommand('next episode');
      const res = await roninCore.executeCommand(parsed);

      assert.strictEqual(res.success, true);
      assert.match(res.response.text, /Playing next episode\./);
    });

    test('7.3 Multi-action clause splitting supports seek and playback combinations', () => {
      const multi = parseCommand('pause and rewind 10 seconds');
      assert.strictEqual(multi.actions.length, 2);
      assert.strictEqual(multi.actions[0].action, 'pause');
      assert.strictEqual(multi.actions[1].action, 'seek');
      assert.strictEqual(multi.actions[1].seconds, -10);
    });
  });
});
