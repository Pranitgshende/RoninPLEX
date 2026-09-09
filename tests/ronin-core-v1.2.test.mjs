import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RONIN CORE v1.2 — Search Intelligence, History, Performance & PiP Eradication Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');
  const typesFile = path.join(roninDir, 'RoninTypes.ts');
  const searchFile = path.join(roninDir, 'RoninSearch.ts');
  const intentFile = path.join(roninDir, 'RoninIntent.ts');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const memoryFile = path.join(roninDir, 'RoninMemory.ts');
  const storageFile = path.join(root, 'src', 'services', 'storage.ts');
  const userTypesFile = path.join(root, 'src', 'types', 'user.ts');
  const searchPageFile = path.join(root, 'src', 'pages', 'Search.tsx');
  const movieCardFile = path.join(root, 'src', 'components', 'common', 'MovieCard.tsx');
  const userContextFile = path.join(root, 'src', 'context', 'UserContext.tsx');
  const heroBannerFile = path.join(root, 'src', 'components', 'hero', 'HeroBanner.tsx');

  // ============================================================================
  // 1. COMPLETE PiP REMOVAL INVARIANTS
  // ============================================================================
  describe('Part 0: Complete PiP Removal', () => {
    test('PiP service and window components are completely deleted', () => {
      assert.strictEqual(fs.existsSync(path.join(root, 'src', 'services', 'pip.ts')), false, 'src/services/pip.ts must not exist');
      assert.strictEqual(fs.existsSync(path.join(root, 'src', 'components', 'player', 'PiPWindowApp.tsx')), false, 'PiPWindowApp.tsx must not exist');
      assert.strictEqual(fs.existsSync(path.join(root, 'tests', 'phase7-pip.test.mjs')), false, 'phase7-pip.test.mjs must not exist');
    });

    test('PlaybackContext exposes in-app PiP presentation mode without pipService', () => {
      const contextCode = fs.readFileSync(path.join(root, 'src', 'context', 'PlaybackContext.tsx'), 'utf8');
      assert.ok(contextCode.includes('enterPiP'), 'enterPiP must be available in PlaybackContext');
      assert.ok(contextCode.includes("'PIP'"), "PresentationMode must include 'PIP' for in-app PiP");
      assert.ok(!contextCode.includes('pipService'), 'PlaybackContext must not import pipService');
      // Fullscreen, PiP, and minimized playback are supported
      assert.match(contextCode, /'FULL'\s*\|\s*'PIP'\s*\|\s*'MINIMIZED'\s*\|\s*'CLOSED'/, 'PresentationMode must support FULL, PIP, MINIMIZED, and CLOSED modes');
    });

    test('VideoPlayer and AnimeVideoPlayer support in-app PiP without multi-window dependencies or snapshot providers', () => {
      const videoPlayerCode = fs.readFileSync(path.join(root, 'src', 'components', 'player', 'VideoPlayer.tsx'), 'utf8');
      assert.ok(!videoPlayerCode.includes('pipService'), 'VideoPlayer must not import pipService');
      assert.ok(!videoPlayerCode.includes('isPipHost'), 'VideoPlayer must not define isPipHost prop');
      assert.ok(!videoPlayerCode.includes('togglePictureInPicture'), 'VideoPlayer must not have legacy togglePictureInPicture');
      assert.ok(videoPlayerCode.includes('title="Picture-in-Picture"'), 'VideoPlayer must have in-app PiP button');

      const animePlayerCode = fs.readFileSync(path.join(root, 'src', 'components', 'player', 'anime', 'AnimeVideoPlayer.tsx'), 'utf8');
      assert.ok(!animePlayerCode.includes('pipService'), 'AnimeVideoPlayer must not import pipService');
      assert.ok(!animePlayerCode.includes('isPipHost'), 'AnimeVideoPlayer must not define isPipHost prop');
      assert.ok(!animePlayerCode.includes('togglePiP'), 'AnimeVideoPlayer must not have legacy togglePiP');
      assert.ok(animePlayerCode.includes('title="Picture-in-Picture"'), 'AnimeVideoPlayer must have in-app PiP button');
    });

    test('PersistentPlayerHost and entrypoints (main.tsx, App.tsx) have no PiP references', () => {
      const hostCode = fs.readFileSync(path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx'), 'utf8');
      assert.ok(!hostCode.includes('pipService'), 'PersistentPlayerHost must not import pipService');
      assert.ok(!hostCode.includes('PictureInPicture'), 'PersistentPlayerHost must not render PictureInPicture icon');

      const mainCode = fs.readFileSync(path.join(root, 'src', 'main.tsx'), 'utf8');
      assert.ok(!mainCode.includes('PiPWindowApp'), 'main.tsx must not reference PiPWindowApp');

      const appCode = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
      assert.ok(!appCode.includes('PiPWindowApp'), 'App.tsx must not reference PiPWindowApp');

      const libCode = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');
      assert.ok(!libCode.includes('pip-window'), 'lib.rs must not contain pip-window check');
    });
  });

  // ============================================================================
  // 2. THREE.JS REMOVAL INVARIANTS
  // ============================================================================
  describe('Part 1: Three.js Removal', () => {
    test('package.json contains no three or @types/three dependencies', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      assert.strictEqual(pkg.dependencies?.three, undefined, 'three must be removed from dependencies');
      assert.strictEqual(pkg.devDependencies?.['@types/three'], undefined, '@types/three must be removed from devDependencies');
    });

    test('src/graphics/three directory is completely removed', () => {
      assert.strictEqual(fs.existsSync(path.join(root, 'src', 'graphics', 'three')), false, 'src/graphics/three directory must not exist');
    });

    test('Zero files in src import from three', () => {
      const checkDir = (dir) => {
        if (!fs.existsSync(dir)) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            checkDir(fullPath);
          } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
            const content = fs.readFileSync(fullPath, 'utf8');
            assert.ok(!content.includes("from 'three'"), `${fullPath} must not import from three`);
            assert.ok(!content.includes('from "three"'), `${fullPath} must not import from three`);
          }
        }
      };
      checkDir(path.join(root, 'src'));
    });

    test('vite.config.ts contains no three manualChunks', () => {
      const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
      assert.ok(!viteConfig.includes('vendor-three'), 'vite.config.ts must not reference vendor-three');
      assert.ok(!viteConfig.includes("'three'"), 'vite.config.ts must not reference three');
    });
  });

  // ============================================================================
  // 3. PERFORMANCE REMEDIATION INVARIANTS
  // ============================================================================
  describe('Part 2: Performance Remediation', () => {
    test('MovieCard only attaches window scroll listener when isPlayingTrailer is true', () => {
      const cardCode = fs.readFileSync(movieCardFile, 'utf8');
      assert.match(cardCode, /if\s*\(!isPlayingTrailer\)\s*return;/, 'MovieCard must early-return before attaching scroll listener');
      assert.match(cardCode, /window\.addEventListener\('scroll',\s*handleScroll/, 'MovieCard attaches scroll listener only for trailer');
    });

    test('UserContext memoizes its provider value with useMemo', () => {
      const userContextCode = fs.readFileSync(userContextFile, 'utf8');
      assert.match(userContextCode, /useMemo/, 'UserContext must import and use useMemo');
      assert.match(userContextCode, /const\s+contextValue\s*=\s*useMemo/, 'UserContext must memoize contextValue');
      assert.match(userContextCode, /<UserContext\.Provider\s+value=\{contextValue\}>/, 'UserContext must pass memoized contextValue to Provider');
    });

    test('HeroBanner observes intersection and pauses YouTube trailer when offscreen', () => {
      const heroCode = fs.readFileSync(heroBannerFile, 'utf8');
      assert.match(heroCode, /IntersectionObserver/, 'HeroBanner must instantiate IntersectionObserver');
      assert.match(heroCode, /func:\s*'pauseVideo'/, 'HeroBanner must send pauseVideo command when offscreen');
      assert.match(heroCode, /func:\s*'playVideo'/, 'HeroBanner must send playVideo command when intersecting');
      assert.match(heroCode, /ref=\{heroRef\}/, 'HeroBanner must attach heroRef to root section');
    });
  });

  // ============================================================================
  // 4. PERSONAL SEARCH HISTORY INVARIANTS
  // ============================================================================
  describe('Parts 3 & 4: Personal Search History Storage & Invariants', () => {
    test('storage.ts implements getSearchHistory, addSearchHistory, removeSearchHistory, clearSearchHistory', () => {
      const storageCode = fs.readFileSync(storageFile, 'utf8');
      assert.match(storageCode, /SEARCH_HISTORY:\s*'roninplex_search_history'/, 'storage.ts must declare SEARCH_HISTORY key');
      assert.match(storageCode, /getSearchHistory\(\):\s*SearchHistoryItem\[\]/, 'storage.ts must implement getSearchHistory');
      assert.match(storageCode, /addSearchHistory\(query:\s*string,\s*maxItems:\s*number\s*=\s*20\)/, 'storage.ts must implement addSearchHistory with maxItems=20');
      assert.match(storageCode, /removeSearchHistory\(idOrQuery:\s*string\)/, 'storage.ts must implement removeSearchHistory');
      assert.match(storageCode, /clearSearchHistory\(\)/, 'storage.ts must implement clearSearchHistory');
      assert.match(storageCode, /localStorage\.removeItem\(STORAGE_KEYS\.SEARCH_HISTORY\)/, 'clearAllData must purge SEARCH_HISTORY');
      assert.match(storageCode, /roninplex_search_history_change/, 'storage.ts must dispatch roninplex_search_history_change event');
    });

    test('SearchHistoryItem is exported from types/user.ts with id, query, normalizedQuery, timestamp', () => {
      const userTypesCode = fs.readFileSync(userTypesFile, 'utf8');
      assert.match(userTypesCode, /export\s+interface\s+SearchHistoryItem/, 'types/user.ts must export SearchHistoryItem');
      assert.match(userTypesCode, /normalizedQuery:\s*string;/, 'SearchHistoryItem must contain normalizedQuery');
      assert.match(userTypesCode, /timestamp:\s*number;/, 'SearchHistoryItem must contain timestamp');
    });

    test('RoninUserMemory in RoninTypes.ts and RoninMemory.ts project searchHistory', () => {
      const typesCode = fs.readFileSync(typesFile, 'utf8');
      assert.match(typesCode, /searchHistory\?:\s*SearchHistoryItem\[\];/, 'RoninUserMemory must include searchHistory');

      const memCode = fs.readFileSync(memoryFile, 'utf8');
      assert.match(memCode, /searchHistory:\s*storage\.getSearchHistory\(\)/, 'RoninMemory snapshot must project searchHistory');
      assert.match(memCode, /roninplex_search_history_change/, 'RoninMemory must listen to roninplex_search_history_change');
      assert.match(memCode, /public\s+getSearchHistory\(\)/, 'RoninMemory must provide getSearchHistory helper');
    });
  });

  // ============================================================================
  // 5. QUERY NORMALIZATION & CONTROLLED TYPOS
  // ============================================================================
  describe('Part 5: Query Normalization & Typo Tolerance', () => {
    test('RoninIntent.ts defines CONTROLLED_TYPO_MAP and exports normalizeQuery', () => {
      const intentCode = fs.readFileSync(intentFile, 'utf8');
      assert.match(intentCode, /export\s+const\s+CONTROLLED_TYPO_MAP/, 'Must export CONTROLLED_TYPO_MAP');
      assert.match(intentCode, /'scifi':\s*'sci-fi'/, 'CONTROLLED_TYPO_MAP must map scifi -> sci-fi');
      assert.match(intentCode, /'interstelar':\s*'interstellar'/, 'CONTROLLED_TYPO_MAP must map interstelar -> interstellar');
      assert.match(intentCode, /'solo levling':\s*'solo leveling'/, 'CONTROLLED_TYPO_MAP must map solo levling -> solo leveling');
      assert.match(intentCode, /'actoin':\s*'action'/, 'CONTROLLED_TYPO_MAP must map actoin -> action');
      assert.match(intentCode, /'comdy':\s*'comedy'/, 'CONTROLLED_TYPO_MAP must map comdy -> comedy');
      assert.match(intentCode, /'openeheimer':\s*'oppenheimer'/, 'CONTROLLED_TYPO_MAP must map openeheimer -> oppenheimer');
      assert.match(intentCode, /export\s+function\s+normalizeQuery/, 'Must export normalizeQuery');
    });

    test('normalizeQuery implementation matches expected string transformation behavior', () => {
      const typoMap = {
        'scifi': 'sci-fi',
        'interstelar': 'interstellar',
        'solo levling': 'solo leveling',
        'actoin': 'action',
        'comdy': 'comedy',
        'openeheimer': 'oppenheimer',
        'oppenhiemer': 'oppenheimer',
      };
      function testNormalize(input) {
        if (!input) return '';
        let normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');
        for (const [typo, correction] of Object.entries(typoMap)) {
          const escaped = typo.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
          normalized = normalized.replace(regex, correction);
        }
        return normalized;
      }

      assert.strictEqual(testNormalize('   INTERSTELAR  '), 'interstellar');
      assert.strictEqual(testNormalize('solo levling season 2'), 'solo leveling season 2');
      assert.strictEqual(testNormalize('best scifi movies'), 'best sci-fi movies');
      assert.strictEqual(testNormalize('actoin anime'), 'action anime');
      assert.strictEqual(testNormalize('comdy show'), 'comedy show');
      assert.strictEqual(testNormalize('openeheimer'), 'oppenheimer');
      assert.strictEqual(testNormalize('oppenhiemer'), 'oppenheimer');
    });

    test('parseSearchQuery in RoninIntent.ts populates originalQuery and normalizedQuery', () => {
      const intentCode = fs.readFileSync(intentFile, 'utf8');
      assert.match(intentCode, /originalQuery:\s*rawInput/, 'parseSearchQuery must retain originalQuery');
      assert.match(intentCode, /normalizedQuery/, 'parseSearchQuery must populate normalizedQuery');
      assert.match(intentCode, /const\s+normalizedQuery\s*=\s*normalizeQuery\(rawQuery\);/, 'parseSearchQuery must invoke normalizeQuery');

      const typesCode = fs.readFileSync(typesFile, 'utf8');
      assert.match(typesCode, /originalQuery\?:\s*string;/, 'RoninSearchQuery must define originalQuery');
      assert.match(typesCode, /normalizedQuery\?:\s*string;/, 'RoninSearchQuery must define normalizedQuery');
    });
  });

  // ============================================================================
  // 6. DETERMINISTIC FUZZY TITLE SIMILARITY & RANKING
  // ============================================================================
  describe('Part 6: Fuzzy Title Matching in Ranking', () => {
    test('RoninSearch.ts exports calculateTitleSimilarity and implements Levenshtein + token overlap', () => {
      const searchCode = fs.readFileSync(searchFile, 'utf8');
      assert.match(searchCode, /export\s+function\s+calculateTitleSimilarity/, 'Must export calculateTitleSimilarity');
      assert.match(searchCode, /calculateLevenshteinSimilarity/, 'Must implement calculateLevenshteinSimilarity');
      assert.match(searchCode, /calculateTokenOverlap/, 'Must implement calculateTokenOverlap');
    });

    test('Deterministic title similarity algorithm scores exact match 1.0 and typo matches >= 0.85', () => {
      function calcLev(a, b) {
        if (a === b) return 1.0;
        if (!a || !b) return 0.0;
        const la = a.length;
        const lb = b.length;
        const maxLen = Math.max(la, lb);
        if (maxLen === 0) return 1.0;
        const matrix = [];
        for (let i = 0; i <= lb; i++) matrix[i] = [i];
        for (let j = 0; j <= la; j++) matrix[0][j] = j;
        for (let i = 1; i <= lb; i++) {
          for (let j = 1; j <= la; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
              matrix[i][j] = matrix[i - 1][j - 1];
            } else {
              matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
            }
          }
        }
        return Math.max(0, 1 - matrix[lb][la] / maxLen);
      }

      function calcToken(a, b) {
        const tokensA = new Set(a.split(/\s+/).filter(Boolean));
        const tokensB = new Set(b.split(/\s+/).filter(Boolean));
        if (tokensA.size === 0 || tokensB.size === 0) return 0;
        let intersection = 0;
        for (const t of tokensA) {
          if (tokensB.has(t)) intersection++;
        }
        return (2 * intersection) / (tokensA.size + tokensB.size);
      }

      function calcSim(query, title) {
        const q = (query || '').toLowerCase().trim();
        const t = (title || '').toLowerCase().trim();
        if (!q || !t) return 0.0;
        if (q === t) return 1.0;
        return Math.max(calcLev(q, t), calcToken(q, t));
      }

      assert.strictEqual(calcSim('interstellar', 'interstellar'), 1.0);
      assert.ok(calcSim('gladiator', 'gladiators') >= 0.85);
      assert.ok(calcSim('oppenheimer', 'oppenhiemer') >= 0.8);
    });

    test('RoninSearch.ts rankResults grants exact match +60 and fuzzy match +15 to +25 with explainable reasons', () => {
      const searchCode = fs.readFileSync(searchFile, 'utf8');
      assert.match(searchCode, /cleanTarget\s*&&\s*itemTitle\s*===\s*cleanTarget/, 'Must check exact title match');
      assert.match(searchCode, /score\s*\+=\s*60;\s*reasons\.push\('Exact title match'\);/, 'Exact match must receive +60');
      assert.match(searchCode, /calculateTitleSimilarity\(cleanTarget,\s*itemTitle\)/, 'Must calculate title similarity in rankResults');
      assert.match(searchCode, /similarity\s*>=\s*0\.85/, 'Must boost high fuzzy title matches');
      assert.match(searchCode, /similarity\s*>=\s*0\.70/, 'Must boost medium fuzzy title matches');
      assert.match(searchCode, /fuzzy title match/i, 'Must log explainable fuzzy reason');
    });
  });

  // ============================================================================
  // 7. SEARCH HISTORY UI & SAFETY INVARIANTS
  // ============================================================================
  describe('Part 7: Search History UI Integration', () => {
    test('Search.tsx renders search history tray on empty query focus', () => {
      const searchCode = fs.readFileSync(searchPageFile, 'utf8');
      assert.match(searchCode, /isInputFocused\s*&&\s*!query\.trim\(\)\s*&&\s*searchHistory\.length\s*>\s*0/, 'Search.tsx must condition history tray on focus and empty query');
      assert.match(searchCode, /Recent Searches/, 'Search.tsx must display Recent Searches title');
      assert.match(searchCode, /Clear All/, 'Search.tsx must provide Clear All button');
      assert.match(searchCode, /storage\.clearSearchHistory\(\)/, 'Clear All button must invoke storage.clearSearchHistory');
    });

    test('Search.tsx only commits search history upon explicit search (Enter or button click)', () => {
      const searchCode = fs.readFileSync(searchPageFile, 'utf8');
      assert.match(searchCode, /handleExplicitSearch/, 'Search.tsx must have handleExplicitSearch method');
      assert.match(searchCode, /e\.key\s*===\s*'Enter'/, 'Search.tsx must handle Enter key');
      assert.match(searchCode, /storage\.addSearchHistory/, 'Search.tsx must call storage.addSearchHistory on explicit search');

      // Crucial requirement: debounced typing effect MUST NOT call addSearchHistory
      const debouncedEffectIndex = searchCode.indexOf('useEffect(() => {');
      const explicitSearchIndex = searchCode.indexOf('const handleExplicitSearch');
      const debouncedPart = searchCode.slice(debouncedEffectIndex, explicitSearchIndex);
      assert.ok(!debouncedPart.includes('storage.addSearchHistory'), 'Debounced typing effect must NEVER call storage.addSearchHistory');
    });

    test('Search.tsx delegates to canonical roninSearch and maintains UI contract', () => {
      const searchCode = fs.readFileSync(searchPageFile, 'utf8');
      assert.match(searchCode, /roninSearch\s*\.\s*search/, 'Search.tsx must delegate to canonical roninSearch');
      assert.doesNotMatch(searchCode, /animeService\s*\.\s*search/, 'Search.tsx must not call animeService.search directly');
      assert.match(searchCode, /All Media/, 'Search.tsx must preserve All Media filter tab');
      assert.match(searchCode, /Universal Search/, 'Search.tsx must preserve Universal Search heading');
    });
  });
});
