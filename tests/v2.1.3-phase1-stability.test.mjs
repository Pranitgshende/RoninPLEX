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
