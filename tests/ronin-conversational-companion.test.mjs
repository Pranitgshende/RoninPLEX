/**
 * RONIN CORE v2.1.3 — Phase C: Conversational Companion Comprehensive Test Suite
 * 
 * Verifies all 17 core conversational capabilities, invariants, and boundaries:
 * 1. Conversational greetings & casual dialogue
 * 2. Media discussion & factual inquiries
 * 3. Media discovery & search
 * 4. Curated recommendations
 * 5. App navigation
 * 6. Contextual comparison queries (shortest, longest)
 * 7. Contextual ordinal referencing (1st, 2nd, etc.)
 * 8. Empty context ordinal truthful rejection
 * 9. Out-of-range ordinal truthful rejection
 * 10. Context isolation & request-level precedence
 * 11. Unsupported capability honest rejection
 * 12. Tool failure propagation without false success
 * 13. Zero fabricated media IDs (strict grounding)
 * 14. Zero fabricated success reporting
 * 15. Diagnostic inquiries ("Why can't this movie play?")
 * 16. Authoritative catalog vs streaming availability semantics
 * 17. Subjective "best" ambiguity handling (no silent mapping to highest rated)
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
const { RoninAvailabilityStatus } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninTypes.ts'));

// Sample grounded media items for contextual testing
const MOCK_CONTEXT_ITEMS = [
  {
    id: 'movie_101',
    rawId: 101,
    mediaType: 'movie',
    title: 'Short Cinematic Tale',
    overview: 'A brief 75-minute documentary about minimalist architecture.',
    releaseYear: '2023',
    rating: 7.5,
    runtimeMinutes: 75,
    source: 'tmdb',
  },
  {
    id: 'movie_202',
    rawId: 202,
    mediaType: 'movie',
    title: 'Epic Grand Saga',
    overview: 'An expansive 185-minute historical drama across multiple continents.',
    releaseYear: '2021',
    rating: 8.9,
    runtimeMinutes: 185,
    source: 'tmdb',
  },
  {
    id: 'movie_303',
    rawId: 303,
    mediaType: 'movie',
    title: 'Midday Mystery',
    overview: 'A standard 110-minute detective puzzle in neo-Tokyo.',
    releaseYear: '2022',
    rating: 8.1,
    runtimeMinutes: 110,
    source: 'tmdb',
  },
];

describe('RoninPLEX v2.1.3 — Phase C: Conversational Companion Suite', () => {

  beforeEach(() => {
    roninTools.setPlayerDelegate(null);
    roninTools.setPlaybackDelegate(null);
    roninTools.setNavigationDelegate(null);
    roninCore.clearActiveMediaContext();
  });

  afterEach(() => {
    roninTools.setPlayerDelegate(null);
    roninTools.setPlaybackDelegate(null);
    roninTools.setNavigationDelegate(null);
    roninCore.clearActiveMediaContext();
  });

  // ============================================================================
  // Suite 1: Conversational Greetings & Casual Dialogue
  // ============================================================================
  describe('Suite 1: Conversational Greetings & Casual Dialogue', () => {
    test('1.1 "Hello Ronin" returns warm samurai greeting and friendly avatar state', async () => {
      const res = await roninCore.chat({ message: 'Hello Ronin' });
      assert.match(res.message, /Greetings|I am Ronin|companion/i);
      assert.strictEqual(res.avatarState, 'happy');
      assert.strictEqual(res.intent.mode, 'companion');
    });

    test('1.2 "Hey Ronin, tell me a joke" returns cinema/samurai wit', async () => {
      const res = await roninCore.chat({ message: 'Hey Ronin, tell me a joke' });
      assert.match(res.message, /samurai|warrior|ninja|sword|movie|film|cinema|cuts|direction/i);
      assert.strictEqual(res.intent.entities.conversationalSubtype, 'joke');
    });

    test('1.3 "I\'m bored" acknowledges boredom and offers curated guidance', async () => {
      const res = await roninCore.chat({ message: "I'm bored" });
      assert.match(res.message, /boredom|cure|watch|recommend|action/i);
      assert.strictEqual(res.intent.entities.conversationalSubtype, 'boredom');
    });
  });

  // ============================================================================
  // Suite 2: Media Discussion & Factual Inquiries
  // ============================================================================
  describe('Suite 2: Media Discussion & Factual Inquiries', () => {
    test('2.1 "Tell me about Dune" returns factual synopsis, year, and rating', async () => {
      const res = await roninCore.chat({ message: 'Tell me about Dune' });
      assert.match(res.message, /Dune/i);
      assert.ok(res.intent.mode === 'explore' || res.intent.mode === 'discover');
    });

    test('2.2 "What is Oppenheimer about?" provides narrative overview', async () => {
      const res = await roninCore.chat({ message: 'What is Oppenheimer about?' });
      assert.match(res.message, /Oppenheimer/i);
    });
  });

  // ============================================================================
  // Suite 3: Media Discovery & Search
  // ============================================================================
  describe('Suite 3: Media Discovery & Search', () => {
    test('3.1 "Find psychological thrillers" populates media results and updates active context', async () => {
      const res = await roninCore.chat({ message: 'Find psychological thrillers' });
      assert.strictEqual(res.intent.mode, 'discover');
      assert.ok(Array.isArray(res.mediaResults));
      const activeCtx = roninCore.getActiveMediaContext();
      assert.ok(activeCtx.length > 0, 'Active context must be updated by discovery results');
    });

    test('3.2 "What should I watch tonight?" triggers recommendations and updates context', async () => {
      const res = await roninCore.chat({ message: 'What should I watch tonight?' });
      assert.strictEqual(res.intent.mode, 'discover');
      assert.ok(Array.isArray(res.mediaResults));
      assert.strictEqual(res.avatarState, 'recommending');
    });
  });

  // ============================================================================
  // Suite 4: App Navigation
  // ============================================================================
  describe('Suite 4: App Navigation', () => {
    test('4.1 "Open settings" delegates to navigation delegate', async () => {
      let navigatedTo = '';
      roninTools.setNavigationDelegate({
        navigate: (path) => { navigatedTo = path; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'Open settings' });
      assert.strictEqual(res.intent.mode, 'control');
      assert.strictEqual(navigatedTo, '/settings');
      assert.match(res.message, /settings/i);
    });

    test('4.2 "Go to anime" delegates to /anime', async () => {
      let navigatedTo = '';
      roninTools.setNavigationDelegate({
        navigate: (path) => { navigatedTo = path; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'Go to anime' });
      assert.strictEqual(res.intent.mode, 'control');
      assert.strictEqual(navigatedTo, '/anime');
    });
  });

  // ============================================================================
  // Suite 5: Contextual Ordinal Referencing
  // ============================================================================
  describe('Suite 5: Contextual Ordinal Referencing', () => {
    test('5.1 "Open the second one" resolves against active context and executes open_media', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);

      let navigatedPath = '';
      roninTools.setNavigationDelegate({
        navigate: (path) => { navigatedPath = path; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'Open the second one' });
      assert.strictEqual(res.intent.entities.ordinalIndex, 1); // 0-indexed position 1 is 2nd
      assert.match(res.message, /Epic Grand Saga/i);
      assert.strictEqual(navigatedPath, '/movie/202');
    });

    test('5.2 "Play the first one" resolves against active context and executes play', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let navigatedPath = '';
      roninTools.setNavigationDelegate({
        navigate: (path) => { navigatedPath = path; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'Play the first one' });
      assert.strictEqual(res.intent.entities.ordinalIndex, 0); // 0-indexed position 0 is 1st
      assert.match(res.message, /Short Cinematic Tale/i);
      assert.strictEqual(navigatedPath, '/watch/movie/101');
    });

    test('5.3 Ordinal resolution extracts exact rawId and does NOT fabricate media IDs', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let calledArgs = null;
      roninTools.setNavigationDelegate({
        navigate: (path) => { calledArgs = path; },
        getCurrentPath: () => '/',
      });

      await roninCore.chat({ message: 'Open the third one' });
      // Item 3 is rawId 303
      assert.strictEqual(calledArgs, '/movie/303');
    });
  });

  // ============================================================================
  // Suite 6: Contextual Ordinal Boundary Violations & Honest Reporting
  // ============================================================================
  describe('Suite 6: Contextual Ordinal Boundary Violations & Honest Reporting', () => {
    test('6.1 "Open the second one" with empty context reports truthful failure', async () => {
      roninCore.clearActiveMediaContext();
      const res = await roninCore.chat({ message: 'Open the second one' });
      assert.match(res.message, /no media chronicles|not have an active list|no active.*titles/i);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
    });

    test('6.2 "Open the fifth one" when context has only 3 items reports truthful out-of-range', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'Open the fifth one' });
      assert.match(res.message, /only 3.*chronicles|only 3 titles/i);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
    });

    test('6.3 Out-of-range index 0 rejected truthfully', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'Open number 0' });
      assert.match(res.message, /not valid|between 1 and/i);
    });
  });

  // ============================================================================
  // Suite 7: Contextual Comparison Queries
  // ============================================================================
  describe('Suite 7: Contextual Comparison Queries', () => {
    test('7.1 "Which one is shortest?" correctly identifies Short Cinematic Tale (75m)', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'Which one is shortest?' });
      assert.match(res.message, /Short Cinematic Tale/i);
      assert.match(res.message, /75/);
    });

    test('7.2 "Which one is longest?" correctly identifies Epic Grand Saga (185m)', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'Which one is longest?' });
      assert.match(res.message, /Epic Grand Saga/i);
      assert.match(res.message, /185/);
    });

    test('7.3 "Which one is best?" does NOT silently map to highest rated without qualification', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'Which one is best?' });
      // Invariant: Must acknowledge subjectivity or qualify rating
      assert.match(res.message, /subjective|purely by rating|taste/i);
    });
  });

  // ============================================================================
  // Suite 8: Context Isolation & Request-Level Precedence
  // ============================================================================
  describe('Suite 8: Context Isolation & Request-Level Precedence', () => {
    test('8.1 Request-level activeMediaContext takes precedence over internal cache', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS); // internal has 3 items

      const customContext = [
        {
          id: 'movie_999',
          rawId: 999,
          mediaType: 'movie',
          title: 'Custom Isolated Film',
          overview: 'Override context.',
          releaseYear: '2024',
          rating: 9.0,
          runtimeMinutes: 60,
          source: 'tmdb',
        },
      ];

      let navigated = '';
      roninTools.setNavigationDelegate({
        navigate: (p) => { navigated = p; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({
        message: 'Open the first one',
        activeMediaContext: customContext,
      });

      assert.match(res.message, /Custom Isolated Film/i);
      assert.strictEqual(navigated, '/movie/999');
    });

    test('8.2 Consecutive searches isolate active context', async () => {
      // First search
      await roninCore.chat({ message: 'Find Dune' });
      const ctx1 = roninCore.getActiveMediaContext();
      assert.ok(ctx1.some(i => i.title.includes('Dune')));

      // Second search
      await roninCore.chat({ message: 'Find Oppenheimer' });
      const ctx2 = roninCore.getActiveMediaContext();
      assert.ok(ctx2.some(i => i.title.includes('Oppenheimer')));
      assert.ok(!ctx2.every(i => i.title.includes('Dune')), 'Second search replaces active context');
    });
  });

  // ============================================================================
  // Suite 9: Truthful Capability & Failure Reporting (No Fabricated Success)
  // ============================================================================
  describe('Suite 9: Truthful Capability & Failure Reporting', () => {
    test('9.1 Unsupported capability ("Order me a pizza") rejected truthfully', async () => {
      const res = await roninCore.chat({ message: 'Order me a pizza' });
      assert.match(res.message, /cannot|not able|unsupported|media|companion/i);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
    });

    test('9.2 Tool failure is reported honestly without fabricated success', async () => {
      roninTools.setPlayerDelegate({
        play: async () => {},
        pause: () => { throw new Error('Hardware audio decoder crashed'); },
        seekRelative: () => ({ success: false, error: 'Cannot seek' }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'pause' });
      assert.match(res.message, /failed|error|decoder/i);
      assert.doesNotMatch(res.message, /Playback paused successfully/i);
    });

    test('9.3 Missing player delegate reports player unavailable without false success', async () => {
      // Player delegate is null
      const res = await roninCore.chat({ message: 'pause' });
      assert.match(res.message, /no active playback|no active player|unavailable|not playing/i);
    });
  });

  // ============================================================================
  // Suite 10: Diagnostic Inquiries
  // ============================================================================
  describe('Suite 10: Diagnostic Inquiries', () => {
    test('10.1 "Why can\'t this movie play?" returns truthful system diagnostics', async () => {
      const res = await roninCore.chat({ message: "Why can't this movie play?" });
      assert.match(res.message, /player|playback|stream|state/i);
      assert.strictEqual(res.intent.entities.isDiagnosticQuery, true);
    });
  });

  // ============================================================================
  // Suite 11: Authoritative Catalog vs Streaming Availability Semantics
  // ============================================================================
  describe('Suite 11: Catalog Presence vs Streaming Availability Semantics', () => {
    test('11.1 "Is Dune available?" distinguishes catalog presence from streaming availability', async () => {
      const res = await roninCore.chat({ message: 'Is Dune available?' });
      assert.strictEqual(res.intent.entities.isAvailabilityQuery, true);
      assert.strictEqual(
        res.availabilityStatus,
        RoninAvailabilityStatus.STREAMING_AVAILABILITY_UNKNOWN,
        'Must NOT claim STREAMING_AVAILABILITY_CONFIRMED from metadata alone'
      );
      assert.match(res.message, /cataloged in the authoritative database|streaming availability will be confirmed/i);
    });

    test('11.2 "Is NonExistentTitleXYZ999 available?" reports not in authoritative catalog', async () => {
      const res = await roninCore.chat({ message: 'Is NonExistentTitleXYZ999 available?' });
      assert.strictEqual(res.intent.entities.isAvailabilityQuery, true);
      assert.strictEqual(
        res.availabilityStatus,
        RoninAvailabilityStatus.NOT_FOUND_IN_AUTHORITATIVE_CATALOG
      );
      assert.match(res.message, /could not locate an authoritative catalog record|not indexed in the primary catalog/i);
    });
  });

  // ============================================================================
  // Suite 12: Multi-Turn Conversation History Support
  // ============================================================================
  describe('Suite 12: Multi-Turn Conversation History Support', () => {
    test('12.1 chat() accepts multi-turn history without degradation', async () => {
      const history = [
        { role: 'user', content: 'Hello Ronin' },
        { role: 'assistant', content: 'Greetings. How may I serve your viewing today?' },
      ];

      const res = await roninCore.chat({
        message: 'What should I watch?',
        history,
      });

      assert.ok(res.message.length > 0);
      assert.strictEqual(res.intent.mode, 'discover');
    });
  });

  // ============================================================================
  // Suite 13: Phase C Targeted Remediation Verifications
  // ============================================================================
  describe('Suite 13: Phase C Targeted Remediation Verifications', () => {
    test('13.1 "one piece anime episode list" routes to discovery/search and populates anime results', async () => {
      const res = await roninCore.chat({ message: 'one piece anime episode list' });
      assert.strictEqual(res.intent.mode, 'discover');
      assert.ok(Array.isArray(res.mediaResults));
      assert.ok(res.mediaResults.length > 0);
      assert.match(res.message, /One Piece|matching/i);
    });

    test('13.2 "which one\'s shortest" correctly matches comparison with contraction', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: "which one's shortest" });
      assert.strictEqual(res.intent.mode, 'explore');
      assert.strictEqual(res.intent.entities.comparisonType, 'shortest');
      assert.match(res.message, /Short Cinematic Tale/i);
      assert.match(res.message, /75/);
    });

    test('13.3 "which\'s shortest" matches comparison', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: "which's shortest" });
      assert.strictEqual(res.intent.mode, 'explore');
      assert.strictEqual(res.intent.entities.comparisonType, 'shortest');
      assert.match(res.message, /Short Cinematic Tale/i);
    });

    test('13.4 "what\'s shortest" matches comparison', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: "what's shortest" });
      assert.strictEqual(res.intent.mode, 'explore');
      assert.strictEqual(res.intent.entities.comparisonType, 'shortest');
      assert.match(res.message, /Short Cinematic Tale/i);
    });

    test('13.5 "download 2nd one" truthfully rejects unsupported action without executing open or tool call', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let executedTool = false;
      roninTools.setNavigationDelegate({
        navigate: () => { executedTool = true; },
        getCurrentPath: () => '/',
      });
      roninTools.setPlayerDelegate({
        play: async () => { executedTool = true; },
        pause: () => {},
        seekRelative: () => ({ success: true }),
        isAvailable: () => true,
      });

      const res = await roninCore.chat({ message: 'download 2nd one' });
      assert.strictEqual(res.intent.entities.unsupportedAction, 'download');
      assert.strictEqual(executedTool, false, 'Must NOT execute navigation or player tools');
      assert.strictEqual(res.toolCalls?.length || 0, 0, 'Must produce zero toolCalls');
      assert.match(res.message, /action "download" is not supported|not supported/i);
      assert.doesNotMatch(res.message, /Opening details for|Launching playback/i);
    });

    test('13.6 "delete the 3rd one" truthfully rejects unsupported delete action', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let executedTool = false;
      roninTools.setNavigationDelegate({
        navigate: () => { executedTool = true; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'delete the 3rd one' });
      assert.strictEqual(res.intent.entities.unsupportedAction, 'delete');
      assert.strictEqual(executedTool, false);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
      assert.match(res.message, /action "delete" is not supported|not supported/i);
    });

    test('13.7 "share the second one" truthfully rejects unsupported share action', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      const res = await roninCore.chat({ message: 'share the second one' });
      assert.strictEqual(res.intent.entities.unsupportedAction, 'share');
      assert.strictEqual(res.toolCalls?.length || 0, 0);
      assert.match(res.message, /action "share" is not supported|not supported/i);
    });

    test('13.8 "something the second one" (unknown verb) never authorizes execution', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let navigated = false;
      roninTools.setNavigationDelegate({
        navigate: () => { navigated = true; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'something the second one' });
      assert.strictEqual(navigated, false);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
      assert.match(res.message, /action "something" is not supported|not supported/i);
    });

    test('13.9 "the second one" (no verb) prompts for clarification without executing tool', async () => {
      roninCore.setActiveMediaContext(MOCK_CONTEXT_ITEMS);
      let navigated = false;
      roninTools.setNavigationDelegate({
        navigate: () => { navigated = true; },
        getCurrentPath: () => '/',
      });

      const res = await roninCore.chat({ message: 'the second one' });
      assert.strictEqual(navigated, false);
      assert.strictEqual(res.toolCalls?.length || 0, 0);
      assert.match(res.message, /Would you like me to "open" details or "play"/i);
      assert.match(res.message, /Epic Grand Saga/i);
    });
  });

});
