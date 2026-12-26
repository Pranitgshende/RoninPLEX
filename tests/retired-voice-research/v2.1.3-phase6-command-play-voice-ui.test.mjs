/**
 * RONIN CORE v2.1.3 — Command Play & Voice UI Test Suite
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

const { parseCommand } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninIntent.ts'));
const { roninCore } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'));
const { roninTools } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninTools.ts'));
const { RoninVoiceSession } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'voice', 'RoninVoiceSession.ts'));
const { MockSTTAdapter } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'voice', 'adapters', 'MockVoiceAdapters.ts'));

describe('RoninPLEX v2.1.3 — Command Play & Voice UI Test Suite', () => {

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

  describe('Part 1: Media Command Intent & Core Execution', () => {
    test('1.1 parseCommand("play one piece episode 1") extracts anime specific episode', () => {
      const cmd = parseCommand('play one piece episode 1');
      assert.strictEqual(cmd.actions.length, 1);
      const action = cmd.actions[0];
      assert.strictEqual(action.type, 'playback');
      assert.strictEqual(action.action, 'play');
      assert.strictEqual(action.mediaQuery?.toLowerCase(), 'one piece');
      assert.strictEqual(action.episodeReference?.type, 'specific_episode');
      assert.strictEqual(action.episodeReference?.episode, 1);
    });

    test('1.2 parseCommand("play one piece ep 5") extracts episode number 5', () => {
      const cmd = parseCommand('play one piece ep 5');
      const action = cmd.actions[0];
      assert.strictEqual(action.mediaQuery?.toLowerCase(), 'one piece');
      assert.strictEqual(action.episodeReference?.episode, 5);
    });

    test('1.3 executeCommand with "play one piece episode 1" discovers media, routes, and returns concise response', async () => {
      let navigatedPath = null;
      roninTools.setNavigationDelegate({
        navigate: (path) => {
          navigatedPath = path;
        },
      });

      const res = await roninCore.chat({ message: 'play one piece episode 1' });
      assert.match(res.message, /Playing ONE PIECE, Episode 1\./i);
      assert.strictEqual(navigatedPath, '/watch/anime/21/1');
      assert.ok(res.toolCalls && res.toolCalls.length > 0);
      const playCall = res.toolCalls.find(tc => tc.name === 'play');
      assert.ok(playCall);
      assert.strictEqual(String(playCall.args.id), '21');
      assert.strictEqual(playCall.args.mediaType, 'anime');
      assert.strictEqual(playCall.args.episode, 1);
      assert.strictEqual(playCall.args.season, undefined);
    });

    test('1.4 executeCommand with non-existent media reports truthful archive failure', async () => {
      const res = await roninCore.chat({ message: 'play nonexistentmediaxyz999 episode 1' });
      assert.match(res.message, /Could not find "nonexistentmediaxyz999" in the archives\./i);
    });
  });

  describe('Part 2: Voice Session Lifecycle & UI Seams', () => {
    test('2.1 RoninVoiceSession supports startListening with onInterim and stopListening', async () => {
      const mockSTT = new MockSTTAdapter();
      mockSTT.setMockTranscript('pause playback');
      const session = new RoninVoiceSession({
        sttAdapter: mockSTT,
      });

      let interimReported = '';
      assert.strictEqual(session.getState(), 'idle');

      await session.startListening({
        onInterim: (text) => {
          interimReported = text;
        },
      });

      assert.strictEqual(session.getState(), 'listening');
      assert.strictEqual(interimReported, 'pause playback');

      const transcript = await session.stopListening();
      assert.strictEqual(transcript, 'pause playback');
      assert.strictEqual(session.getState(), 'idle');
    });

    test('2.2 RoninVoiceSession cancel resets listening state to idle without throwing', async () => {
      const mockSTT = new MockSTTAdapter();
      const session = new RoninVoiceSession({
        sttAdapter: mockSTT,
      });

      await session.startListening();
      assert.strictEqual(session.getState(), 'listening');

      await session.cancel();
      assert.strictEqual(session.getState(), 'idle');
    });

    test('2.3 Voice transcript submits through exact same roninCore.chat pipeline', async () => {
      let playbackAction = null;
      roninTools.setPlayerDelegate({
        isAvailable: () => true,
        pause: async () => {
          playbackAction = 'paused';
          return { success: true };
        },
      });

      const mockSTT = new MockSTTAdapter();
      mockSTT.setMockTranscript('pause');
      const session = new RoninVoiceSession({
        sttAdapter: mockSTT,
      });

      await session.startListening();
      const transcript = await session.stopListening();
      assert.strictEqual(transcript, 'pause');

      // Modal submits this transcript to chat()
      const chatRes = await roninCore.chat({ message: transcript });
      assert.strictEqual(chatRes.message, 'Pausing active playback.');
      assert.strictEqual(playbackAction, 'paused');
    });

    test('2.4 Voice session error state notifies subscribers and does not crash', async () => {
      const faultySTT = {
        id: 'faulty',
        name: 'Faulty STT',
        initialize: async () => {},
        startListening: async () => {
          throw new Error('Microphone permission denied');
        },
        stopListening: async () => '',
        isAvailable: () => true,
        isListening: () => false,
        dispose: async () => {},
      };

      const session = new RoninVoiceSession({
        sttAdapter: faultySTT,
      });

      const states = [];
      session.subscribe((s) => states.push(s));

      await assert.rejects(async () => {
        await session.startListening();
      }, /Microphone permission denied/);

      assert.strictEqual(session.getState(), 'error');
      assert.strictEqual(session.getLastError(), 'Microphone permission denied');
      assert.ok(states.includes('error'));
    });
  });
});
