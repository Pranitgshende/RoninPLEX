import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve('package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.resolve('index.js'));

describe('RoninPLEX v2.1.3 — Phase 6.6A: Ronin AI In-App Execution Bridge Suite', () => {
  const root = process.cwd();
  const delegatesPath = path.join(root, 'src', 'services', 'ronin', 'RoninDelegates.ts');
  const toolsPath = path.join(root, 'src', 'services', 'ronin', 'RoninTools.ts');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');
  const videoPlayerPath = path.join(root, 'src', 'components', 'player', 'VideoPlayer.tsx');
  const animePlayerPath = path.join(root, 'src', 'components', 'player', 'anime', 'AnimeVideoPlayer.tsx');
  const appPath = path.join(root, 'src', 'App.tsx');

  // ============================================================================
  // Area 1: Static Architecture & File Boundaries
  // ============================================================================
  describe('Area 1: Static Architecture & Typed Boundary Invariants', () => {
    test('1.1 RoninDelegates.ts exists and declares IRoninPlayerDelegate and IRoninNavigationDelegate', () => {
      assert.ok(fs.existsSync(delegatesPath), 'src/services/ronin/RoninDelegates.ts must exist');
      const content = fs.readFileSync(delegatesPath, 'utf8');
      assert.match(content, /export interface IRoninPlayerDelegate/, 'Must export IRoninPlayerDelegate');
      assert.match(content, /play\(\):\s*Promise<void>/, 'IRoninPlayerDelegate must define async play(): Promise<void>');
      assert.match(content, /pause\(\):\s*void/, 'IRoninPlayerDelegate must define sync pause(): void');
      assert.match(content, /isAvailable\(\):\s*boolean/, 'IRoninPlayerDelegate must define isAvailable(): boolean');
      assert.match(content, /export interface IRoninNavigationDelegate/, 'Must export IRoninNavigationDelegate');
      assert.match(content, /navigate\(path:\s*string\):\s*void/, 'IRoninNavigationDelegate must define navigate(path: string): void');
    });

    test('1.2 Dead CustomEvents eliminated from RoninTools.ts', () => {
      const toolsContent = fs.readFileSync(toolsPath, 'utf8');
      assert.strictEqual(
        toolsContent.includes('roninplex_player_command'),
        false,
        'RoninTools must NOT emit dead roninplex_player_command events'
      );
      assert.strictEqual(
        toolsContent.includes('roninplex_navigate'),
        false,
        'RoninTools must NOT emit dead roninplex_navigate events'
      );
    });

    test('1.3 PersistentPlayerHost exports extended PlayerControlBridge with play() and pause()', () => {
      const hostContent = fs.readFileSync(hostPath, 'utf8');
      assert.match(hostContent, /play:\s*\(\)\s*=>\s*Promise<void>/, 'PlayerControlBridge must declare play: () => Promise<void>');
      assert.match(hostContent, /pause:\s*\(\)\s*=>\s*void/, 'PlayerControlBridge must declare pause: () => void');
      assert.match(hostContent, /togglePlay:\s*\(\)\s*=>\s*void/, 'PlayerControlBridge must preserve togglePlay');
    });

    test('1.4 VideoPlayer and AnimeVideoPlayer implement explicit play and pause on native bridge', () => {
      const videoContent = fs.readFileSync(videoPlayerPath, 'utf8');
      const animeContent = fs.readFileSync(animePlayerPath, 'utf8');

      // VideoPlayer
      assert.match(videoContent, /play:\s*play,/, 'VideoPlayer must expose play on bridge');
      assert.match(videoContent, /pause:\s*pause,/, 'VideoPlayer must expose pause on bridge');

      // AnimeVideoPlayer
      assert.match(animeContent, /play:\s*play,/, 'AnimeVideoPlayer must expose play on bridge');
      assert.match(animeContent, /pause:\s*pause,/, 'AnimeVideoPlayer must expose pause on bridge');
    });

    test('1.5 App.tsx registers IRoninNavigationDelegate with useNavigate', () => {
      const appContent = fs.readFileSync(appPath, 'utf8');
      assert.match(appContent, /roninTools\.setNavigationDelegate/, 'App.tsx must register navigation delegate');
    });

    test('1.6 PersistentPlayerHost.tsx registers IRoninPlayerDelegate with cleanup', () => {
      const hostContent = fs.readFileSync(hostPath, 'utf8');
      assert.match(hostContent, /roninTools\.setPlayerDelegate/, 'PersistentPlayerHost must register player delegate');
    });
  });

  // ============================================================================
  // Area 2: Runtime Delegate Execution & Lifecycle (via Jiti)
  // ============================================================================
  describe('Area 2: Runtime Delegate Execution & Lifecycle', () => {
    let roninToolsInstance;

    beforeEach(() => {
      const mod = jiti(path.resolve('src/services/ronin/RoninTools.ts'));
      roninToolsInstance = mod.roninTools;
      roninToolsInstance.setPlayerDelegate(null);
      roninToolsInstance.setNavigationDelegate(null);
    });

    afterEach(() => {
      if (roninToolsInstance) {
        roninToolsInstance.setPlayerDelegate(null);
        roninToolsInstance.setNavigationDelegate(null);
      }
    });

    test('2.1 When no player delegate is set, pause tool returns structured failure without crashing', async () => {
      const result = await roninToolsInstance.execute({
        id: 'tc_test_pause_none',
        name: 'pause',
        args: {},
      });

      assert.strictEqual(result.success, false, 'Execution must fail when no player is mounted');
      assert.match(result.error, /No active playback session/i, 'Must provide clear error message');
    });

    test('2.2 When no player delegate is set, resume tool returns structured failure without crashing', async () => {
      const result = await roninToolsInstance.execute({
        id: 'tc_test_resume_none',
        name: 'resume',
        args: {},
      });

      assert.strictEqual(result.success, false, 'Execution must fail when no player is mounted');
      assert.match(result.error, /No active playback session/i, 'Must provide clear error message');
    });

    test('2.3 When player delegate is available, pause tool invokes delegate.pause() and reports success', async () => {
      let pauseCalled = false;
      let toggleCalled = false;

      const mockDelegate = {
        play: async () => {},
        pause: () => { pauseCalled = true; },
        isAvailable: () => true,
      };

      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const result = await roninToolsInstance.execute({
        id: 'tc_test_pause_success',
        name: 'pause',
        args: {},
      });

      assert.strictEqual(result.success, true, 'Pause execution must succeed');
      assert.strictEqual(pauseCalled, true, 'delegate.pause() must be invoked');
      assert.strictEqual(toggleCalled, false, 'togglePlay must NOT be invoked');
      assert.deepStrictEqual(result.data, { state: 'paused' });
    });

    test('2.4 When player delegate is available, resume tool awaits delegate.play() and reports success', async () => {
      let playCalled = false;

      const mockDelegate = {
        play: async () => {
          await Promise.resolve();
          playCalled = true;
        },
        pause: () => {},
        isAvailable: () => true,
      };

      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const result = await roninToolsInstance.execute({
        id: 'tc_test_resume_success',
        name: 'resume',
        args: {},
      });

      assert.strictEqual(result.success, true, 'Resume execution must succeed');
      assert.strictEqual(playCalled, true, 'delegate.play() must be awaited and completed');
      assert.deepStrictEqual(result.data, { state: 'playing' });
    });

    test('2.5 When delegate.play() rejects (e.g. autoplay blocked), resume tool reports structured failure', async () => {
      const mockDelegate = {
        play: async () => {
          throw new Error('NotAllowedError: play() failed because user did not interact');
        },
        pause: () => {},
        isAvailable: () => true,
      };

      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const result = await roninToolsInstance.execute({
        id: 'tc_test_resume_reject',
        name: 'resume',
        args: {},
      });

      assert.strictEqual(result.success, false, 'Resume must report failure when play() rejects');
      assert.match(result.error, /NotAllowedError/, 'Error message must reflect the underlying rejection');
    });

    test('2.6 Stale delegate reference cleanup: unregistering restores unavailable state', async () => {
      let playCalled = false;
      const mockDelegate = {
        play: async () => { playCalled = true; },
        pause: () => {},
        isAvailable: () => true,
      };

      roninToolsInstance.setPlayerDelegate(mockDelegate);
      roninToolsInstance.setPlayerDelegate(null);

      const result = await roninToolsInstance.execute({
        id: 'tc_test_stale',
        name: 'resume',
        args: {},
      });

      assert.strictEqual(result.success, false, 'Must fail after delegate unregistration');
      assert.strictEqual(playCalled, false, 'Cleaned up delegate must NOT be called');
    });

    test('2.7 When delegate.isAvailable() returns false, commands fail without calling play/pause', async () => {
      let pauseCalled = false;
      const mockDelegate = {
        play: async () => {},
        pause: () => { pauseCalled = true; },
        isAvailable: () => false,
      };

      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const result = await roninToolsInstance.execute({
        id: 'tc_test_unavailable',
        name: 'pause',
        args: {},
      });

      assert.strictEqual(result.success, false, 'Must fail when delegate reports isAvailable() === false');
      assert.strictEqual(pauseCalled, false, 'Unavailable delegate pause must NOT be called');
    });

    test('2.8 Navigation delegate routes open_media, play, and navigate_app', async () => {
      const navigatedPaths = [];
      const mockNavDelegate = {
        navigate: (path) => {
          navigatedPaths.push(path);
        },
      };

      roninToolsInstance.setNavigationDelegate(mockNavDelegate);

      const resOpen = await roninToolsInstance.execute({
        id: 'tc_open',
        name: 'open_media',
        args: { id: '603', mediaType: 'movie' },
      });
      assert.strictEqual(resOpen.success, true);
      assert.strictEqual(navigatedPaths.includes('/movie/603'), true);

      const resPlay = await roninToolsInstance.execute({
        id: 'tc_play',
        name: 'play',
        args: { id: '603', mediaType: 'movie' },
      });
      assert.strictEqual(resPlay.success, true);
      assert.strictEqual(navigatedPaths.includes('/watch/movie/603'), true);

      const resNav = await roninToolsInstance.execute({
        id: 'tc_nav',
        name: 'navigate_app',
        args: { path: '/watchlist' },
      });
      assert.strictEqual(resNav.success, true);
      assert.strictEqual(navigatedPaths.includes('/watchlist'), true);
    });

    test('2.9 navigate_app rejects paths outside allowed application routes before reaching delegate', async () => {
      const navigatedPaths = [];
      const mockNavDelegate = {
        navigate: (path) => { navigatedPaths.push(path); },
      };

      roninToolsInstance.setNavigationDelegate(mockNavDelegate);

      const resInvalid = await roninToolsInstance.execute({
        id: 'tc_bad_nav',
        name: 'navigate_app',
        args: { path: '/admin/delete-all' },
      });

      assert.strictEqual(resInvalid.success, false, 'Must reject unauthorized routes');
      assert.strictEqual(navigatedPaths.length, 0, 'Navigation delegate must not receive invalid path');
    });

    test('2.10 RoninCore handles "stop" as unsupported and does NOT dispatch pause tool call', async () => {
      let pauseCalled = false;
      const mockDelegate = {
        play: async () => {},
        pause: () => { pauseCalled = true; },
        isAvailable: () => true,
      };
      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const { roninCore } = jiti(path.resolve('src/services/ronin/RoninCore.ts'));
      const coreResponse = await roninCore.chat({ message: 'stop the video' });

      assert.strictEqual(pauseCalled, false, 'Stop command must NOT invoke player pause');
      assert.match(coreResponse.message, /unsupported/i, 'Core must report stop command as unsupported');
    });

    test('2.11 RoninCore routes "pause" command through player delegate', async () => {
      let pauseCalled = false;
      const mockDelegate = {
        play: async () => {},
        pause: () => { pauseCalled = true; },
        isAvailable: () => true,
      };
      roninToolsInstance.setPlayerDelegate(mockDelegate);

      const { roninCore } = jiti(path.resolve('src/services/ronin/RoninCore.ts'));
      const coreResponse = await roninCore.chat({ message: 'pause playback' });

      assert.strictEqual(pauseCalled, true, 'Pause command must invoke player pause via delegate');
      assert.match(coreResponse.message, /Pausing/i, 'Core must confirm pausing playback');
    });
  });
});
