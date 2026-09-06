import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.2 — Architecture D: Global Resizable In-App PiP Suite', () => {
  const root = process.cwd();
  const contextPath = path.join(root, 'src', 'context', 'PlaybackContext.tsx');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');
  const watchPath = path.join(root, 'src', 'pages', 'Watch.tsx');
  const videoPlayerPath = path.join(root, 'src', 'components', 'player', 'VideoPlayer.tsx');
  const animePlayerPath = path.join(root, 'src', 'components', 'player', 'anime', 'AnimeVideoPlayer.tsx');

  // ============================================================================
  // 1. PLAYBACK CONTEXT PIP ARCHITECTURE
  // ============================================================================
  describe('Area 1: PlaybackContext PiP Architecture & Transitions', () => {
    test('PlaybackContext defines PIP PresentationMode and exports enterPiP & exitPiP', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /export type PresentationMode = 'FULL' \| 'PIP' \| 'MINIMIZED' \| 'CLOSED';/, 'PresentationMode must include PIP');
      assert.match(context, /enterPiP:\s*\(\)\s*=>\s*void;/, 'PlaybackContextType must declare enterPiP');
      assert.match(context, /exitPiP:\s*\(\)\s*=>\s*void;/, 'PlaybackContextType must declare exitPiP');
    });

    test('enterPiP transitions presentation mode to PIP and navigates away from /watch', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /const\s+enterPiP\s*=\s*useCallback\(\(\)\s*=>\s*\{/, 'Must define enterPiP callback');
      assert.match(context, /setPresentationMode\('PIP'\);/, 'enterPiP must set mode to PIP');
      assert.ok(context.includes('/^\\/watch(\\/|$)/.test(location.pathname)'), 'enterPiP must check if currently on /watch with boundary-aware regex');
    });

    test('exitPiP transitions presentation mode to FULL and restores media watch route', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /const\s+exitPiP\s*=\s*useCallback\(\(\)\s*=>\s*\{/, 'Must define exitPiP callback');
      assert.match(context, /setPresentationMode\('FULL'\);/, 'exitPiP must set mode to FULL');
      assert.match(context, /targetUrl\s*=\s*isAnime/, 'exitPiP must compute route based on media type');
    });

    test('closePlayer cleanly resets presentation mode to CLOSED and purges active session', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /setPresentationMode\('CLOSED'\);/, 'closePlayer must reset mode to CLOSED');
      assert.match(context, /setMediaId\(0\);/, 'closePlayer must reset mediaId');
      assert.match(context, /setStreamResult\(null\);/, 'closePlayer must clear streamResult');
    });
  });

  // ============================================================================
  // 2. PERSISTENT PLAYER HOST ARCHITECTURE
  // ============================================================================
  describe('Area 2: PersistentPlayerHost Single-DOM Persistence & PiP Overlay', () => {
    test('PersistentPlayerHost keeps renderPlayer mounted in both FULL and PIP modes', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /renderPlayer\(\)/, 'Must render player inside container');
      assert.doesNotMatch(host, /<div className="min-w-0 pr-2">\s*<p className="text-xs font-bold text-white truncate max-w-\[160px\]">/, 'Must not unmount player in favor of static text pill');
    });

    test('PersistentPlayerHost determines PiP state from route awareness and presentationMode', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.ok(host.includes('const isOnWatchRoute = /^\\/watch(\\/|$)/.test(location.pathname);'), 'Must detect /watch route with boundary-aware regex');
      assert.match(host, /const\s+isPiP\s*=\s*presentationMode === 'PIP' \|\| !isOnWatchRoute;/, 'isPiP must be true when PIP mode or navigated away from watch');
    });

    test('Route boundary awareness: /watch routes are matched, /watchlist is NOT matched', () => {
      const watchRegex = /^\/watch(\/|$)/;
      assert.strictEqual(watchRegex.test('/watch'), true, '/watch must match');
      assert.strictEqual(watchRegex.test('/watch/movie/123'), true, '/watch/movie/123 must match');
      assert.strictEqual(watchRegex.test('/watch/tv/1/2/3'), true, '/watch/tv/1/2/3 must match');
      assert.strictEqual(watchRegex.test('/watch/anime/4/5'), true, '/watch/anime/4/5 must match');
      assert.strictEqual(watchRegex.test('/watchlist'), false, '/watchlist must NOT match');
      assert.strictEqual(watchRegex.test('/'), false, '/ must NOT match');
      assert.strictEqual(watchRegex.test('/movies'), false, '/movies must NOT match');
      assert.strictEqual(watchRegex.test('/tv'), false, '/tv must NOT match');
      assert.strictEqual(watchRegex.test('/anime'), false, '/anime must NOT match');
      assert.strictEqual(watchRegex.test('/discover'), false, '/discover must NOT match');
      assert.strictEqual(watchRegex.test('/settings'), false, '/settings must NOT match');
    });

    test('PersistentPlayerHost PiP controls have z-50 priority over inner embed player HUD', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /z-50\s+flex items-center justify-between px-3 cursor-move/, 'PiP header must have z-50 priority');
      assert.match(host, /<VideoPlayer[\s\S]*?isPiP=\{isPiP\}/, 'PersistentPlayerHost must pass isPiP prop to VideoPlayer');
    });

    test('PiP overlay enforces 16:9 ratio and minimum usable dimensions', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /\(defaultW \* 9\) \/ 16/, 'Must enforce 16:9 aspect ratio');
      assert.match(host, /Math\.max\(300,/, 'Must enforce minimum usable width');
      assert.match(host, /minW\s*=\s*300;/, 'Resize must enforce min width >= 300px');
      assert.match(host, /minH\s*=\s*169;/, 'Resize must enforce min height >= 169px');
    });

    test('PersistentPlayerHost implements viewport clamping for drag and resize', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /clampX\s*=\s*useCallback/, 'Must define clampX');
      assert.match(host, /clampY\s*=\s*useCallback/, 'Must define clampY');
      assert.match(host, /window\.addEventListener\('resize',/, 'Must handle window resize to re-clamp within bounds');
    });

    test('PersistentPlayerHost overlays transparent blocker during drag/resize to prevent iframe event stealing', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /isPiP\s*&&\s*\(isDragging\s*\|\|\s*isResizing\)/, 'Must conditionally render overlay during interaction');
      assert.match(host, /cursor-grabbing pointer-events-auto bg-transparent/, 'Overlay must capture pointer events and show grabbing cursor');
    });

    test('PiP overlay provides title, Active Playback indicator, Expand, and Close buttons', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /Active Playback/, 'Must display Active Playback status');
      assert.match(host, /title="Expand"/, 'Must provide Expand button');
      assert.match(host, /title="Stop Playback"/, 'Must provide Stop Playback button');
      assert.match(host, /title="Drag to reposition PiP"/, 'Must provide drag header');
    });
  });

  // ============================================================================
  // 3. ROUTE LIFECYCLE & ZERO-RELOAD EXPANSION
  // ============================================================================
  describe('Area 3: Route Lifecycle, Expansion & Clean Exit', () => {
    test('Watch.tsx unmount cleanup preserves active playback without calling closePlayer()', () => {
      const watch = fs.readFileSync(watchPath, 'utf8');
      assert.doesNotMatch(watch, /return\s*\(\)\s*=>\s*\{\s*closePlayer\(\);\s*\};/, 'Unmount cleanup must NOT unconditionally destroy playback');
    });

    test('Watch.tsx checks isAlreadyPlaying to expand the same player without re-initialization', () => {
      const watch = fs.readFileSync(watchPath, 'utf8');
      assert.match(watch, /isAlreadyPlaying/, 'Watch.tsx must check isAlreadyPlaying');
      assert.match(watch, /if\s*\(!isAlreadyPlaying\s*&&\s*mediaId\s*&&\s*mediaType\)\s*\{\s*play\(/, 'Only play if not already active');
      assert.match(watch, /setPresentationMode\('FULL'\);/, 'Expanding back to watch route must set mode to FULL');
    });

    test('PersistentPlayerHost handlePlayerBack explicitly closes player on intentional back navigation', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /handlePlayerBack\s*=\s*\(\)\s*=>\s*\{\s*playback\.closePlayer\(\);\s*goBack\(\);/, 'Must call closePlayer before goBack');
    });
  });

  // ============================================================================
  // 4. PLAYER CONTROLS & CROSS-ORIGIN OPACITY
  // ============================================================================
  describe('Area 4: In-App Player Controls & Security Boundaries', () => {
    test('VideoPlayer mounts Picture-in-Picture button calling playbackContext.enterPiP() in native controls', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      assert.match(videoPlayer, /playbackContext\.enterPiP\(\)/, 'VideoPlayer must call enterPiP');
      assert.match(videoPlayer, /title="Picture-in-Picture"/, 'VideoPlayer must have PiP button');
    });

    test('Third-party embed player HUD visibly mounts Picture-in-Picture button calling enterPiP()', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      assert.match(videoPlayer, /\{\/\*\s*Picture-in-Picture\s*\*\/\}[\s\S]*?onClick=\{\(\)\s*=>\s*playbackContext\.enterPiP\(\)\}[\s\S]*?title="Picture-in-Picture"[\s\S]*?<PictureInPicture className="w-4 h-4" \/>/, 'Embed HUD must mount PictureInPicture button');
    });

    test('VideoPlayer subordinates inner embed HUD and hover strip during PiP mode', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      assert.match(videoPlayer, /showControls\s*&&\s*!isPiP\s*\?\s*'opacity-100'\s*:\s*'opacity-0'/, 'Top floating bar must hide in PiP mode');
      assert.match(videoPlayer, /\{!isPiP\s*&&\s*\(\s*<div\s+onMouseEnter=\{resetControlsTimer\}/, 'Top hover strip must not render in PiP mode');
    });

    test('AnimeVideoPlayer mounts Picture-in-Picture button calling playback.enterPiP()', () => {
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(animePlayer, /playback\.enterPiP\(\)/, 'AnimeVideoPlayer must call enterPiP');
      assert.match(animePlayer, /title="Picture-in-Picture"/, 'AnimeVideoPlayer must have PiP button');
    });

    test('Zero secondary OS-level WebviewWindow or pipService dependencies in player code', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      assert.doesNotMatch(host, /WebviewWindow/, 'PersistentPlayerHost must not spawn secondary windows');
      assert.doesNotMatch(host, /pipService/, 'PersistentPlayerHost must not import pipService');
      assert.doesNotMatch(videoPlayer, /pipService/, 'VideoPlayer must not import pipService');
      assert.doesNotMatch(animePlayer, /pipService/, 'AnimeVideoPlayer must not import pipService');
    });

    test('No cross-origin iframe DOM inspection in player code (opaque media surface)', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      assert.doesNotMatch(host, /contentDocument|contentWindow\.document/, 'Must not access cross-origin iframe document');
      assert.doesNotMatch(videoPlayer, /contentDocument|contentWindow\.document/, 'Must not access cross-origin iframe document');
      assert.doesNotMatch(animePlayer, /contentDocument|contentWindow\.document/, 'Must not access cross-origin iframe document');
    });
  });

  // ============================================================================
  // 5. PIP GEOMETRY & FULLSCREEN LIFECYCLE SYNCHRONIZATION
  // ============================================================================
  describe('Area 5: PiP Geometry & Fullscreen Lifecycle Synchronization', () => {
    test('VideoPlayer root wrappers use container-relative sizing (h-full) in PiP mode and viewport sizing (h-screen) in FULL mode', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      // Embed branch
      assert.match(videoPlayer, /className=\{`relative w-full \$\{isPiP \? 'h-full' : 'h-screen'\} bg-black flex flex-col overflow-hidden select-none`\}/, 'Embed root wrapper must adapt between h-full (PiP) and h-screen (FULL)');
      // HTML5 branch
      assert.match(videoPlayer, /className=\{`relative w-full \$\{isPiP \? 'h-full' : 'h-screen'\} bg-black select-none overflow-hidden flex items-center justify-center group font-sans cursor-default`\}/, 'HTML5 root wrapper must adapt between h-full (PiP) and h-screen (FULL)');
    });

    test('AnimeVideoPlayer root wrapper uses container-relative sizing (h-full) in PiP mode and accepts isPiP prop', () => {
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(animePlayer, /isPiP\?: boolean;/, 'AnimeVideoPlayerProps must declare isPiP prop');
      assert.match(animePlayer, /className=\{`relative w-full \$\{isPiP \? 'h-full' : 'h-screen'\} bg-black overflow-hidden flex flex-col justify-center items-center select-none`\}/, 'Anime root wrapper must adapt between h-full (PiP) and h-screen (FULL)');
    });

    test('PersistentPlayerHost passes isPiP prop to both VideoPlayer and AnimeVideoPlayer with single-DOM persistence', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /<VideoPlayer[\s\S]*?isPiP=\{isPiP\}/, 'PersistentPlayerHost must pass isPiP to VideoPlayer');
      assert.match(host, /<AnimeVideoPlayer[\s\S]*?isPiP=\{isPiP\}/, 'PersistentPlayerHost must pass isPiP to AnimeVideoPlayer');
      assert.match(host, /<div className="w-full h-full relative">\s*\{renderPlayer\(\)\}/, 'Must keep single-DOM renderPlayer inside host');
    });

    test('PlaybackContext enterPiP and closePlayer explicitly release Tauri window fullscreen', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      // enterPiP must call setFullscreen(false)
      assert.match(context, /const\s+enterPiP\s*=\s*useCallback\(\(\)\s*=>\s*\{[\s\S]*?setPresentationMode\('PIP'\);[\s\S]*?getCurrentWindow\(\)\.setFullscreen\(false\)/, 'enterPiP must release fullscreen upon entering PiP');
      // closePlayer must call setFullscreen(false)
      assert.match(context, /const\s+closePlayer\s*=\s*useCallback\(async\s*\(\)\s*=>\s*\{[\s\S]*?setPresentationMode\('CLOSED'\);[\s\S]*?win\.setFullscreen\(false\)/, 'closePlayer must release fullscreen upon closing playback');
    });

    test('VideoPlayer fullscreen effect guards auto-fullscreen with hasAutoEnteredFullscreenRef to prevent fighting PiP', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      assert.match(videoPlayer, /const hasAutoEnteredFullscreenRef = useRef\(false\);/, 'Must track initial auto-fullscreen via ref');
      assert.match(videoPlayer, /if \(!isPiP && !hasAutoEnteredFullscreenRef\.current\) \{[\s\S]*?hasAutoEnteredFullscreenRef\.current = true;[\s\S]*?getCurrentWindow\(\)\.setFullscreen\(true\)/, 'Only auto-enter fullscreen on initial mount in FULL mode');
      assert.match(videoPlayer, /else if \(isPiP\) \{[\s\S]*?getCurrentWindow\(\)\.setFullscreen\(false\)/, 'Must explicitly exit fullscreen when transitioning to PiP');
    });

    test('AnimeVideoPlayer fullscreen effect guards auto-fullscreen with hasAutoEnteredFullscreenRef and releases fullscreen in PiP mode', () => {
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(animePlayer, /const hasAutoEnteredFullscreenRef = useRef\(false\);/, 'Must track initial auto-fullscreen via ref in AnimeVideoPlayer');
      assert.match(animePlayer, /if \(!isPiP && !hasAutoEnteredFullscreenRef\.current\) \{[\s\S]*?hasAutoEnteredFullscreenRef\.current = true;[\s\S]*?getCurrentWindow\(\)\.setFullscreen\(true\)/, 'Anime player must only auto-enter fullscreen on initial mount in FULL mode');
      assert.match(animePlayer, /else if \(isPiP\) \{[\s\S]*?getCurrentWindow\(\)\.setFullscreen\(false\)/, 'Anime player must explicitly exit fullscreen when transitioning to PiP');
    });

    test('Provider sandbox policies and allow permissions remain strictly untouched', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      // VideoPlayer embed iframe permissions
      assert.match(videoPlayer, /allow=\{resolvedEmbedPolicy\.allow \|\| 'autoplay; fullscreen; encrypted-media; picture-in-picture'\}/, 'Embed iframe allow attributes must be preserved');
      // Anime iframe permissions & VidLink exemption policy
      assert.match(animePlayer, /allow="autoplay; encrypted-media; fullscreen; picture-in-picture"/, 'Anime iframe allow attributes must be preserved');
      assert.match(animePlayer, /\(stream\.providerId === 'vidlink' \|\| stream\.sourceUrl\.includes\('vidlink\.pro'\)\)\s*\?\s*undefined\s*:\s*'allow-scripts allow-same-origin allow-forms allow-presentation'/, 'Anime VidLink sandbox policy must remain untouched');
    });
  });

  // ============================================================================
  // 6. PIP CONTROL SURFACE, BRIDGE & UNIFIED NAVIGATION
  // ============================================================================
  describe('Area 6: Real PiP Control Surface & Unified Episode Navigation', () => {
    test('1. TV previous episode: handlePrevEpisode navigates to previous TV episode or season boundary', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /handlePrevEpisode\s*=\s*\(\)\s*=>\s*\{[\s\S]*?if\s*\(hasPrevInSeason\)\s*\{[\s\S]*?navigate\(`\/watch\/tv\/\$\{mediaId\}\/\$\{seasonNumber\}\/\$\{prevEpNum\}`\)/, 'Must navigate to previous TV episode in season');
      assert.match(context, /navigate\(`\/watch\/tv\/\$\{mediaId\}\/\$\{seasonNumber - 1\}\/\$\{prevSeason\.episode_count \|\| 1\}`\)/, 'Must navigate across season boundary for TV');
    });

    test('2. TV next episode: handleNextEpisode navigates to next TV episode or next season 1', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /handleNextEpisode\s*=\s*\(\)\s*=>\s*\{[\s\S]*?if\s*\(hasNextInSeason\)\s*\{[\s\S]*?navigate\(`\/watch\/tv\/\$\{mediaId\}\/\$\{seasonNumber\}\/\$\{nextEpNum\}`\)/, 'Must navigate to next TV episode in season');
      assert.match(context, /navigate\(`\/watch\/tv\/\$\{mediaId\}\/\$\{seasonNumber \+ 1\}\/1`\)/, 'Must navigate to episode 1 of next season for TV');
    });

    test('3. Anime previous episode: handlePrevEpisode navigates to previous anime episode using AnimeEpisodeController', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /if\s*\(isAnime\)\s*\{[\s\S]*?AnimeEpisodeController\.getPrevEpisodeNumber\(episodeNumber\)[\s\S]*?navigate\(`\/watch\/anime\/\$\{mediaId\}\/\$\{prev\}`\)/, 'Anime prev must use AnimeEpisodeController and navigate');
    });

    test('4. Anime next episode: handleNextEpisode navigates to next anime episode using AnimeEpisodeController', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /if\s*\(isAnime\)\s*\{[\s\S]*?AnimeEpisodeController\.getNextEpisodeNumber\(episodeNumber, totalCount\)[\s\S]*?navigate\(`\/watch\/anime\/\$\{mediaId\}\/\$\{next\}`\)/, 'Anime next must use AnimeEpisodeController and navigate');
    });

    test('5. Movie has no episode controls: hasPrevEpisode and hasNextEpisode evaluate to false for movies', () => {
      const context = fs.readFileSync(contextPath, 'utf8');
      assert.match(context, /const hasPrevEpisode = Boolean\(\s*isAnime\s*\?[\s\S]*?:\s*currentSeason\s*&&/, 'hasPrevEpisode only enables for anime or TV with currentSeason');
      assert.match(context, /const hasNextEpisode = Boolean\(\s*isAnime\s*\?[\s\S]*?:\s*currentSeason\s*&&/, 'hasNextEpisode only enables for anime or TV with currentSeason');
    });

    test('6. Native bridge registration: PersistentPlayerHost defines PlayerControlBridge and passes onPlaybackBridge to players', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /export interface PlayerControlBridge/, 'Host must export PlayerControlBridge interface');
      assert.match(host, /const \[playerBridge, setPlayerBridge\] = useState<PlayerControlBridge \| null>\(null\);/, 'Host must hold bridge state');
      assert.match(host, /<AnimeVideoPlayer[\s\S]*?onPlaybackBridge=\{setPlayerBridge\}/, 'Host must pass onPlaybackBridge to AnimeVideoPlayer');
      assert.match(host, /<VideoPlayer[\s\S]*?onPlaybackBridge=\{setPlayerBridge\}/, 'Host must pass onPlaybackBridge to VideoPlayer');
    });

    test('7. Native bridge exposes play/pause: VideoPlayer and AnimeVideoPlayer pass live togglePlay', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(videoPlayer, /onPlaybackBridge\(\{[\s\S]*?isNative:\s*true[\s\S]*?togglePlay,/, 'VideoPlayer must expose togglePlay on native bridge');
      assert.match(animePlayer, /onPlaybackBridge\(\{[\s\S]*?isNative:\s*true[\s\S]*?togglePlay,/, 'AnimeVideoPlayer must expose togglePlay on native bridge');
    });

    test('8. Native bridge exposes seek: VideoPlayer and AnimeVideoPlayer provide seekRelative and seekTo', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(videoPlayer, /seekRelative,[\s\S]*?seekTo,/, 'VideoPlayer must expose seekRelative and seekTo on native bridge');
      assert.match(animePlayer, /seekRelative:[\s\S]*?seekTo:[\s\S]*?handleSeek/, 'AnimeVideoPlayer must expose seekRelative and seekTo on native bridge');
    });

    test('9. Native bridge exposes mute: VideoPlayer and AnimeVideoPlayer provide toggleMute and isMuted', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(videoPlayer, /isMuted,[\s\S]*?toggleMute,/, 'VideoPlayer must expose isMuted and toggleMute');
      assert.match(animePlayer, /isMuted,[\s\S]*?toggleMute,/, 'AnimeVideoPlayer must expose isMuted and toggleMute');
    });

    test('10. Native bridge exposes time/duration: VideoPlayer and AnimeVideoPlayer publish authoritative currentTime and duration', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(videoPlayer, /currentTime,[\s\S]*?duration,/, 'VideoPlayer must publish currentTime and duration');
      assert.match(animePlayer, /currentTime,[\s\S]*?duration,/, 'AnimeVideoPlayer must publish currentTime and duration');
    });

    test('11. Iframe provider does NOT expose fake native controls: publishes isNative: false with no-op functions', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');
      assert.match(videoPlayer, /effectiveStream\.type === 'embed'[\s\S]*?onPlaybackBridge\(\{\s*isNative:\s*false,/, 'Embed VideoPlayer must publish isNative: false');
      assert.match(animePlayer, /!isNative[\s\S]*?onPlaybackBridge\(\{\s*isNative:\s*false,/, 'Embed AnimeVideoPlayer must publish isNative: false');
    });

    test('12. Native PiP control surface renders: PersistentPlayerHost renders seekbar, play/pause, seek, and mute buttons when isNative is true', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /\{playerBridge\?\.isNative \? \([\s\S]*?<input[\s\S]*?type="range"[\s\S]*?aria-label="Seek time"/, 'Must render accessible seekbar when isNative is true');
      assert.match(host, /playerBridge\?\.isNative[\s\S]*?playerBridge\.togglePlay\(\)/, 'Must render Play/Pause button calling bridge.togglePlay');
      assert.match(host, /playerBridge\?\.isNative[\s\S]*?playerBridge\.seekRelative\(-10\)/, 'Must render Rewind button calling bridge.seekRelative(-10)');
      assert.match(host, /playerBridge\?\.isNative[\s\S]*?playerBridge\.seekRelative\(10\)/, 'Must render Forward button calling bridge.seekRelative(10)');
      assert.match(host, /playerBridge\?\.isNative[\s\S]*?playerBridge\.toggleMute\(\)/, 'Must render Mute button calling bridge.toggleMute');
    });

    test('13. Iframe PiP control surface renders external-stream state without fake media controls', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /<span>External Stream<\/span>/, 'Must display External Stream indicator for iframe embeds');
      assert.match(host, /title="Playback controls are located inside the embedded stream player"/, 'Must explain controls location in title tooltip');
      assert.doesNotMatch(host, /!playerBridge\?\.isNative[\s\S]*?fakePlay/, 'Must not mount fake play controls for iframe');
    });

    test('14. PiP controls do not create duplicate playback state: PersistentPlayerHost consumes bridge directly without polling timers', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.doesNotMatch(host, /setInterval\([\s\S]*?currentTime/, 'Host must not maintain an independent interval polling currentTime');
      assert.doesNotMatch(host, /const \[currentTime,\s*setCurrentTime\]/, 'Host must not duplicate currentTime state');
      assert.doesNotMatch(host, /const \[isPlaying,\s*setIsPlaying\]/, 'Host must not duplicate isPlaying state');
    });

    test('15. PiP controls preserve Architecture D persistence: Player remains mounted in same DOM hierarchy across PiP and Full', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      assert.match(host, /<div className="w-full h-full relative">\s*\{renderPlayer\(\)\}/, 'renderPlayer stays permanently mounted in host container');
    });

    test('16. Bridge clears correctly when player changes/unmounts or playback closes', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      assert.match(host, /if\s*\(presentationMode === 'CLOSED'\)\s*\{\s*setPlayerBridge\(null\);/, 'Host clears bridge when presentationMode is CLOSED');
      assert.match(videoPlayer, /return\s*\(\)\s*=>\s*\{\s*onPlaybackBridge\?\.null\);|return\s*\(\)\s*=>\s*\{\s*onPlaybackBridge\?\.\(null\);/, 'VideoPlayer clears bridge on unmount');
      assert.match(animePlayer, /return\s*\(\)\s*=>\s*\{\s*onPlaybackBridge\?\.null\);|return\s*\(\)\s*=>\s*\{\s*onPlaybackBridge\?\.\(null\);/, 'AnimeVideoPlayer clears bridge on unmount');
    });

    test('17. PiP HUD is suppressed: VideoPlayer and AnimeVideoPlayer suppress full-size overlays when isPiP is true', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      assert.match(videoPlayer, /showControls && !isPiP \? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'/, 'VideoPlayer must suppress full controls bar in PiP');
      assert.match(videoPlayer, /!isPlaying && hasStartedPlaying && !videoError && !isPiP/, 'VideoPlayer must suppress big center play button in PiP');
      assert.match(videoPlayer, /!hasStartedPlaying && !videoError && !isPiP/, 'VideoPlayer must suppress initial play screen in PiP');

      assert.match(animePlayer, /showControls && !isPiP \? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'/, 'AnimeVideoPlayer must suppress full controls bar in PiP');
      assert.match(animePlayer, /autoNextCountdown !== null && !isPiP/, 'AnimeVideoPlayer must suppress auto-next banner in PiP');
    });

    test('18. FULL HUD remains available: Fullscreen HUD renders when isPiP is false', () => {
      const videoPlayer = fs.readFileSync(videoPlayerPath, 'utf8');
      const animePlayer = fs.readFileSync(animePlayerPath, 'utf8');

      assert.match(videoPlayer, /showControls && !isPiP \? 'opacity-100 pointer-events-auto'/, 'FULL mode displays full controls bar');
      assert.match(animePlayer, /showControls && !isPiP \? 'opacity-100 pointer-events-auto'/, 'Anime FULL mode displays full controls bar');
    });

    test('19. React Rules of Hooks compliance: All hooks in PersistentPlayerHost must be declared before any conditional return statements', () => {
      const host = fs.readFileSync(hostPath, 'utf8');
      const earlyReturnIdx = host.indexOf("if (presentationMode === 'CLOSED') return null;");
      assert.ok(earlyReturnIdx !== -1, "Must contain early return for CLOSED presentationMode");

      const afterEarlyReturn = host.slice(earlyReturnIdx);
      const hasHookAfterReturn = /\b(useEffect|useState|useCallback|useMemo|useRef)\s*\(/.test(afterEarlyReturn);
      assert.strictEqual(
        hasHookAfterReturn,
        false,
        'PersistentPlayerHost must not declare any React hooks after the CLOSED early return to prevent React error #310'
      );
    });
  });
});

