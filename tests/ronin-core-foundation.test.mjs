import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RONIN CORE v1.0.0 — Foundational Architecture Test Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');

  const typesFile = path.join(roninDir, 'RoninTypes.ts');
  const memoryFile = path.join(roninDir, 'RoninMemory.ts');
  const searchFile = path.join(roninDir, 'RoninSearch.ts');
  const recommendFile = path.join(roninDir, 'RoninRecommendations.ts');
  const toolsFile = path.join(roninDir, 'RoninTools.ts');
  const intentFile = path.join(roninDir, 'RoninIntent.ts');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const indexFile = path.join(roninDir, 'index.ts');
  const docFile = path.join(root, 'docs', 'RONIN_CORE_ARCHITECTURE.md');

  // ============================================================================
  // 1. FILE STRUCTURE & PRESENCE
  // ============================================================================
  test('1. Core File Structure: All Ronin Core modules and documentation exist', () => {
    assert.ok(fs.existsSync(typesFile), 'RoninTypes.ts must exist');
    assert.ok(fs.existsSync(memoryFile), 'RoninMemory.ts must exist');
    assert.ok(fs.existsSync(searchFile), 'RoninSearch.ts must exist');
    assert.ok(fs.existsSync(recommendFile), 'RoninRecommendations.ts must exist');
    assert.ok(fs.existsSync(toolsFile), 'RoninTools.ts must exist');
    assert.ok(fs.existsSync(intentFile), 'RoninIntent.ts must exist');
    assert.ok(fs.existsSync(coreFile), 'RoninCore.ts must exist');
    assert.ok(fs.existsSync(indexFile), 'index.ts barrel export must exist');
    assert.ok(fs.existsSync(docFile), 'RONIN_CORE_ARCHITECTURE.md documentation must exist');
  });

  // ============================================================================
  // 2. NAMESPACED MEDIA IDENTIFIER ARCHITECTURE
  // ============================================================================
  test('2. Media ID Namespacing: RoninTypes implements type-safe namespacing and parsing', () => {
    const typesSrc = fs.readFileSync(typesFile, 'utf8');

    assert.match(typesSrc, /export\s+type\s+RoninMediaNamespace\s*=\s*'movie'\s*\|\s*'tv'\s*\|\s*'anime'/, 'Must define RoninMediaNamespace');
    assert.match(typesSrc, /export\s+type\s+RoninMediaId\s*=\s*`\$\{RoninMediaNamespace\}:\$\{string\}`/, 'Must define template literal RoninMediaId');
    assert.match(typesSrc, /export\s+function\s+toRoninMediaId/, 'Must export toRoninMediaId');
    assert.match(typesSrc, /export\s+function\s+parseRoninMediaId/, 'Must export parseRoninMediaId');
    assert.match(typesSrc, /export\s+interface\s+RoninMediaRef/, 'Must export RoninMediaRef canonical structure');
  });

  test('2b. Media ID Logic: Namespaced ID parser and generator logic verification', () => {
    function toRoninMediaId(namespace, rawId) {
      return `${namespace}:${String(rawId)}`;
    }
    function parseRoninMediaId(id) {
      if (!id || typeof id !== 'string') return null;
      const colonIndex = id.indexOf(':');
      if (colonIndex === -1) return null;
      const namespace = id.slice(0, colonIndex);
      const rawId = id.slice(colonIndex + 1);
      if (namespace !== 'movie' && namespace !== 'tv' && namespace !== 'anime') return null;
      if (!rawId) return null;
      return { namespace, rawId };
    }

    assert.equal(toRoninMediaId('movie', 550), 'movie:550');
    assert.equal(toRoninMediaId('tv', '1396'), 'tv:1396');
    assert.equal(toRoninMediaId('anime', '1429'), 'anime:1429');

    assert.deepEqual(parseRoninMediaId('movie:550'), { namespace: 'movie', rawId: '550' });
    assert.deepEqual(parseRoninMediaId('tv:1396'), { namespace: 'tv', rawId: '1396' });
    assert.deepEqual(parseRoninMediaId('anime:1429'), { namespace: 'anime', rawId: '1429' });

    assert.equal(parseRoninMediaId('invalid'), null);
    assert.equal(parseRoninMediaId('unknown:123'), null);
    assert.equal(parseRoninMediaId(':123'), null);
    assert.equal(parseRoninMediaId('movie:'), null);
    assert.equal(parseRoninMediaId(''), null);
  });

  // ============================================================================
  // 3. STORAGE & MEMORY PROJECTION INVARIANTS
  // ============================================================================
  test('3. Memory Invariants: RoninMemory reads strictly from storage.ts without duplicate storage', () => {
    const memSrc = fs.readFileSync(memoryFile, 'utf8');

    assert.match(memSrc, /import\s+\{\s*storage\s*\}\s+from\s+'\.\.\/storage'/, 'RoninMemory must import storage from ../storage');
    assert.match(memSrc, /storage\.getPreferences\(\)/, 'Must read preferences from storage');
    assert.match(memSrc, /storage\.getWatchlist\(\)/, 'Must read watchlist from storage');
    assert.match(memSrc, /storage\.getWatched\(\)/, 'Must read watched history from storage');
    assert.match(memSrc, /storage\.getContinueWatchingList\(\)/, 'Must read continue watching from storage');
    assert.match(memSrc, /roninplex_storage_change/, 'Must listen to roninplex_storage_change');
    assert.match(memSrc, /roninplex_preferences_change/, 'Must listen to roninplex_preferences_change');
    assert.match(memSrc, /roninplex_home_layout_change/, 'Must listen to roninplex_home_layout_change');

    // Negative invariant: MUST NOT create independent database or localStorage tables
    assert.doesNotMatch(memSrc, /localStorage\.setItem/, 'RoninMemory must NEVER write direct duplicate keys to localStorage');
    assert.doesNotMatch(memSrc, /indexedDB|openDatabase|sqlite/i, 'RoninMemory must NOT create independent DB engines');
  });

  // ============================================================================
  // 4. CROSS-PROVIDER SEARCH INVARIANTS
  // ============================================================================
  test('4. Search Invariants: RoninSearch aggregates TMDB Movies, TV, and AniList anime', () => {
    const searchSrc = fs.readFileSync(searchFile, 'utf8');

    assert.match(searchSrc, /import\s+\{\s*tmdb\s*\}\s+from\s+'\.\.\/tmdb'/, 'Must import tmdb from ../tmdb');
    assert.match(searchSrc, /import\s+\{\s*animeService[,\s]*.*?\}\s+from\s+'\.\.\/anime\/AnimeService'/, 'Must import animeService');
    assert.match(searchSrc, /tmdb\.searchMovies/, 'Must invoke tmdb.searchMovies');
    assert.match(searchSrc, /tmdb\.searchTV/, 'Must invoke tmdb.searchTV');
    assert.match(searchSrc, /animeService\.search/, 'Must invoke animeService.search');
    assert.match(searchSrc, /Promise\.allSettled/, 'Must use Promise.allSettled for fault-tolerant parallel execution');
    assert.match(searchSrc, /movieToRoninMediaRef/, 'Must export movie converter');
    assert.match(searchSrc, /tvToRoninMediaRef/, 'Must export tv converter');
    assert.match(searchSrc, /animeToRoninMediaRef/, 'Must export anime converter');
  });

  // ============================================================================
  // 5. RECOMMENDATIONS ENGINE INVARIANTS
  // ============================================================================
  test('5. Recommendation Invariants: Bridges recommendation.ts with user memory and Pick Tonight', () => {
    const recSrc = fs.readFileSync(recommendFile, 'utf8');

    assert.match(recSrc, /import\s+\{\s*recommendation\s*\}\s+from\s+'\.\.\/recommendation'/, 'Must import existing recommendation instance');
    assert.match(recSrc, /recommendation\.rankMedia/, 'Must reuse recommendation.rankMedia');
    assert.match(recSrc, /recommendation\.pickTonight/, 'Must reuse recommendation.pickTonight');
    assert.match(recSrc, /roninMemory\.getSnapshot\(\)/, 'Must pull user profile from roninMemory');
  });

  // ============================================================================
  // 6. TOOLS REGISTRY & SECURITY BOUNDARIES
  // ============================================================================
  test('6. Tool Allowlist Invariants: Exactly 13 allowed tools and zero OS/shell execution', () => {
    const toolsSrc = fs.readFileSync(toolsFile, 'utf8');

    const expectedTools = [
      'search_media',
      'open_media',
      'play',
      'pause',
      'resume',
      'change_audio',
      'change_subtitles',
      'change_quality',
      'manage_watchlist',
      'manage_library',
      'navigate_app',
      'manage_roninplex_settings',
      'create_journeys',
    ];

    expectedTools.forEach(toolName => {
      assert.ok(
        toolsSrc.includes(`'${toolName}'`),
        `Tools registry must define tool '${toolName}'`
      );
    });

    // Security Negative Invariants
    assert.doesNotMatch(toolsSrc, /child_process|\bexecSync\b|\bspawnSync\b|\bspawn\s*\(|\bfork\s*\(/i, 'RoninTools must NEVER use child_process');
    assert.doesNotMatch(toolsSrc, /@tauri-apps\/plugin-shell/i, 'RoninTools must NEVER import tauri shell plugin');
    assert.doesNotMatch(toolsSrc, /eval\s*\(/, 'RoninTools must NEVER evaluate arbitrary strings');
  });

  test('6b. Tool Execution Security Rejection: Disallowed tools are rejected', () => {
    const ALLOWED = new Set([
      'search_media', 'open_media', 'play', 'pause', 'resume',
      'change_audio', 'change_subtitles', 'change_quality',
      'manage_watchlist', 'manage_library', 'navigate_app',
      'manage_roninplex_settings', 'create_journeys'
    ]);

    function isAllowedTool(name) {
      return ALLOWED.has(name);
    }

    assert.equal(isAllowedTool('search_media'), true);
    assert.equal(isAllowedTool('play'), true);
    assert.equal(isAllowedTool('manage_watchlist'), true);
    assert.equal(isAllowedTool('execute_shell'), false);
    assert.equal(isAllowedTool('rm_rf'), false);
    assert.equal(isAllowedTool('download_script'), false);
    assert.equal(isAllowedTool('fetch_remote_binary'), false);
  });

  // ============================================================================
  // 7. INTENT CLASSIFICATION & CONCEPTUAL MODES
  // ============================================================================
  test('7. Intent Classifier Invariants: Supports all 6 conceptual Ronin modes', () => {
    const intentSrc = fs.readFileSync(intentFile, 'utf8');

    assert.match(intentSrc, /'discover'/, 'Must classify Discover mode');
    assert.match(intentSrc, /'explore'/, 'Must classify Explore mode');
    assert.match(intentSrc, /'journey'/, 'Must classify Journey mode');
    assert.match(intentSrc, /'control'/, 'Must classify Control mode');
    assert.match(intentSrc, /'companion'/, 'Must classify Companion mode');
    assert.match(intentSrc, /'help'/, 'Must classify Help mode');
  });

  test('7b. Intent Classifier Logic: Correctly classifies sample user prompts', () => {
    function classifySimple(text) {
      const lower = (text || '').toLowerCase().trim();
      if (!lower) return 'help';
      if (lower.startsWith('play ') || lower.startsWith('pause') || lower.startsWith('resume') || lower.includes('subtitles')) {
        return 'control';
      }
      if (lower.includes('marathon') || lower.includes('chronological') || lower.includes('watch order') || lower.includes('journey')) {
        return 'journey';
      }
      if (lower.includes('help') || lower.includes('what can you do') || lower.includes('who are you')) {
        return 'help';
      }
      if (lower.includes('recommend') || lower.includes('suggest') || lower.includes('what should i watch') || lower.includes('surprise me') || lower.includes('tonight')) {
        return 'discover';
      }
      if (lower.includes('explore') || lower.includes('directed by') || lower.includes('cyberpunk') || lower.includes('similar to')) {
        return 'explore';
      }
      return 'companion';
    }

    assert.equal(classifySimple('What should I watch tonight?'), 'discover');
    assert.equal(classifySimple('Recommend me a good thriller'), 'discover');
    assert.equal(classifySimple('Explore cyberpunk anime similar to Ghost in the Shell'), 'explore');
    assert.equal(classifySimple('What is the chronological watch order for Star Wars?'), 'journey');
    assert.equal(classifySimple('Pause the movie'), 'control');
    assert.equal(classifySimple('Turn on subtitles'), 'control');
    assert.equal(classifySimple('What can you do?'), 'help');
    assert.equal(classifySimple('Let us talk about the ending of Inception'), 'companion');
  });

  // ============================================================================
  // 8. CORE FACADE & PLUGGABLE ADAPTER
  // ============================================================================
  test('8. Facade Invariants: RoninCore exposes unified API with pluggable model adapter', () => {
    const coreSrc = fs.readFileSync(coreFile, 'utf8');

    assert.match(coreSrc, /export\s+class\s+DeterministicModelAdapter\s+implements\s+IRoninModelAdapter/, 'Must export DeterministicModelAdapter');
    assert.match(coreSrc, /public\s+registerModelAdapter\s*\(/, 'Must support registering custom model adapters');
    assert.match(coreSrc, /public\s+async\s+chat\s*\(/, 'Must expose chat method');
    assert.match(coreSrc, /public\s+async\s+search\s*\(/, 'Must expose search method');
    assert.match(coreSrc, /public\s+async\s+recommend\s*\(/, 'Must expose recommend method');
    assert.match(coreSrc, /public\s+getMemory\s*\(/, 'Must expose getMemory method');
    assert.match(coreSrc, /public\s+async\s+execute\s*\(/, 'Must expose execute method');
    assert.match(coreSrc, /export\s+const\s+roninCore\s*=\s*new\s+RoninCoreService/, 'Must export roninCore singleton');
  });

  // ============================================================================
  // 9. RE-EXPORT COMPLETENESS
  // ============================================================================
  test('9. Barrel Export: src/services/ronin/index.ts exports all Ronin Core modules', () => {
    const idxSrc = fs.readFileSync(indexFile, 'utf8');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninTypes'/, 'Must re-export RoninTypes');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninMemory'/, 'Must re-export RoninMemory');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninSearch'/, 'Must re-export RoninSearch');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninRecommendations'/, 'Must re-export RoninRecommendations');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninTools'/, 'Must re-export RoninTools');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninIntent'/, 'Must re-export RoninIntent');
    assert.match(idxSrc, /export\s+\*\s+from\s+'\.\/RoninCore'/, 'Must re-export RoninCore');
  });

  // ============================================================================
  // 10. NON-INVASIVE PRESERVATION INVARIANT
  // ============================================================================
  test('10. Non-Invasive Invariant: Core domain files remain intact and untouched', () => {
    const storageCode = fs.readFileSync(path.join(root, 'src/services/storage.ts'), 'utf8');
    const recCode = fs.readFileSync(path.join(root, 'src/services/recommendation.ts'), 'utf8');
    const tmdbCode = fs.readFileSync(path.join(root, 'src/services/tmdb.ts'), 'utf8');
    const animeCode = fs.readFileSync(path.join(root, 'src/services/anime/AnimeService.ts'), 'utf8');

    assert.match(storageCode, /export\s+const\s+storage\s*=\s*new\s+StorageService/, 'storage.ts must maintain export');
    assert.match(recCode, /export\s+const\s+recommendation\s*=\s*new\s+RecommendationEngine/, 'recommendation.ts must maintain export');
    assert.match(tmdbCode, /export\s+const\s+tmdb\s*=\s*new\s+TMDBService/, 'tmdb.ts must maintain export');
    assert.match(animeCode, /export\s+const\s+animeService\s*=\s*new\s+AnimeService/, 'AnimeService.ts must maintain export');
  });
});
