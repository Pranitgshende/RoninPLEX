import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('RoninPLEX v2.1.2 — Post-v2.1.1 Polish & Stabilization Suite', async (t) => {
  // ============================================================================
  // AREA 1: INTRO MEDIA WALL & PRELOADER INTEGRITY
  // ============================================================================
  await t.test('Area 1: Intro Media Wall & Preloader Service', () => {
    assert.ok(fs.existsSync('src/services/intro/IntroAssetPreloader.ts'), 'IntroAssetPreloader.ts must exist');

    const preloaderCode = fs.readFileSync('src/services/intro/IntroAssetPreloader.ts', 'utf8');
    assert.match(preloaderCode, /CURATED_INTRO_ASSETS/, 'Must define verified backdrop list');
    assert.match(preloaderCode, /roninplex-intro-cache-v1/, 'Must use CacheStorage API with versioned cache');
    assert.match(preloaderCode, /createDeterministicFallback/, 'Must provide offline SVG fallback generation');
    assert.match(preloaderCode, /preloadAll\(\):\s*Promise/, 'Must provide preloadAll method');
    assert.match(preloaderCode, /MAX_CONCURRENT\s*=\s*4/, 'Must bound concurrency');

    const wallCode = fs.readFileSync('src/components/startup/SlidingMediaWall.tsx', 'utf8');
    assert.match(wallCode, /introAssetPreloader/, 'SlidingMediaWall must use introAssetPreloader');
    assert.doesNotMatch(wallCode, /style\.display\s*=\s*['"]none['"]/, 'SlidingMediaWall must not hide failed cards with display:none');

    const introCode = fs.readFileSync('src/components/startup/RoninIntro.tsx', 'utf8');
    assert.match(introCode, /introAssetPreloader\.preloadAll\(\)/, 'RoninIntro must gate on introAssetPreloader readiness');
  });

  // ============================================================================
  // AREA 2: SCRAMBLE EFFECT CENTRALIZATION & TIMING
  // ============================================================================
  await t.test('Area 2: Fast Centralized Scramble Effect', () => {
    const scrambleCode = fs.readFileSync('src/animation/components/ScrambleText.tsx', 'utf8');
    assert.match(scrambleCode, /export const SCRAMBLE_CONFIG\s*=/, 'Must export SCRAMBLE_CONFIG');
    assert.match(scrambleCode, /duration:\s*0\.8/, 'SCRAMBLE_CONFIG duration must be ~0.8s');
    assert.match(scrambleCode, /hoverDuration:\s*0\.4/, 'SCRAMBLE_CONFIG hoverDuration must be ~0.4s');
    assert.match(scrambleCode, /elRef\.current\.innerText\s*=\s*text/, 'Must guarantee deterministic termination to final text');

    const timelineCode = fs.readFileSync('src/animation/timelines/roninIntroTimeline.ts', 'utf8');
    assert.match(timelineCode, /duration:\s*3\.5/, 'Timeline must have fast hold aligned with scramble');
  });

  // ============================================================================
  // AREA 3: CONTINUOUS 360-DEGREE ORBITAL GRADIENT BORDER
  // ============================================================================
  await t.test('Area 3: Premium Glow Border 4-Sided Orbital Coverage', () => {
    const borderCode = fs.readFileSync('src/components/common/PremiumGlowBorder.tsx', 'utf8');
    assert.match(borderCode, /conic-gradient\(from 0deg/, 'Must use conic gradient for orbital beam');
    assert.match(borderCode, /mask:\s*['"]linear-gradient\(#fff 0 0\) content-box/, 'Must use composite mask for zero interior bleed');
    assert.match(borderCode, /animate-rotate-glow/, 'Must apply continuous rotation animation');
  });

  // ============================================================================
  // AREA 4: CINEMA VAULT ANIME FILTERING & EMPTY STATES
  // ============================================================================
  await t.test('Area 4: Cinema Vault Anime Support & Routing', () => {
    const vaultCode = fs.readFileSync('src/pages/Watchlist.tsx', 'utf8');
    assert.match(vaultCode, /Sparkles/, 'Must import Sparkles icon for Anime');
    assert.match(vaultCode, /setFilterType\(['"]anime['"]\)/, 'Toolbar must support anime filter');
    assert.match(vaultCode, /filteredContinueWatching/, 'Must support filtering continue watching');
    assert.match(vaultCode, /Your Anime List is empty/, 'Must render dedicated anime empty state for watchlist');
    assert.match(vaultCode, /No In-Progress Anime/, 'Must render dedicated anime empty state for continue watching');
    assert.match(vaultCode, /No Watched Anime Logged Yet/, 'Must render dedicated anime empty state for watched history');
    assert.match(vaultCode, /\/watch\/anime\/\$\{item\.id\}/, 'Must route anime to /watch/anime/:id/:episode');
    assert.match(vaultCode, /\/anime\/\$\{item\.id\}/, 'Must route anime details to /anime/:id');
  });

  // ============================================================================
  // AREA 5: MEDIA IMAGE CACHE & POSTER INTEGRITY
  // ============================================================================
  await t.test('Area 5: Media Image Cache & MovieCard Preloading', () => {
    assert.ok(fs.existsSync('src/services/media/MediaImageCache.ts'), 'MediaImageCache.ts must exist');

    const cacheCode = fs.readFileSync('src/services/media/MediaImageCache.ts', 'utf8');
    assert.match(cacheCode, /export const mediaImageCache/, 'Must export mediaImageCache singleton');
    assert.match(cacheCode, /export function useMediaImage/, 'Must export useMediaImage hook');
    assert.match(cacheCode, /preload\(url:\s*string,\s*timeoutMs\s*=\s*\d+\)/, 'Must provide bounded preload with watchdog');

    const cardCode = fs.readFileSync('src/components/common/MovieCard.tsx', 'utf8');
    assert.match(cardCode, /useMediaImage\(posterUrl/, 'MovieCard must use useMediaImage hook');
    assert.match(cardCode, /mediaImageCache\.preload\(posterUrl\)/, 'MovieCard must preload resolved posters into cache');
  });

  // ============================================================================
  // AREA 6: ANIME PROVIDER PRIORITY & VIDLINK CASCADE
  // ============================================================================
  await t.test('Area 6: StreamingManager & AnimeStreamService Priority', () => {
    const smCode = fs.readFileSync('src/services/streaming/StreamingManager.ts', 'utf8');
    assert.match(smCode, /animePriorityOrder\s*=\s*\['anime-sdk',\s*'vidlink'\]/, 'Anime priority must place anime-sdk primary and vidlink secondary');

    const animeStreamCode = fs.readFileSync('src/services/anime/AnimeStreamService.ts', 'utf8');
    assert.match(animeStreamCode, /Trying Anime SDK sidecar provider/, 'Must try Anime SDK sidecar first as primary');
    assert.match(animeStreamCode, /Cascading to VidLink fallback/, 'Must cascade to VidLink fallback when sidecar providers fail');
  });

  // ============================================================================
  // AREA 7: ANIME SUBTITLE CONTROLS & EMBED SOP NOTICE
  // ============================================================================
  await t.test('Area 7: Anime Subtitles & SOP Boundary in AnimeVideoPlayer', () => {
    const playerCode = fs.readFileSync('src/components/player/anime/AnimeVideoPlayer.tsx', 'utf8');
    assert.match(playerCode, /video\.textTracks/, 'Must synchronize HTML5 video textTracks mode');
    assert.match(playerCode, /subtitleManager\.getTracks\(\)\.length > 0 \|\| stream\?\.isEmbed/, 'Subtitle button must be accessible for both native tracks and embeds');
    assert.match(playerCode, /SOP Protected/, 'Must render SOP Protected badge for embed subtitles');
    assert.match(playerCode, /Managed inside embed frame/, 'Must truthfully communicate embed caption status');
  });

  // ============================================================================
  // AREA 8: AMBIENT TRAILER HERO & ANIME DETAIL INTEGRATION
  // ============================================================================
  await t.test('Area 8: AmbientTrailerHero Autoplay Toggle & AnimeDetails Integration', () => {
    const heroCode = fs.readFileSync('src/components/common/AmbientTrailerHero.tsx', 'utf8');
    assert.match(heroCode, /mute:\s*0/, 'AmbientTrailerHero must attempt unmuted autoplay');
    assert.match(heroCode, /event\.target\.unMute\(\)/, 'Must call unMute on ready');
    assert.match(heroCode, /<Volume2|<VolumeX/, 'Must render audio toggle button in overlay');

    const trailerHookCode = fs.readFileSync('src/hooks/useTrailer.ts', 'utf8');
    assert.match(trailerHookCode, /export function resolveAnimeTrailerKey/, 'Must export resolveAnimeTrailerKey');

    const animeDetailsCode = fs.readFileSync('src/pages/AnimeDetails.tsx', 'utf8');
    assert.match(animeDetailsCode, /<AmbientTrailerHero/, 'AnimeDetails must use AmbientTrailerHero for dynamic trailer playback');
    assert.match(animeDetailsCode, /resolveAnimeTrailerKey\(anime\.trailer\)/, 'AnimeDetails must resolve anime trailer key');
  });
});
