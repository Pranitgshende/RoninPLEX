/**
 * RONIN CORE v2.1.3 — Phase 6.6 Command Runtime Remediation Suite
 * 
 * Verifies end-to-end execution from roninCore.chat() to delegates:
 * 1. Playback execution: play, play video, pause, resume
 * 2. Seek execution: seek forward 10s, skip forward 30s, skip back 10s, seek back 10s
 * 3. Navigation execution: open anime -> /anime, open settings -> /settings, go to settings -> /settings
 * 4. Episode execution: next episode, previous episode
 * 5. Truthful capability / failure reporting without false success
 * 6. Seek entity extraction vocabulary
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const require = createRequire(path.join(ROOT, 'package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.join(ROOT, 'index.js'));

const { roninCore } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'));
const { roninTools } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninTools.ts'));
const { roninIntent } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninIntent.ts'));

describe('RoninPLEX v2.1.3 — Phase 6.6 Command Runtime Remediation Suite', () => {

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
  // Suite 1: Seek Intent & Entity Extraction Vocabulary
  // ============================================================================
  describe('Suite 1: Seek Vocabulary Recognition', () => {
    const seekPhrases = [
      'seek',
      'seek forward',
      'seek back',
      'seek backward',
      'skip forward',
      'skip back',
      'skip backward',
      'skip forward 30 seconds',
      'skip back 10 seconds',
      'seek forward 10 seconds',
      'seek back 10 seconds',
      'rewind 15 seconds',
      'fast forward 2 minutes',
    ];

    for (const phrase of seekPhrases) {
      test(`1.1 classify("${phrase}") extracts action = 'seek'`, () => {
        const classified = roninIntent.classify(phrase);
        assert.strictEqual(classified.entities.action, 'seek', `Phrase "${phrase}" must extract entities.action = 'seek'`);
      });
    }
  });

  // ============================================================================
  // Suite 2: Playback Execution via chat()
  // ============================================================================
  describe('Suite 2: Playback Execution via chat()', () => {
    test('2.1 chat("pause") invokes playerDelegate.pause() and returns concise response', async () => {
      let pauseCalled = false;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => { pauseCalled = true; },
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'pause' });
      assert.strictEqual(pauseCalled, true, 'Delegate pause() must be called');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'pause'), true, 'Tool calls must include pause');
      assert.match(res.message, /Playback paused|Pausing active playback/i);
    });

    test('2.2 chat("resume") invokes playerDelegate.play() and returns concise response', async () => {
      let playCalled = false;
      roninTools.setPlayerDelegate({
        play: async () => { playCalled = true; },
        pause: () => {},
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'resume' });
      assert.strictEqual(playCalled, true, 'Delegate play() must be called');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'resume'), true, 'Tool calls must include resume');
      assert.match(res.message, /Playback resumed|Resuming playback|Resuming active playback/i);
    });

    test('2.3 chat("play video") invokes playerDelegate.play() and returns concise response', async () => {
      let playCalled = false;
      roninTools.setPlayerDelegate({
        play: async () => { playCalled = true; },
        pause: () => {},
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'play video' });
      assert.strictEqual(playCalled, true, 'Delegate play() must be called for "play video"');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'resume'), true, 'Tool calls must include resume');
      assert.match(res.message, /Playback resumed|Resuming/i);
    });

    test('2.4 chat("play") invokes playerDelegate.play() and returns concise response', async () => {
      let playCalled = false;
      roninTools.setPlayerDelegate({
        play: async () => { playCalled = true; },
        pause: () => {},
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'play' });
      assert.strictEqual(playCalled, true, 'Delegate play() must be called for "play"');
      assert.match(res.message, /Playback resumed|Resuming/i);
    });
  });

  // ============================================================================
  // Suite 3: Relative Seek Execution via chat()
  // ============================================================================
  describe('Suite 3: Relative Seek Execution via chat()', () => {
    test('3.1 chat("seek forward 10 seconds") executes seekRelative(10)', async () => {
      let seekOffset = 0;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (sec) => {
          seekOffset = sec;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'seek forward 10 seconds' });
      assert.strictEqual(seekOffset, 10, 'Must seek by +10s');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'seek'), true, 'Tool calls must include seek');
      assert.match(res.message, /Skipping forward 10 seconds/i);
    });

    test('3.2 Quick-action chip chat("skip forward 30 seconds") executes seekRelative(30)', async () => {
      let seekOffset = 0;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (sec) => {
          seekOffset = sec;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'skip forward 30 seconds' });
      assert.strictEqual(seekOffset, 30, 'Must seek by +30s');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'seek'), true, 'Tool calls must include seek');
      assert.match(res.message, /Skipping forward 30 seconds/i);
    });

    test('3.3 Quick-action chip chat("skip back 10 seconds") executes seekRelative(-10)', async () => {
      let seekOffset = 0;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (sec) => {
          seekOffset = sec;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'skip back 10 seconds' });
      assert.strictEqual(seekOffset, -10, 'Must seek by -10s');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'seek'), true, 'Tool calls must include seek');
      assert.match(res.message, /Rewinding 10 seconds/i);
    });

    test('3.4 chat("seek back 10 seconds") executes seekRelative(-10)', async () => {
      let seekOffset = 0;
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => {},
        seekRelative: (sec) => {
          seekOffset = sec;
          return { success: true };
        },
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'seek back 10 seconds' });
      assert.strictEqual(seekOffset, -10, 'Must seek by -10s');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'seek'), true, 'Tool calls must include seek');
      assert.match(res.message, /Rewinding 10 seconds/i);
    });
  });

  // ============================================================================
  // Suite 4: Navigation Execution via chat()
  // ============================================================================
  describe('Suite 4: Navigation Execution via chat()', () => {
    test('4.1 chat("open anime") navigates to /anime', async () => {
      let navigatedPath = '';
      roninTools.setNavigationDelegate({
        navigate: (p) => { navigatedPath = p; },
      });

      const res = await roninCore.chat({ message: 'open anime' });
      assert.strictEqual(navigatedPath, '/anime', 'Must navigate to /anime');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'navigate_app'), true, 'Tool calls must include navigate_app');
      assert.match(res.message, /Opening Anime|Navigating to \/anime/i);
    });

    test('4.2 chat("open settings") navigates to /settings', async () => {
      let navigatedPath = '';
      roninTools.setNavigationDelegate({
        navigate: (p) => { navigatedPath = p; },
      });

      const res = await roninCore.chat({ message: 'open settings' });
      assert.strictEqual(navigatedPath, '/settings', 'Must navigate to /settings');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'navigate_app'), true, 'Tool calls must include navigate_app');
      assert.match(res.message, /Opening Settings|Navigating to \/settings/i);
    });

    test('4.3 chat("go to settings") navigates to /settings', async () => {
      let navigatedPath = '';
      roninTools.setNavigationDelegate({
        navigate: (p) => { navigatedPath = p; },
      });

      const res = await roninCore.chat({ message: 'go to settings' });
      assert.strictEqual(navigatedPath, '/settings', 'Must navigate to /settings');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'navigate_app'), true, 'Tool calls must include navigate_app');
      assert.match(res.message, /Opening Settings|Navigating to \/settings/i);
    });
  });

  // ============================================================================
  // Suite 5: Episode Navigation Execution via chat()
  // ============================================================================
  describe('Suite 5: Episode Navigation via chat()', () => {
    test('5.1 chat("next episode") executes nextEpisode() delegate', async () => {
      let nextCalled = false;
      roninTools.setPlaybackDelegate({
        nextEpisode: () => { nextCalled = true; return { success: true }; },
        previousEpisode: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'next episode' });
      assert.strictEqual(nextCalled, true, 'Delegate nextEpisode() must be called');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'next_episode'), true, 'Tool calls must include next_episode');
      assert.match(res.message, /Playing next episode/i);
    });

    test('5.2 chat("previous episode") executes previousEpisode() delegate', async () => {
      let prevCalled = false;
      roninTools.setPlaybackDelegate({
        nextEpisode: () => ({ success: true }),
        previousEpisode: () => { prevCalled = true; return { success: true }; },
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'previous episode' });
      assert.strictEqual(prevCalled, true, 'Delegate previousEpisode() must be called');
      assert.strictEqual(res.toolCalls?.some(tc => tc.name === 'previous_episode'), true, 'Tool calls must include previous_episode');
      assert.match(res.message, /Playing previous episode/i);
    });
  });

  // ============================================================================
  // Suite 6: Truthful Capability & Failure Reporting
  // ============================================================================
  describe('Suite 6: Truthful Capability & Failure Reporting', () => {
    test('6.1 Unavailable player delegate returns truthful error without false success', async () => {
      roninTools.setPlayerDelegate(null);

      const resSeek = await roninCore.chat({ message: 'skip forward 30 seconds' });
      assert.match(resSeek.message, /No active playback session available/i);
      assert.doesNotMatch(resSeek.message, /Control command acknowledged/i);

      const resPause = await roninCore.chat({ message: 'pause' });
      assert.match(resPause.message, /No active playback session available/i);
      assert.doesNotMatch(resPause.message, /Control command acknowledged/i);
    });

    test('6.2 External embed player rejects playback controls with honest capability message', async () => {
      roninTools.setPlayerDelegate({
        play: async () => { throw new Error('Playback control is not supported for external embed streams.'); },
        pause: () => { throw new Error('Playback control is not supported for external embed streams.'); },
        seekRelative: () => ({ success: false, error: 'Seeking is not supported for external embed streams.' }),
        isAvailable: () => true,
      });

      const resPause = await roninCore.chat({ message: 'pause' });
      assert.match(resPause.message, /Playback control is not supported for external embed streams/i);

      const resSeek = await roninCore.chat({ message: 'seek forward 10 seconds' });
      assert.match(resSeek.message, /Seeking is not supported for external embed streams/i);
    });

    test('6.3 Unavailable episode session returns truthful error', async () => {
      roninTools.setPlaybackDelegate(null);

      const resNext = await roninCore.chat({ message: 'next episode' });
      assert.match(resNext.message, /No active playback session available/i);
      assert.doesNotMatch(resNext.message, /Control command acknowledged/i);
    });
  });
});
