import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.2 — Media Startup, Intro, Trailer & Player Loading Polish Suite', () => {
  const root = process.cwd();
  const introTsxPath = path.join(root, 'src', 'components', 'startup', 'RoninIntro.tsx');
  const introTimelinePath = path.join(root, 'src', 'animation', 'timelines', 'roninIntroTimeline.ts');
  const movieLoaderTsxPath = path.join(root, 'src', 'components', 'player', 'MovieTvLoadingScreen.tsx');
  const movieLoaderCssPath = path.join(root, 'src', 'components', 'player', 'MovieTvLoadingScreen.css');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');
  const videoPlayerPath = path.join(root, 'src', 'components', 'player', 'VideoPlayer.tsx');
  const movieCardPath = path.join(root, 'src', 'components', 'common', 'MovieCard.tsx');
  const mediaImageCachePath = path.join(root, 'src', 'services', 'media', 'MediaImageCache.ts');
  const ambientTrailerPath = path.join(root, 'src', 'components', 'common', 'AmbientTrailerHero.tsx');
  const heroBannerPath = path.join(root, 'src', 'components', 'hero', 'HeroBanner.tsx');

  test('1. Simple Intro Restored: Three.js and shiny particle systems removed from RoninIntro', () => {
    const introTsx = fs.readFileSync(introTsxPath, 'utf8');
    assert.doesNotMatch(introTsx, /RoninIntroScene/, 'RoninIntro must not import or render RoninIntroScene');
    assert.doesNotMatch(introTsx, /three|THREE/, 'RoninIntro must not reference Three.js directly');
    assert.match(introTsx, /SlidingMediaWall/, 'RoninIntro must retain SlidingMediaWall');
    assert.match(introTsx, /ScrambleText/, 'RoninIntro must retain ScrambleText');

    const timelineTs = fs.readFileSync(introTimelinePath, 'utf8');
    assert.doesNotMatch(timelineTs, /sceneUniforms/, 'Timeline must not require sceneUniforms');
  });

  test('2. Movie/TV Camping Loader: Exact colors, structure, and blank frame cycle preserved', () => {
    assert.ok(fs.existsSync(movieLoaderTsxPath), 'MovieTvLoadingScreen.tsx must exist');
    assert.ok(fs.existsSync(movieLoaderCssPath), 'MovieTvLoadingScreen.css must exist');

    const css = fs.readFileSync(movieLoaderCssPath, 'utf8');
    const tsx = fs.readFileSync(movieLoaderTsxPath, 'utf8');

    // Exact hex colors preserved (not recolored to purple)
    assert.match(css, /#F7971D/i, 'Must preserve #F7971D orange');
    assert.match(css, /#00B6BB/i, 'Must preserve #00B6BB teal');
    assert.match(css, /#f6d484/i, 'Must preserve #f6d484 warm yellow');
    assert.match(css, /#E78C20/i, 'Must preserve #E78C20 dark orange');
    assert.match(css, /#efb54a/i, 'Must preserve #efb54a highlight');
    assert.match(css, /#ef9431/i, 'Must preserve #ef9431 flame base');

    // Preserves nature/camping scene DOM elements
    assert.match(tsx, /className="scene"/, 'Must contain scene wrapper');
    assert.match(tsx, /className="forest"/, 'Must contain forest element');
    assert.match(tsx, /className="tent"/, 'Must contain tent element');
    assert.match(tsx, /className="fireplace"/, 'Must contain fireplace element');
    assert.match(tsx, /className="time-wrapper"/, 'Must contain time-wrapper element');
    assert.match(tsx, /className="day"/, 'Must contain day element');
    assert.match(tsx, /className="night"/, 'Must contain night element');

    // Blank frame state at end of cycle
    assert.match(css, /loaderSceneBlankCycle/, 'Must define loaderSceneBlankCycle');
    assert.match(css, /opacity:\s*0;\s*visibility:\s*hidden;/, 'Must blank out near end of cycle');
  });

  test('3. Player Loading Differentiation: MovieTvLoadingScreen for Movie/TV, AnimeLoadingSpinner for Anime', () => {
    const host = fs.readFileSync(hostPath, 'utf8');
    assert.match(host, /<MovieTvLoadingScreen/, 'PersistentPlayerHost must render MovieTvLoadingScreen for Movie/TV');
    assert.match(host, /<AnimeLoadingSpinner/, 'PersistentPlayerHost must render AnimeLoadingSpinner for Anime');

    const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
    assert.match(videoPlayer, /<MovieTvLoadingScreen/, 'VideoPlayer must render MovieTvLoadingScreen');
    assert.doesNotMatch(videoPlayer, /border-t-brand-500 rounded-full animate-spin/, 'Generic spinner must be replaced in VideoPlayer');
  });

  test('4. Home Poster Startup: No aggressive 2.5s unmounting watchdog, eager cache loading', () => {
    const movieCard = fs.readFileSync(movieCardPath, 'utf8');
    assert.doesNotMatch(movieCard, /timeoutWatchdogRef\.current = setTimeout\(\(\) => \{\s*if \(!isLoaded\) \{\s*setImageError\(true\)/, 'Aggressive 2.5s unmounting watchdog must be removed from MovieCard');
    assert.match(movieCard, /useMediaImage\(posterUrl,\s*true\)/, 'MovieCard must use eager image loading');
    assert.match(movieCard, /imgRef\.current\.complete && imgRef\.current\.naturalWidth > 0/, 'MovieCard must check imgRef for cached image readiness');

    const mediaImageCache = fs.readFileSync(mediaImageCachePath, 'utf8');
    assert.match(mediaImageCache, /preloadMany/, 'MediaImageCache must export preloadMany');
    assert.doesNotMatch(mediaImageCache, /entry\.status = 'error';\s*this\.notify/, 'MediaImageCache must not poison cache with error on watchdog timeout');
  });

  test('5. Background Trailers: Unmuted attempt, muted fallback, no playlist controls, single video API loop', () => {
    const ambient = fs.readFileSync(ambientTrailerPath, 'utf8');
    assert.match(ambient, /const \[isMuted, setIsMuted\] = useState\(false\);/, 'AmbientTrailerHero must attempt unmuted first');
    assert.doesNotMatch(ambient, /playlist:\s*trailerKey/, 'AmbientTrailerHero must NOT have playlist: trailerKey');
    assert.match(ambient, /event\.data === 0/, 'AmbientTrailerHero must listen for ended state (event.data === 0)');
    assert.match(ambient, /event\.target\.seekTo\(0\)/, 'AmbientTrailerHero must seekTo(0) to loop single trailer');
    assert.match(ambient, /playerRef\.current\.unMute\(\)/, 'AmbientTrailerHero must support unmuting');
    assert.match(ambient, /playerRef\.current\.mute\(\)/, 'AmbientTrailerHero must support muting');

    const hero = fs.readFileSync(heroBannerPath, 'utf8');
    assert.match(hero, /const \[isMuted, setIsMuted\] = useState\(false\);/, 'HeroBanner must attempt unmuted first');
    assert.doesNotMatch(hero, /playlist=\$\{trailerKey\}/, 'HeroBanner must NOT include &playlist=${trailerKey}');
    assert.match(hero, /playerState === 0/, 'HeroBanner must loop single trailer when playerState === 0');
  });
});
