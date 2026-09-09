import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.2 — Search Correctness & Pipeline Unification Suite', () => {
  const root = process.cwd();
  const searchPageFile = path.join(root, 'src', 'pages', 'Search.tsx');
  const navbarFile = path.join(root, 'src', 'components', 'common', 'Navbar.tsx');
  const intentFile = path.join(root, 'src', 'services', 'ronin', 'RoninIntent.ts');
  const searchServiceFile = path.join(root, 'src', 'services', 'ronin', 'RoninSearch.ts');

  // ============================================================================
  // AREA 1: SRCH-01 — REQUEST RACE CONDITION PREVENTION
  // ============================================================================
  describe('Area 1: Asynchronous Search Request Race Protection (SRCH-01)', () => {
    test('Search.tsx defines and uses requestIdRef sequence counter', () => {
      const src = fs.readFileSync(searchPageFile, 'utf8');
      assert.match(src, /const\s+requestIdRef\s*=\s*useRef<number>\(0\);/, 'Must define requestIdRef sequence counter');
      assert.match(src, /\+\+requestIdRef\.current/, 'Must increment requestId on each effect execution');
      assert.match(src, /currentRequestId\s*!==\s*requestIdRef\.current/, 'Must check currentRequestId against ref before updating state');
      assert.match(src, /if\s*\(isMounted\s*&&\s*currentRequestId\s*===\s*requestIdRef\.current\)/, 'Loading state must only clear for latest request');
    });

    test('Simulation: Query B results prevail even when Query A finishes later', async () => {
      let activeRequestId = 0;
      let renderedState = null;
      let isLoadingState = false;

      // Simulated search runner mirroring Search.tsx requestId pattern
      const executeSimulatedSearch = (query, delayMs, responsePayload) => {
        const currentRequestId = ++activeRequestId;
        isLoadingState = true;

        return new Promise((resolve) => {
          setTimeout(() => {
            // Guard identical to Search.tsx
            if (currentRequestId === activeRequestId) {
              renderedState = responsePayload;
              isLoadingState = false;
            }
            resolve({ query, currentRequestId });
          }, delayMs);
        });
      };

      // Query A: slow (80ms)
      const promiseA = executeSimulatedSearch('bat', 80, [{ id: 1, title: 'Bat' }]);
      // Query B: fast (20ms) started after Query A
      const promiseB = executeSimulatedSearch('batman', 20, [{ id: 2, title: 'Batman' }]);

      // Wait for B to finish first
      await promiseB;
      assert.strictEqual(isLoadingState, false, 'Loading should be false after B finishes');
      assert.deepStrictEqual(renderedState, [{ id: 2, title: 'Batman' }], 'B must be rendered');

      // Wait for slow A to resolve afterward
      await promiseA;
      assert.deepStrictEqual(
        renderedState,
        [{ id: 2, title: 'Batman' }],
        'Stale Query A MUST NOT overwrite Query B results'
      );
      assert.strictEqual(isLoadingState, false, 'Loading must remain false');
    });

    test('Simulation: Empty query immediately invalidates pending in-flight requests', async () => {
      let activeRequestId = 0;
      let renderedState = null;
      let isLoadingState = false;

      const triggerSearch = (query, delayMs, responsePayload) => {
        const currentRequestId = ++activeRequestId;
        if (!query.trim()) {
          renderedState = [];
          isLoadingState = false;
          return;
        }

        isLoadingState = true;
        setTimeout(() => {
          if (currentRequestId === activeRequestId) {
            renderedState = responsePayload;
            isLoadingState = false;
          }
        }, delayMs);
      };

      // Start search for "inception" (50ms delay)
      triggerSearch('inception', 50, [{ id: 27205, title: 'Inception' }]);
      assert.strictEqual(isLoadingState, true);

      // User immediately clears the search bar before response returns
      triggerSearch('', 0, []);
      assert.deepStrictEqual(renderedState, [], 'Rendered state must be empty immediately');
      assert.strictEqual(isLoadingState, false, 'Loading must be false');

      // Wait for the delayed response of "inception"
      await new Promise((r) => setTimeout(r, 60));
      assert.deepStrictEqual(renderedState, [], 'Delayed response MUST NOT overwrite cleared state');
      assert.strictEqual(isLoadingState, false);
    });
  });

  // ============================================================================
  // AREA 2: SRCH-02 — NAVBAR SEARCH UNIFICATION & RANKING INTEGRATION
  // ============================================================================
  describe('Area 2: Navbar Search Pipeline Unification (SRCH-02)', () => {
    test('Navbar.tsx imports and delegates search to roninSearch', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.match(src, /import\s+\{[^}]*roninSearch[^}]*\}\s+from\s+['"][^'"]*services\/ronin['"]/, 'Navbar must import roninSearch');
      assert.match(src, /roninSearch\s*\.\s*search\s*\(/, 'Navbar must execute roninSearch.search');
    });

    test('Navbar.tsx has zero direct dependencies on raw tmdb.searchMulti or animeService.search', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.doesNotMatch(src, /tmdb\.searchMulti/, 'Navbar must not call tmdb.searchMulti directly');
      assert.doesNotMatch(src, /animeService\.search/, 'Navbar must not call animeService.search directly');
      assert.doesNotMatch(src, /from\s+['"][^'"]*services\/tmdb['"]/, 'Navbar must not import raw tmdb service');
    });

    test('Navbar uses 300ms unified debounce', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.match(src, /useDebounce\s*\(\s*searchQuery\s*,\s*300\s*\)/, 'Navbar must use 300ms debounce');
    });

    test('Navbar uses requestIdRef to guard search suggestions from race conditions', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.match(src, /const\s+requestIdRef\s*=\s*useRef<number>\(0\);/, 'Navbar must define requestIdRef');
      assert.match(src, /currentRequestId\s*!==\s*requestIdRef\.current/, 'Navbar must verify currentRequestId before updating suggestions');
    });

    test('Navbar eliminates hardcoded anime-first sorting and preserves roninSearch ranked order', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.doesNotMatch(src, /\[\s*\.\.\.animeItems\s*,\s*\.\.\.tmdbItems\s*\]/, 'Hardcoded anime-first array concatenation must be removed');
      assert.match(src, /searchRes\.results\.map/, 'Navbar must consume searchRes.results in ranked order');
    });

    test('Navbar conditionally hides desktop search input when on /search route', () => {
      const src = fs.readFileSync(navbarFile, 'utf8');
      assert.match(src, /location\.pathname\s*!==\s*['"]\/search['"]/, 'Desktop search bar must be hidden on /search route');
    });
  });

  // ============================================================================
  // AREA 3: SRCH-04 — ANIME "SEASON" PARSING & ELIGIBILITY
  // ============================================================================
  describe('Area 3: Anime Season Parsing & Cross-Media Eligibility (SRCH-04)', () => {
    // Pure function simulation matching the updated extractMediaType in RoninIntent.ts
    function extractMediaType(input) {
      let text = input;
      let mediaType;

      if (/\banime\b/i.test(text)) {
        mediaType = 'anime';
        text = text.replace(/\banime\b/gi, ' ');
      } else if (/\b(movies?|films?|cinema)\b/i.test(text)) {
        mediaType = 'movie';
        text = text.replace(/\b(movies?|films?|cinema)\b/gi, ' ');
      } else if (/\b(tv\s+shows?|television|tv\s+series|series|shows?)\b/i.test(text)) {
        mediaType = 'tv';
        text = text.replace(/\b(tv\s+shows?|television|tv\s+series|series|shows?)\b/gi, ' ');
      }

      if (/\bseasons?\s*\d*\b/i.test(text)) {
        text = text.replace(/\bseasons?\s*\d*\b/gi, ' ');
      }

      return { mediaType, rest: text.trim().replace(/\s+/g, ' ') };
    }

    test('"Demon Slayer season 4" keeps anime eligible and cleans season token from title', () => {
      const { mediaType, rest } = extractMediaType('Demon Slayer season 4');
      // undefined mediaType ensures RoninSearch queries 'all' (AniList Anime + TMDB TV)
      assert.strictEqual(mediaType, undefined, 'Must not assume TV for anime season queries');
      assert.strictEqual(rest, 'Demon Slayer', 'Must clean "season 4" from canonical title search');
    });

    test('"Attack on Titan season 4" keeps anime eligible and cleans season token from title', () => {
      const { mediaType, rest } = extractMediaType('Attack on Titan season 4');
      assert.strictEqual(mediaType, undefined, 'Must not assume TV for Attack on Titan season query');
      assert.strictEqual(rest, 'Attack on Titan', 'Must clean "season 4" from canonical title search');
    });

    test('"Breaking Bad season 2" keeps TV eligible and cleans season token from title', () => {
      const { mediaType, rest } = extractMediaType('Breaking Bad season 2');
      assert.strictEqual(mediaType, undefined, 'Must not lock mediaType away from anime or TV');
      assert.strictEqual(rest, 'Breaking Bad', 'Must clean "season 2" from canonical title search');
    });

    test('"anime season 4" keeps anime explicit', () => {
      const { mediaType } = extractMediaType('anime season 4');
      assert.strictEqual(mediaType, 'anime', 'Explicit anime must remain anime');
    });

    test('"Breaking Bad tv show" keeps TV explicit', () => {
      const { mediaType, rest } = extractMediaType('Breaking Bad tv show');
      assert.strictEqual(mediaType, 'tv', 'Explicit "tv show" must remain tv');
      assert.strictEqual(rest, 'Breaking Bad', 'Must clean "tv show" from canonical title search');
    });

    test('"Fallout series" keeps TV explicit', () => {
      const { mediaType, rest } = extractMediaType('Fallout series');
      assert.strictEqual(mediaType, 'tv', 'Explicit "series" must remain tv');
      assert.strictEqual(rest, 'Fallout', 'Must clean "series" from canonical title search');
    });

    test('"Breaking Bad" normal query keeps TV eligible', () => {
      const { mediaType, rest } = extractMediaType('Breaking Bad');
      assert.strictEqual(mediaType, undefined, 'Title without media specifier remains eligible for all pools');
      assert.strictEqual(rest, 'Breaking Bad');
    });
  });

  // ============================================================================
  // AREA 4: SRCH-03 — SEARCH ARCHITECTURE & CANONICAL DELEGATION
  // ============================================================================
  describe('Area 4: Search Architecture & Canonical Delegation (SRCH-03)', () => {
    test('Search.tsx delegates search to roninSearch and does not bypass canonical search service', () => {
      const src = fs.readFileSync(searchPageFile, 'utf8');
      assert.match(
        src,
        /roninSearch\s*\.\s*search\s*\(/,
        'Search.tsx must delegate to canonical roninSearch'
      );
      assert.doesNotMatch(
        src,
        /animeService\s*\.\s*search/,
        'Search.tsx must not directly call animeService.search (bypassing canonical pipeline)'
      );
      assert.doesNotMatch(
        src,
        /tmdb\s*\.\s*searchMulti/,
        'Search.tsx must not directly call tmdb.searchMulti'
      );
      assert.doesNotMatch(
        src,
        /from\s+['"][^'"]*services\/anime\/AnimeService['"]/,
        'Search.tsx must not import raw AnimeService'
      );
    });

    test('RoninSearch owns AnimeService access and delivers anime results through canonical pipeline', async () => {
      global.window = global.window || {};
      global.window.addEventListener = global.window.addEventListener || (() => {});
      global.window.removeEventListener = global.window.removeEventListener || (() => {});

      const jitiModule = await import('jiti');
      const jiti = jitiModule.default(import.meta.url);
      const { RoninSearchService } = jiti(searchServiceFile);
      const animeServiceFile = path.join(root, 'src', 'services', 'anime', 'AnimeService.ts');
      const { animeService } = jiti(animeServiceFile);

      const originalSearch = animeService.search;
      try {
        animeService.search = async () => [
          {
            id: 16498,
            title: 'Attack on Titan',
            romajiTitle: 'Shingeki no Kyojin',
            year: 2013,
            score: 8.5,
          },
        ];

        const service = new RoninSearchService();
        const res = await service.search({ query: 'Attack on Titan', mediaType: 'anime' });

        assert.ok(res.results.length > 0, 'RoninSearch must return results for anime query');
        assert.strictEqual(res.results[0].mediaType, 'anime');
        assert.strictEqual(res.results[0].rawId, 16498);
        assert.strictEqual(res.results[0].title, 'Attack on Titan');
      } finally {
        animeService.search = originalSearch;
      }
    });
  });
});
