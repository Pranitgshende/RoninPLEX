import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('Task 1: tmdb.ts routes all requests through fetchWithTimeout / smartFetch with AbortController', () => {
  const tmdbSrc = read('src/services/tmdb.ts');
  const httpSrc = read('src/services/http.ts');

  assert.match(tmdbSrc, /const\s+DEFAULT_TIMEOUT_MS\s*=\s*7000/, 'Expected DEFAULT_TIMEOUT_MS = 7000');
  assert.match(tmdbSrc, /async\s+function\s+fetchWithTimeout\s*\(/, 'Expected fetchWithTimeout helper');
  assert.match(tmdbSrc, /smartFetch\s*\(/, 'Expected fetchWithTimeout to delegate to smartFetch');
  assert.match(httpSrc, /new\s+AbortController\s*\(\)/, 'Expected AbortController in smartFetch');
  assert.match(httpSrc, /clearTimeout\s*\(/, 'Expected clearTimeout in smartFetch finally');

  // Ensure no direct unguarded fetch(...) calls remain in tmdb.ts
  const rawFetchMatches = [...tmdbSrc.matchAll(/\bfetch\s*\(/g)];
  assert.equal(rawFetchMatches.length, 0, `Expected 0 direct fetch() calls in tmdb.ts (routed via smartFetch), found ${rawFetchMatches.length}`);

  // Detailed API validation and reachability
  assert.match(tmdbSrc, /export\s+type\s+TMDBErrorReason\s*=/);
  assert.match(tmdbSrc, /export\s+interface\s+TMDBValidationResult/);
  assert.match(tmdbSrc, /async\s+testApiKeyDetailed\s*\(/);
  assert.match(tmdbSrc, /async\s+testApiKey\s*\(/);
  assert.match(tmdbSrc, /async\s+checkReachability\s*\(/);
});

test('Task 1: ApiKeyContext exposes isInitialized, lastErrorReason, and updateApiKeyWithResult', () => {
  const ctxSrc = read('src/context/ApiKeyContext.tsx');

  assert.match(ctxSrc, /isInitialized:\s*boolean/);
  assert.match(ctxSrc, /lastErrorReason:\s*TMDBErrorReason\s*\|\s*null/);
  assert.match(ctxSrc, /updateApiKeyWithResult:\s*\(newKey:\s*string\)\s*=>\s*Promise<TMDBValidationResult>/);
  assert.match(ctxSrc, /useState<boolean>\(false\)/, 'isInitialized must default to false');
  assert.match(ctxSrc, /finally\s*\{[\s\S]*?setIsInitialized\(true\)/, 'isInitialized must flip true in finally');
  assert.match(ctxSrc, /testApiKeyDetailed/);
  assert.match(ctxSrc, /roninplex_refresh/, 'ApiKeyContext should re-check state on soft refresh');
});

test('Task 2: useMotionPresence guarantees exit unmount even if GSAP onComplete never fires', () => {
  const src = read('src/animation/hooks/useMotionPresence.ts');

  assert.match(src, /if\s*\(\s*!show\s*&&\s*shouldRender\s*\)/, 'Must handle closing when ref might be null or reducedMotion is enabled');
  assert.match(src, /if\s*\(\s*reducedMotion\s*\|\|\s*!ref\.current\s*\)/, 'Must unmount immediately when reducedMotion or ref is null');
  assert.match(src, /setTimeout\s*\(/, 'Must set a fallback unmount timer');
  assert.match(src, /clearTimeout\s*\(/, 'Must clear fallback timer on completion/cleanup');
});

test('Task 2: TMDBOnboardingModal waits for init, closes reliably, and handles DNS errors cleanly', () => {
  const src = read('src/components/modals/TMDBOnboardingModal.tsx');

  assert.match(src, /isInitialized/, 'Must wait for ApiKeyContext initialization');
  assert.match(src, /if\s*\(\s*!isInitialized\s*\)\s*return;/);
  assert.match(src, /else\s*\{[\s\S]*?setIsOpen\(false\)/, 'Must call setIsOpen(false) when saved key resolves or already seen');
  assert.match(src, /try\s*\{[\s\S]*?sessionStorage\.getItem/, 'sessionStorage.getItem must be wrapped in try/catch');
  assert.match(src, /try\s*\{[\s\S]*?sessionStorage\.setItem/, 'sessionStorage.setItem must be wrapped in try/catch');
  assert.match(src, /e\.key\s*===\s*'Escape'/, 'Must support Escape key dismissal');
  assert.match(src, /onClick=\{markSeenAndClose\}/, 'Must support backdrop click-to-close');
  assert.match(src, /type="button"[\s\S]{0,120}?z-10|z-10[\s\S]{0,120}?type="button"/, 'Close X button should have type="button" and z-10');
  assert.match(src, /updateApiKeyWithResult/, 'Must use updateApiKeyWithResult to distinguish network/DNS errors');
  assert.match(src, /submitSeqRef/, 'Must ignore stale submit results after closing');
  assert.doesNotMatch(src, /animate-fade-in/, 'Conflicting CSS animate-fade-in must be removed');
  assert.doesNotMatch(src, /animate-scale-in/, 'Conflicting CSS animate-scale-in must be removed');
});

test('Task 2: RoninIntro caps startup readiness polling and cancels timer on unmount', () => {
  const tlSrc = read('src/animation/timelines/roninIntroTimeline.ts');
  const introSrc = read('src/components/startup/RoninIntro.tsx');

  assert.match(tlSrc, /MAX_READY_WAIT_MS\s*=\s*5000/);
  assert.match(tlSrc, /cancel:\s*\(\)\s*=>/);
  assert.match(tlSrc, /clearTimeout\s*\(/);
  assert.match(introSrc, /\.cancel\(\)/, 'RoninIntro must invoke timeline cancel() in cleanup');
});

test('Task 3: AnimeCache.clearAll and RefreshContext coordinate cache clearing and event dispatch', () => {
  const animeCacheSrc = read('src/services/anime/AnimeCache.ts');
  assert.match(animeCacheSrc, /clearAll\s*\(\s*\)\s*:\s*void/);
  assert.match(animeCacheSrc, /this\.invalidate\s*\(\s*''\s*\)/);

  assert.equal(fs.existsSync(path.join(root, 'src/context/RefreshContext.tsx')), true, 'RefreshContext.tsx must exist');
  const refreshSrc = read('src/context/RefreshContext.tsx');
  assert.match(refreshSrc, /tmdb\.clearCache\s*\(\)/);
  assert.match(refreshSrc, /streamingManager\.clearCache\s*\(\)/);
  assert.match(refreshSrc, /AnimeCache\.clearAll\s*\(\)/);
  assert.match(refreshSrc, /new\s+CustomEvent\s*\(\s*'roninplex_refresh'/);
  assert.match(refreshSrc, /export\s+const\s+RefreshProvider/);
  assert.match(refreshSrc, /export\s+const\s+useRefresh/);
});

test('Task 3: Refresh button, keyboard shortcuts, and catalog/detail pages are wired to useRefresh', () => {
  const mainSrc = read('src/main.tsx');
  const navSrc = read('src/components/common/Navbar.tsx');
  const appSrc = read('src/App.tsx');

  assert.match(mainSrc, /<RefreshProvider>/);
  assert.match(navSrc, /aria-label="Refresh current screen"/);
  assert.match(navSrc, /triggerRefresh/);
  assert.match(appSrc, /useRefresh/);
  assert.match(appSrc, /e\.key\s*===\s*'F5'/);
  assert.match(appSrc, /e\.key\.toLowerCase\(\)\s*===\s*'r'/);
  assert.match(appSrc, /isWatchPage/);

  const pages = [
    'src/pages/Home.tsx',
    'src/pages/Movies.tsx',
    'src/pages/TvShows.tsx',
    'src/pages/Anime.tsx',
    'src/pages/Discover.tsx',
    'src/pages/Search.tsx',
    'src/pages/MovieDetails.tsx',
    'src/pages/TvDetails.tsx',
    'src/pages/AnimeDetails.tsx',
  ];

  for (const page of pages) {
    const src = read(page);
    assert.match(src, /useRefresh/, `${page} must use useRefresh()`);
    assert.match(src, /refreshKey/, `${page} must include refreshKey in its data-load deps`);
  }
});

test('Task 4: NetworkContext classifies online, offline, and api_unreachable with auto-recovery', () => {
  assert.equal(fs.existsSync(path.join(root, 'src/context/NetworkContext.tsx')), true, 'NetworkContext.tsx must exist');
  const src = read('src/context/NetworkContext.tsx');

  assert.match(src, /export\s+type\s+NetworkStatus\s*=\s*'online'\s*\|\s*'offline'\s*\|\s*'api_unreachable'/);
  assert.match(src, /addEventListener\s*\(\s*'online'/);
  assert.match(src, /addEventListener\s*\(\s*'offline'/);
  assert.match(src, /tmdb\.checkReachability/);
  assert.match(src, /probeGeneralConnectivity/);
  assert.match(src, /new\s+AbortController\s*\(\)/);
  assert.match(src, /dismissOffline/);
  assert.match(src, /triggerRefresh\s*\(\s*\{\s*silent:\s*true\s*\}\s*\)/, 'Must auto-refresh when recovering from offline to online');
});

test('Task 4: OfflineScreen provides Retry, Open Downloads, Continue Offline, and non-blocking banners', () => {
  assert.equal(fs.existsSync(path.join(root, 'src/components/common/OfflineScreen.tsx')), true, 'OfflineScreen.tsx must exist');
  const src = read('src/components/common/OfflineScreen.tsx');
  const mainSrc = read('src/main.tsx');
  const appSrc = read('src/App.tsx');

  assert.match(src, /Retry Connection/);
  assert.match(src, /Open Downloads/);
  assert.match(src, /Continue Offline/);
  assert.match(src, /DownloadCenterModal/);
  assert.match(src, /api_unreachable/);
  assert.match(src, /settings\|watchlist\|watch/);
  assert.match(mainSrc, /<NetworkProvider>/);
  assert.match(appSrc, /<OfflineScreen\s*\/>/);
});
