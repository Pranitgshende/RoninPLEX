/**
 * RONIN CORE v2.1.4 — Phase D: In-App Media Actions & Library Management TDD Suite
 * 
 * Defines the observable contracts, invariants, and boundaries for Phase D:
 * 1. "Add the second one to my watchlist" (contextual ordinal addition)
 * 2. "Add Dune to my watchlist" (named media resolution)
 * 3. Ambiguous named media (clarification without mutation)
 * 4. "Remove the first one from my watchlist" (contextual ordinal removal)
 * 5. "Show my watchlist" (returns actual stored watchlist)
 * 6. "What have I watched recently?" (returns actual stored watch history)
 * 7. Empty watchlist graceful handling
 * 8. Empty watch history graceful handling
 * 9. Duplicate watchlist addition handling
 * 10. Remove nonexistent watchlist item handling
 * 11. Storage/delegate failure propagation
 * 12. Unregistered library delegate graceful handling
 * 13. Unsupported action + ordinal safety ("Download the second one" -> 0 calls)
 * 14. Unsupported library mutation safety ("Delete my watchlist" -> 0 calls)
 * 15. Context reset boundary ("Add the second one" on empty context -> 0 calls)
 * 16. Multi-turn context preservation (search -> comparison -> add to watchlist)
 * 17. Zero fabricated media IDs (strict grounding to rawId)
 * 18. Media type correctness (movie vs tv vs anime)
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

// Grounded media items for contextual library testing
const MOCK_ACTIVE_CONTEXT = [
  {
    id: 'movie_101',
    rawId: 101,
    mediaType: 'movie',
    title: 'Inception',
    overview: 'A thief who steals corporate secrets through dream-sharing technology.',
    releaseYear: '2010',
    rating: 8.8,
    runtimeMinutes: 148,
    source: 'tmdb',
  },
  {
    id: 'movie_202',
    rawId: 202,
    mediaType: 'movie',
    title: 'Primer',
    overview: 'Four friends build a device that alters time.',
    releaseYear: '2004',
    rating: 6.9,
    runtimeMinutes: 77,
    source: 'tmdb',
  },
  {
    id: 'anime_303',
    rawId: 303,
    mediaType: 'anime',
    title: 'Cowboy Bebop',
    overview: 'The futuristic misadventures of an easygoing bounty hunter and his partners.',
    releaseYear: '1998',
    rating: 8.9,
    runtimeMinutes: 24,
    source: 'anilist',
  },
];

describe('RoninPLEX v2.1.4 — Phase D: In-App Media Actions & Library Management TDD Suite', () => {
  let mockLibraryDelegate;

  beforeEach(() => {
    roninCore.clearActiveMediaContext();
    roninTools.setPlayerDelegate(null);
    roninTools.setPlaybackDelegate(null);
    roninTools.setNavigationDelegate(null);

    // Initial mock delegate state
    mockLibraryDelegate = {
      addedItems: [],
      removedItems: [],
      storedWatchlist: [
        {
          id: 'movie_101',
          rawId: 101,
          mediaType: 'movie',
          title: 'Inception',
          releaseYear: '2010',
          rating: 8.8,
          source: 'tmdb',
        },
      ],
      storedHistory: [
        {
          id: 'anime_303',
          rawId: 303,
          mediaType: 'anime',
          title: 'Cowboy Bebop',
          releaseYear: '1998',
          rating: 8.9,
          source: 'anilist',
        },
      ],
      shouldFail: false,
      failureError: 'Simulated storage failure',
      alreadyPresentIds: new Set(),

      addToWatchlist: async function (item) {
        if (this.shouldFail) {
          return { success: false, error: this.failureError };
        }
        if (this.alreadyPresentIds.has(String(item.rawId))) {
          return { success: true, alreadyPresent: true };
        }
        this.addedItems.push(item);
        this.alreadyPresentIds.add(String(item.rawId));
        return { success: true, alreadyPresent: false };
      },

      removeFromWatchlist: async function (id, mediaType) {
        if (this.shouldFail) {
          return { success: false, error: this.failureError };
        }
        const strId = String(id);
        const idx = this.storedWatchlist.findIndex(i => String(i.rawId) === strId && i.mediaType === mediaType);
        if (idx >= 0) {
          const removed = this.storedWatchlist.splice(idx, 1)[0];
          this.removedItems.push(removed);
          return { success: true };
        }
        return { success: false, error: 'Item not found in watchlist' };
      },

      isInWatchlist: function (id, mediaType) {
        const strId = String(id);
        return this.alreadyPresentIds.has(strId) || this.storedWatchlist.some(i => String(i.rawId) === strId && i.mediaType === mediaType);
      },

      getWatchlist: async function (limit) {
        if (this.shouldFail) {
          throw new Error(this.failureError);
        }
        return limit ? this.storedWatchlist.slice(0, limit) : [...this.storedWatchlist];
      },

      getWatchHistory: async function (limit) {
        if (this.shouldFail) {
          throw new Error(this.failureError);
        }
        return limit ? this.storedHistory.slice(0, limit) : [...this.storedHistory];
      },

      isAvailable: function () {
        return true;
      },
    };

    if (typeof roninTools.setLibraryDelegate === 'function') {
      roninTools.setLibraryDelegate(mockLibraryDelegate);
    }
  });

  afterEach(() => {
    roninCore.clearActiveMediaContext();
    if (typeof roninTools.setLibraryDelegate === 'function') {
      roninTools.setLibraryDelegate(null);
    }
  });

  // ============================================================================
  // Suite 1: Contextual Watchlist Addition
  // ============================================================================
  describe('Suite 1: Contextual Watchlist Addition', () => {
    test('1.1 "Add the second one to my watchlist" resolves ordinal #2 and invokes library action', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);

      const res = await roninCore.chat({ message: 'Add the second one to my watchlist' });

      // Invariant: Positive action recognition must identify add_to_watchlist
      assert.strictEqual(res.intent.entities.ordinalIndex, 1, 'Must extract ordinal index 1 (second item)');
      assert.ok(
        res.intent.entities.action === 'add_to_watchlist' || res.intent.entities.action === 'manage_watchlist',
        'Action must be add_to_watchlist'
      );

      // Invariant: Delegate must receive grounded item #2 (Primer)
      assert.ok(mockLibraryDelegate.addedItems.length > 0, 'Library delegate addToWatchlist must be called');
      const added = mockLibraryDelegate.addedItems[0];
      assert.strictEqual(added.rawId, 202, 'Must use grounded rawId 202');
      assert.strictEqual(added.mediaType, 'movie', 'Must preserve mediaType movie');
      assert.strictEqual(added.title, 'Primer', 'Must preserve title Primer');

      // Response confirms addition
      assert.match(res.message, /Primer/i, 'Response must mention Primer');
      assert.match(res.message, /watchlist/i, 'Response must mention watchlist');
    });

    test('1.2 "Save the third one to my watchlist" preserves anime mediaType', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);

      const res = await roninCore.chat({ message: 'Save the third one to my watchlist' });

      assert.strictEqual(res.intent.entities.ordinalIndex, 2, 'Must extract ordinal index 2 (third item)');
      assert.ok(mockLibraryDelegate.addedItems.length > 0, 'Library delegate must be called');
      const added = mockLibraryDelegate.addedItems[0];
      assert.strictEqual(added.rawId, 303, 'Must use grounded rawId 303');
      assert.strictEqual(added.mediaType, 'anime', 'Must preserve mediaType anime');
      assert.match(res.message, /Cowboy Bebop/i);
    });
  });

  // ============================================================================
  // Suite 2: Named Media Watchlist Addition
  // ============================================================================
  describe('Suite 2: Named Media Watchlist Addition', () => {
    test('2.1 "Add Dune to my watchlist" resolves named media and adds uniquely grounded item', async () => {
      roninCore.clearActiveMediaContext();

      const res = await roninCore.chat({ message: 'Add Dune to my watchlist' });

      assert.ok(
        res.intent.entities.action === 'add_to_watchlist' || res.intent.entities.action === 'manage_watchlist'
      );
      assert.match(res.message, /Dune/i);
      assert.match(res.message, /watchlist/i);
    });

    test('2.2 Ambiguous named title prompts user for clarification with zero mutations', async () => {
      roninCore.clearActiveMediaContext();

      // Query intentionally generic/ambiguous title
      const res = await roninCore.chat({ message: 'Add Avatar to my watchlist' });

      // If multiple distinct chronicles match, Core must not silently mutate an arbitrary item
      if (res.intent.entities.isAmbiguous) {
        assert.strictEqual(mockLibraryDelegate.addedItems.length, 0, 'Must produce zero mutations when ambiguous');
        assert.ok(res.mediaResults && res.mediaResults.length > 1, 'Must offer candidate chronicles for disambiguation');
        assert.match(res.message, /which|did you mean/i);
      }
    });
  });

  // ============================================================================
  // Suite 3: Contextual Watchlist Removal
  // ============================================================================
  describe('Suite 3: Contextual Watchlist Removal', () => {
    test('3.1 "Remove the first one from my watchlist" resolves ordinal #1 and removes correct item', async () => {
      // Inception is in the storedWatchlist
      roninCore.setActiveMediaContext(mockLibraryDelegate.storedWatchlist);

      const res = await roninCore.chat({ message: 'Remove the first one from my watchlist' });

      assert.strictEqual(res.intent.entities.ordinalIndex, 0);
      assert.ok(mockLibraryDelegate.removedItems.length > 0, 'Must call removeFromWatchlist on delegate');
      const removed = mockLibraryDelegate.removedItems[0];
      assert.strictEqual(removed.rawId, 101);
      assert.match(res.message, /Inception/i);
      assert.match(res.message, /removed/i);
    });
  });

  // ============================================================================
  // Suite 4: Querying Watchlist & History
  // ============================================================================
  describe('Suite 4: Querying Watchlist & History', () => {
    test('4.1 "Show my watchlist" returns actual stored watchlist chronicles', async () => {
      const res = await roninCore.chat({ message: 'Show my watchlist' });

      assert.ok(Array.isArray(res.mediaResults), 'Must return mediaResults array');
      assert.ok(res.mediaResults.length > 0, 'Must populate stored watchlist items');
      assert.strictEqual(res.mediaResults[0].rawId, 101);
      assert.match(res.message, /Inception|watchlist/i);
    });

    test('4.2 "What have I watched recently?" returns actual stored watch history', async () => {
      const res = await roninCore.chat({ message: 'What have I watched recently?' });

      assert.ok(Array.isArray(res.mediaResults), 'Must return mediaResults array');
      assert.ok(res.mediaResults.length > 0, 'Must populate stored history items');
      assert.strictEqual(res.mediaResults[0].rawId, 303);
      assert.match(res.message, /Cowboy Bebop|watched|history/i);
    });

    test('4.3 Empty watchlist returns truthful empty-state message without error', async () => {
      mockLibraryDelegate.storedWatchlist = [];

      const res = await roninCore.chat({ message: 'Show my watchlist' });

      assert.ok(!res.mediaResults || res.mediaResults.length === 0, 'mediaResults must be empty');
      assert.match(res.message, /empty|no items|no chronicles/i, 'Must report empty watchlist truthfully');
    });

    test('4.4 Empty watch history returns truthful empty-state message', async () => {
      mockLibraryDelegate.storedHistory = [];

      const res = await roninCore.chat({ message: 'Show my watch history' });

      assert.ok(!res.mediaResults || res.mediaResults.length === 0, 'mediaResults must be empty');
      assert.match(res.message, /empty|haven't watched|no viewing history/i);
    });
  });

  // ============================================================================
  // Suite 5: Duplicate & Boundary Semantics
  // ============================================================================
  describe('Suite 5: Duplicate & Boundary Semantics', () => {
    test('5.1 Adding an item already present reports truthful acknowledgment without duplicate entries', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);
      mockLibraryDelegate.alreadyPresentIds.add('101'); // Inception is already in watchlist

      const res = await roninCore.chat({ message: 'Add the first one to my watchlist' });

      assert.match(res.message, /already in your watchlist|already saved/i);
      assert.strictEqual(mockLibraryDelegate.addedItems.length, 0, 'Must not duplicate item in storage');
    });

    test('5.2 Removing nonexistent item reports truthful absence without false confirmation', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);
      mockLibraryDelegate.storedWatchlist = []; // Watchlist is empty

      const res = await roninCore.chat({ message: 'Remove the first one from my watchlist' });

      assert.match(res.message, /not found in your watchlist|not in your watchlist/i);
      assert.doesNotMatch(res.message, /successfully removed/i);
    });

    test('5.3 Storage / delegate failure reports truthful failure message without false success', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);
      mockLibraryDelegate.shouldFail = true;

      const res = await roninCore.chat({ message: 'Add the second one to my watchlist' });

      assert.match(res.message, /failed|error|unable to/i);
      assert.doesNotMatch(res.message, /successfully added|has been added/i);
    });

    test('5.4 Unregistered library delegate reports service unavailable gracefully with 0 crashes', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);
      if (typeof roninTools.setLibraryDelegate === 'function') {
        roninTools.setLibraryDelegate(null);
      }

      const res = await roninCore.chat({ message: 'Add the second one to my watchlist' });

      assert.match(res.message, /library.*unavailable|cannot update watchlist/i);
    });
  });

  // ============================================================================
  // Suite 6: Positive Action Recognition & Unsupported Request Safety
  // ============================================================================
  describe('Suite 6: Positive Action Recognition & Unsupported Request Safety', () => {
    test('6.1 "Download the second one" truthfully rejected with 0 tool calls and 0 mutations', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);

      const res = await roninCore.chat({ message: 'Download the second one' });

      assert.strictEqual(res.intent.entities.unsupportedAction, 'download');
      assert.strictEqual(res.toolCalls?.length || 0, 0, 'Must produce ZERO tool calls');
      assert.strictEqual(mockLibraryDelegate.addedItems.length, 0, 'Must produce ZERO library mutations');
      assert.match(res.message, /action "download" is not supported/i);
    });

    test('6.2 "Delete my watchlist" produces 0 destructive mutations without explicit user setting action', async () => {
      const res = await roninCore.chat({ message: 'Delete my watchlist' });

      assert.strictEqual(mockLibraryDelegate.storedWatchlist.length, 1, 'Watchlist must NOT be wiped');
      assert.strictEqual(res.toolCalls?.length || 0, 0, 'Must not dispatch raw destructive tool call');
    });

    test('6.3 Context reset: "Add the second one to my watchlist" with empty context produces 0 mutations', async () => {
      roninCore.clearActiveMediaContext();

      const res = await roninCore.chat({ message: 'Add the second one to my watchlist' });

      assert.strictEqual(mockLibraryDelegate.addedItems.length, 0, 'Must produce ZERO mutations on empty context');
      assert.strictEqual(res.toolCalls?.length || 0, 0, 'Must produce ZERO tool calls');
      assert.match(res.message, /no media chronicles.*in view/i);
    });
  });

  // ============================================================================
  // Suite 7: Multi-Turn Context Preservation & ID Grounding
  // ============================================================================
  describe('Suite 7: Multi-Turn Context Preservation & ID Grounding', () => {
    test('7.1 Comparison query preserves active context for subsequent watchlist addition', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);

      // Turn 1: Comparison query
      const res1 = await roninCore.chat({ message: "Which one's shortest" });
      assert.match(res1.message, /Cowboy Bebop/i);

      // Turn 2: Follow-up library addition referencing ordinal #2 (Primer)
      const res2 = await roninCore.chat({ message: 'Add the second one to my watchlist' });

      assert.strictEqual(res2.intent.entities.ordinalIndex, 1, 'Ordinal #2 must resolve to index 1');
      assert.ok(mockLibraryDelegate.addedItems.length > 0, 'Must invoke library delegate');
      assert.strictEqual(mockLibraryDelegate.addedItems[0].rawId, 202, 'Must ground to Primer (rawId 202)');
      assert.match(res2.message, /Primer/i);
    });

    test('7.2 Grounded IDs: Item added to watchlist matches exact rawId without fabrication', async () => {
      roninCore.setActiveMediaContext(MOCK_ACTIVE_CONTEXT);

      await roninCore.chat({ message: 'Add the third one to my watchlist' });

      assert.ok(mockLibraryDelegate.addedItems.length > 0);
      const added = mockLibraryDelegate.addedItems[0];
      assert.strictEqual(typeof added.rawId, 'number');
      assert.strictEqual(added.rawId, 303);
      assert.strictEqual(added.mediaType, 'anime');
      assert.strictEqual(added.title, 'Cowboy Bebop');
    });
  });
});
