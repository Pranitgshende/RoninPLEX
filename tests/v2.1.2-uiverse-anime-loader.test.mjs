import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.2 — Uiverse Anime Loading Animation Integration Suite', () => {
  const root = process.cwd();
  const spinnerTsxPath = path.join(root, 'src', 'components', 'anime', 'AnimeLoadingSpinner.tsx');
  const spinnerCssPath = path.join(root, 'src', 'components', 'anime', 'AnimeLoadingSpinner.css');
  const animePlayerPath = path.join(root, 'src', 'components', 'player', 'anime', 'AnimeVideoPlayer.tsx');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');
  const packageJsonPath = path.join(root, 'package.json');

  test('1. Component & Stylesheet Architecture: AnimeLoadingSpinner files exist and are self-contained', () => {
    assert.ok(fs.existsSync(spinnerTsxPath), 'AnimeLoadingSpinner.tsx must exist in src/components/anime/');
    assert.ok(fs.existsSync(spinnerCssPath), 'AnimeLoadingSpinner.css must exist in src/components/anime/');

    const tsx = fs.readFileSync(spinnerTsxPath, 'utf8');
    assert.match(tsx, /export const AnimeLoadingSpinner/, 'Must export AnimeLoadingSpinner component');
    assert.match(tsx, /import '\.\/AnimeLoadingSpinner\.css'/, 'Must import scoped CSS');
  });

  test('2. Strict Dependency Boundary: styled-components is NOT added or used', () => {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    assert.equal(pkg.dependencies?.['styled-components'], undefined, 'styled-components must NOT be in dependencies');
    assert.equal(pkg.devDependencies?.['styled-components'], undefined, 'styled-components must NOT be in devDependencies');

    const tsx = fs.readFileSync(spinnerTsxPath, 'utf8');
    assert.doesNotMatch(tsx, /styled-components/, 'AnimeLoadingSpinner must not import styled-components');
  });

  test('3. Visual Concept Preservation: Uiverse DOM structure, REC, 3D laptop SVG, and icon morphing preserved', () => {
    const tsx = fs.readFileSync(spinnerTsxPath, 'utf8');
    assert.match(tsx, /ronin-anime-loader__ph1/, 'Phase 1 element must exist');
    assert.match(tsx, /ronin-anime-loader__record/, 'Record dot element must exist');
    assert.match(tsx, /ronin-anime-loader__record-text.*REC/, 'Record text must contain REC');
    assert.match(tsx, /ronin-anime-loader__ph2/, 'Phase 2 laptop element must exist');
    assert.match(tsx, /ronin-anime-loader__laptop-b/, 'Laptop base element must exist');
    assert.match(tsx, /ronin-anime-loader__laptop-t/, 'Laptop SVG element must exist');
    assert.match(tsx, /viewBox="0 0 42 30"/, 'Laptop SVG viewBox must be 0 0 42 30');
    assert.match(tsx, /pathLength=\{100\}/, 'Laptop path must have pathLength 100');
    assert.match(tsx, /M21 1H5C2\.78 1 1 2\.78 1 5V25a4 4 90 004 4H37a4 4 90 004-4V5c0-2\.22-1\.8-4-4-4H21/, 'Laptop SVG path d attribute preserved');
    assert.match(tsx, /ronin-anime-loader__icon/, 'Phase 3 icon element must exist');
  });

  test('4. CSS Scoping & Keyframe Isolation: No generic collisions with player or cards', () => {
    const css = fs.readFileSync(spinnerCssPath, 'utf8');

    // Scoped selectors
    assert.match(css, /\.ronin-anime-loader\s*\{/, 'Must define .ronin-anime-loader root class');
    assert.match(css, /\.ronin-anime-loader__ph1/, 'Must scope ph1 under ronin-anime-loader');
    assert.match(css, /\.ronin-anime-loader__record/, 'Must scope record under ronin-anime-loader');
    assert.match(css, /\.ronin-anime-loader__ph2/, 'Must scope ph2 under ronin-anime-loader');
    assert.match(css, /\.ronin-anime-loader__icon/, 'Must scope icon under ronin-anime-loader');

    // Scoped keyframes
    assert.match(css, /@keyframes roninAnimeBlink/, 'Keyframe roninAnimeBlink must be scoped');
    assert.match(css, /@keyframes roninAnimePh1/, 'Keyframe roninAnimePh1 must be scoped');
    assert.match(css, /@keyframes roninAnimePh2/, 'Keyframe roninAnimePh2 must be scoped');
    assert.match(css, /@keyframes roninAnimePh2t/, 'Keyframe roninAnimePh2t must be scoped');
    assert.match(css, /@keyframes roninAnimePh2b/, 'Keyframe roninAnimePh2b must be scoped');
    assert.match(css, /@keyframes roninAnimeIcon/, 'Keyframe roninAnimeIcon must be scoped');
    assert.match(css, /@keyframes roninAnimeIconB/, 'Keyframe roninAnimeIconB must be scoped');
    assert.match(css, /@keyframes roninAnimeIconA/, 'Keyframe roninAnimeIconA must be scoped');

    // Must NOT define generic un-scoped selectors
    assert.doesNotMatch(css, /^\.loader\s*\{/m, 'Must not define naked .loader');
    assert.doesNotMatch(css, /^\.ph1\s*\{/m, 'Must not define naked .ph1');
    assert.doesNotMatch(css, /^\.ph2\s*\{/m, 'Must not define naked .ph2');
    assert.doesNotMatch(css, /^\.icon\s*\{/m, 'Must not define naked .icon');
  });

  test('5. RoninPLEX Anime Accent Color Token: Uses anime accent orange #F7971D for loader and status text', () => {
    const css = fs.readFileSync(spinnerCssPath, 'utf8');
    assert.match(css, /--c:\s*#F7971D/i, 'Must map to RoninPLEX anime accent #F7971D token');
    assert.doesNotMatch(css, /#6366f1/, 'Must NOT use purple #6366f1 token in AnimeLoadingSpinner');

    const tsx = fs.readFileSync(spinnerTsxPath, 'utf8');
    assert.match(tsx, /#F7971D/i, 'AnimeLoadingSpinner.tsx must contain anime accent #F7971D');
    assert.doesNotMatch(tsx, /text-brand-300/, 'AnimeLoadingSpinner.tsx must not use text-brand-300');
  });

  test('6. Reduced Motion & Accessibility: Respects system & storage preferences with accessible semantics', () => {
    const tsx = fs.readFileSync(spinnerTsxPath, 'utf8');
    assert.match(tsx, /useReducedMotion\(\)/, 'Must consume RoninPLEX useReducedMotion hook');
    assert.match(tsx, /role="status"/, 'Must provide role="status"');
    assert.match(tsx, /aria-live="polite"/, 'Must provide aria-live="polite"');
    assert.match(tsx, /aria-label=\{ariaLabel/, 'Must provide accessible aria-label');

    const css = fs.readFileSync(spinnerCssPath, 'utf8');
    assert.match(css, /\.ronin-anime-loader--reduced/, 'Must define .ronin-anime-loader--reduced');
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'Must include CSS prefers-reduced-motion media query');
  });

  test('7. Anime Player Integration: Real playback lifecycle control without fake setTimeout', () => {
    const playerCode = fs.readFileSync(animePlayerPath, 'utf8');
    assert.match(playerCode, /import\s*\{\s*AnimeLoadingSpinner\s*\}\s*from\s*['"]\.\.\/\.\.\/anime\/AnimeLoadingSpinner['"]/, 'AnimeVideoPlayer must import AnimeLoadingSpinner');
    assert.match(playerCode, /<AnimeLoadingSpinner/, 'AnimeVideoPlayer must mount AnimeLoadingSpinner in loading overlay');

    // Real media readiness tracking
    assert.match(playerCode, /const\s*\[isMediaReady,\s*setIsMediaReady\]\s*=\s*useState\(false\)/, 'AnimeVideoPlayer must track isMediaReady');
    assert.match(playerCode, /onCanPlay=\{[\s\S]*?setIsMediaReady\(true\)/, 'Video onCanPlay must set isMediaReady true');
    assert.match(playerCode, /onPlaying=\{[\s\S]*?setIsMediaReady\(true\)/, 'Video onPlaying must set isMediaReady true');
    assert.match(playerCode, /onLoad=\{[\s\S]*?setIsMediaReady\(true\)/, 'Iframe onLoad must set isMediaReady true');

    // No fake setTimeout hiding
    assert.doesNotMatch(playerCode, /setTimeout\(\s*\(\)\s*=>\s*\{\s*setIsMediaReady\(true\)/, 'Must NOT use setTimeout to fake media ready');
    assert.doesNotMatch(playerCode, /setTimeout\(\s*\(\)\s*=>\s*\{\s*setIsLoading\(false\)/, 'Must NOT use setTimeout to fake isLoading false');

    // Loader display condition
    assert.match(playerCode, /const\s+showLoader\s*=\s*\(isLoading\s*\|\|\s*playbackContext\.isResolvingStream\s*\|\|\s*\(!isMediaReady\s*&&\s*Boolean\(stream\)\)\)\s*&&\s*!hasError/, 'showLoader must follow genuine lifecycle');
  });

  test('8. PersistentPlayerHost & Scope Isolation: Movie and TV loaders remain unaffected', () => {
    const hostCode = fs.readFileSync(hostPath, 'utf8');
    assert.match(hostCode, /import\s*\{\s*AnimeLoadingSpinner\s*\}\s*from\s*['"]\.\.\/anime\/AnimeLoadingSpinner['"]/, 'PersistentPlayerHost must import AnimeLoadingSpinner');
    assert.match(hostCode, /if\s*\(isAnime\s*&&\s*\(isLoading\s*\|\|\s*playback\.isResolvingStream\)\s*&&\s*!animeItem\)/, 'PersistentPlayerHost must show AnimeLoadingSpinner while fetching anime metadata');

    // Movie and TV players must still have their existing loaders
    assert.match(hostCode, /if\s*\(\(isLoading\s*\|\|\s*playback\.isResolvingStream\)\s*&&\s*!isAnime\s*&&\s*!streamResult\)/, 'Movie/TV loading guard must remain strictly !isAnime');
  });
});
