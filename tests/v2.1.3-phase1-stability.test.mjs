import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

test('Task 1: tmdb.ts routes all requests through fetchWithTimeout with AbortController', () => {
  const tmdbSrc = read('src/services/tmdb.ts');

  assert.match(tmdbSrc, /const\s+DEFAULT_TIMEOUT_MS\s*=\s*7000/, 'Expected DEFAULT_TIMEOUT_MS = 7000');
  assert.match(tmdbSrc, /async\s+function\s+fetchWithTimeout\s*\(/, 'Expected fetchWithTimeout helper');
  assert.match(tmdbSrc, /new\s+AbortController\s*\(\)/, 'Expected AbortController in fetchWithTimeout');
  assert.match(tmdbSrc, /clearTimeout\s*\(/, 'Expected clearTimeout in finally');

  // Ensure no direct unguarded fetch(...) calls remain outside fetchWithTimeout
  const rawFetchMatches = [...tmdbSrc.matchAll(/\bfetch\s*\(/g)];
  assert.equal(rawFetchMatches.length, 1, `Expected exactly 1 raw fetch() call (inside fetchWithTimeout), found ${rawFetchMatches.length}`);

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
