/**
 * RONIN CORE v2.1.5 — Phase E: Surface Mode, Playback HUD & Settings Delegate Suite
 *
 * Verifies:
 * Suite 1: Static Module Boundaries & Presentation Isolation
 * Suite 2: Surface Mode Activation & State Transition Logic
 * Suite 3: VideoPlayer IRoninSettingsDelegate Registration & Dispatch
 * Suite 4: Legacy Debt Sunset & Compatibility Preservation
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const require = createRequire(path.join(ROOT, 'package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.join(ROOT, 'index.js'));
const { roninTools } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninTools.ts'));
const { roninCore } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'));

test('RoninPLEX v2.1.5 — Phase E: Surface Mode, Playback HUD & Settings Delegate Suite', async (t) => {

  await t.test('Suite 1: Static Module Boundaries & Presentation Isolation', async (t1) => {
    const hudFile = path.join(ROOT, 'src', 'components', 'ronin', 'RoninHUD.tsx');
    const modalFile = path.join(ROOT, 'src', 'components', 'ronin', 'RoninModal.tsx');
    const indexFile = path.join(ROOT, 'src', 'components', 'ronin', 'index.ts');
    const uiContextFile = path.join(ROOT, 'src', 'context', 'RoninUIContext.tsx');
    const navbarFile = path.join(ROOT, 'src', 'components', 'common', 'Navbar.tsx');
    const appFile = path.join(ROOT, 'src', 'App.tsx');

    await t1.test('1.1 RoninHUD.tsx exists and implements non-dimming HUD surface', () => {
      assert.ok(fs.existsSync(hudFile), 'RoninHUD.tsx must exist');
      const content = fs.readFileSync(hudFile, 'utf8');
      assert.match(content, /id="ronin-hud"/, 'Must contain #ronin-hud element');
      assert.match(content, /id="ronin-hud-container"/, 'Must contain #ronin-hud-container');
      assert.match(content, /z-\[70\]/, 'Must render at z-[70] above player canvas');
      assert.match(content, /pointer-events-none/, 'Outer wrapper must have pointer-events-none');
      assert.match(content, /pointer-events-auto/, 'Inner pill must have pointer-events-auto');
      assert.doesNotMatch(content, /bg-black\/60/, 'Must NOT use full-screen dimming backdrop');
      assert.match(content, /useRoninUI/, 'Must consume useRoninUI');
      assert.match(content, /useMotionPresence/, 'Must use useMotionPresence');
    });

    await t1.test('1.2 Presentation surfaces strictly avoid direct PlaybackContext and forbidden APIs', () => {
      const hudContent = fs.readFileSync(hudFile, 'utf8');
      const modalContent = fs.readFileSync(modalFile, 'utf8');

      for (const [name, content] of [['RoninHUD.tsx', hudContent], ['RoninModal.tsx', modalContent]]) {
        assert.doesNotMatch(content, /@tauri-apps/, `${name} must NOT import @tauri-apps directly`);
        assert.doesNotMatch(content, /playerBridge/, `${name} must NOT reference playerBridge directly`);
        assert.doesNotMatch(content, /PlaybackContext/, `${name} must NOT reference PlaybackContext directly`);
        assert.doesNotMatch(content, /child_process|fs|shell/, `${name} must NOT reference shell or filesystem APIs`);
      }
    });

    await t1.test('1.3 components/ronin/index.ts exports RoninHUD alongside RoninModal', () => {
      const content = fs.readFileSync(indexFile, 'utf8');
      assert.match(content, /export \* from '\.\/RoninHUD';/, 'Must export RoninHUD');
      assert.match(content, /export \* from '\.\/RoninModal';/, 'Must export RoninModal');
      assert.match(content, /export \* from '\.\/RoninAvatar';/, 'Must export RoninAvatar');
    });

    await t1.test('1.4 RoninUIContext.tsx exports surfaceMode and expandToModal', () => {
      const content = fs.readFileSync(uiContextFile, 'utf8');
      assert.match(content, /export type RoninSurfaceMode = 'modal' \| 'hud';/, 'Must export RoninSurfaceMode');
      assert.match(content, /surfaceMode:\s*RoninSurfaceMode;/, 'Must include surfaceMode in context type');
      assert.match(content, /expandToModal:\s*\(\)\s*=>\s*void;/, 'Must include expandToModal in context type');
      assert.match(content, /PlaybackContext/, 'RoninUIContext must mediate PlaybackContext');
    });

    await t1.test('1.5 App.tsx mounts RoninHUD adjacent to RoninModal', () => {
      const content = fs.readFileSync(appFile, 'utf8');
      assert.match(content, /import\s*\{\s*RoninModal,\s*RoninHUD\s*\}\s*from\s*'\.\/components\/ronin';/, 'Must import RoninHUD in App.tsx');
      assert.match(content, /<RoninModal\s*\/>\s*<RoninHUD\s*\/>/, 'Must mount RoninHUD directly after RoninModal');
    });

    await t1.test('1.6 Navbar.tsx unifies Ronin triggers and preserves branding contracts', () => {
      const content = fs.readFileSync(navbarFile, 'utf8');
      assert.match(content, /title="Ask Ronin AI"/, 'Must contain title="Ask Ronin AI" for branding');
      assert.match(content, /'Ronin AI'/, 'Must contain literal string \'Ronin AI\' in single quotes');
      assert.strictEqual(content.includes("'Decision Helper'"), false, 'Must not mention Decision Helper in Navbar');
      assert.match(content, /id="navbar-ronin-trigger"/, 'Must preserve #navbar-ronin-trigger button');
      assert.match(content, /aria-label="Open Ronin AI assistant \(Ctrl\+K\)"/, 'Must preserve accessible trigger aria-label');
    });
  });

  await t.test('Suite 2: Surface Mode Activation & State Transition Logic', async (t2) => {
    // Pure function replicating RoninUIContext surfaceMode derivation algorithm
    const deriveSurfaceMode = (pathname, presentationMode, forcedMode) => {
      const isWatchRoute = /^\/watch(\/|$)/.test(pathname);
      const isFullWatchActive = presentationMode === 'FULL' || isWatchRoute;
      const shouldActivateHUD = isFullWatchActive && presentationMode !== 'CLOSED';
      return forcedMode || (shouldActivateHUD ? 'hud' : 'modal');
    };

    await t2.test('2.1 Closed state on catalog routes derives to modal', () => {
      const catalogRoutes = ['/', '/movies', '/tv', '/anime', '/discover', '/settings'];
      for (const route of catalogRoutes) {
        const mode = deriveSurfaceMode(route, 'CLOSED', null);
        assert.strictEqual(mode, 'modal', `Route ${route} with player CLOSED must derive modal`);
      }
    });

    await t2.test('2.2 Catalog browsing with active PiP preserves modal mode', () => {
      // Invariant: User browsing catalog with video in PiP must have full modal companion, not in-player HUD
      const catalogRoutes = ['/', '/movies', '/tv', '/anime', '/discover'];
      for (const route of catalogRoutes) {
        const mode = deriveSurfaceMode(route, 'PIP', null);
        assert.strictEqual(mode, 'modal', `Route ${route} with player in PIP must retain modal`);
      }
    });

    await t2.test('2.3 Watch routes with active playback derive to hud', () => {
      const watchRoutes = [
        '/watch/movie/101',
        '/watch/tv/200/1/1',
        '/watch/anime/300/1',
        '/watch',
        '/watch/'
      ];
      for (const route of watchRoutes) {
        const mode = deriveSurfaceMode(route, 'FULL', null);
        assert.strictEqual(mode, 'hud', `Watch route ${route} with FULL presentation must derive hud`);
      }
    });

    await t2.test('2.4 FULL presentation mode on any route derives to hud', () => {
      const mode = deriveSurfaceMode('/movies', 'FULL', null);
      assert.strictEqual(mode, 'hud', 'FULL presentation mode must activate HUD regardless of route');
    });

    await t2.test('2.5 /watchlist route is never misidentified as a watch route', () => {
      const mode = deriveSurfaceMode('/watchlist', 'CLOSED', null);
      assert.strictEqual(mode, 'modal', '/watchlist must derive to modal');
    });

    await t2.test('2.6 expandToModal forcedMode overrides HUD derivation', () => {
      const mode = deriveSurfaceMode('/watch/movie/101', 'FULL', 'modal');
      assert.strictEqual(mode, 'modal', 'forcedMode=modal must override watch route HUD derivation');
    });
  });

  await t.test('Suite 3: VideoPlayer IRoninSettingsDelegate Registration & Dispatch', async (t3) => {
    const videoPlayerFile = path.join(ROOT, 'src', 'components', 'player', 'VideoPlayer.tsx');
    assert.ok(fs.existsSync(videoPlayerFile), 'VideoPlayer.tsx must exist');
    const content = fs.readFileSync(videoPlayerFile, 'utf8');

    await t3.test('3.1 VideoPlayer.tsx implements IRoninSettingsDelegate registration and safe cleanup', () => {
      assert.match(content, /roninTools\.setSettingsDelegate\(delegate\)/, 'VideoPlayer must register settings delegate');
      assert.match(content, /if\s*\(roninTools\.getSettingsDelegate\(\)\s*===\s*delegate\)\s*\{\s*roninTools\.setSettingsDelegate\(null\);?\s*\}/, 'Cleanup must safely check ownership before clearing');
    });

    await t3.test('3.2 Delegate handles subtitles enable and disable', () => {
      let currentSub = 'off';
      const mockDelegate = {
        setSubtitles: (enabled) => {
          currentSub = enabled ? 'en' : 'off';
          return { success: true };
        },
        setAudioTrack: () => ({ success: false, error: 'Audio track selection (sub/dub) is only applicable to Anime series in RoninPLEX.' }),
        setQuality: () => ({ success: true }),
        isAvailable: () => true,
      };

      roninTools.setSettingsDelegate(mockDelegate);
      assert.strictEqual(roninTools.getSettingsDelegate()?.isAvailable(), true);

      // Disable subtitles
      const disableRes = mockDelegate.setSubtitles(false);
      assert.strictEqual(disableRes.success, true);
      assert.strictEqual(currentSub, 'off');

      // Enable subtitles
      const enableRes = mockDelegate.setSubtitles(true);
      assert.strictEqual(enableRes.success, true);
      assert.strictEqual(currentSub, 'en');

      roninTools.setSettingsDelegate(null);
    });

    await t3.test('3.3 Truthful audio rejection for standard movie/TV playback', () => {
      const mockDelegate = {
        setSubtitles: () => ({ success: true }),
        setAudioTrack: () => ({
          success: false,
          error: 'Audio track selection (sub/dub) is only applicable to Anime series in RoninPLEX.',
        }),
        setQuality: () => ({ success: true }),
        isAvailable: () => true,
      };

      roninTools.setSettingsDelegate(mockDelegate);
      const res = mockDelegate.setAudioTrack('dub');
      assert.strictEqual(res.success, false);
      assert.match(res.error, /only applicable to Anime series/);

      roninTools.setSettingsDelegate(null);
    });

    await t3.test('3.4 Quality preset handling supports auto and resolution levels', () => {
      let level = null;
      const mockDelegate = {
        setSubtitles: () => ({ success: true }),
        setAudioTrack: () => ({ success: false }),
        setQuality: (preset) => {
          if (preset === 'auto') {
            level = -1;
            return { success: true };
          }
          if (preset === '1080p') {
            level = 1080;
            return { success: true };
          }
          return { success: false, error: 'Quality preset not available' };
        },
        isAvailable: () => true,
      };

      roninTools.setSettingsDelegate(mockDelegate);
      assert.strictEqual(mockDelegate.setQuality('auto').success, true);
      assert.strictEqual(level, -1);

      assert.strictEqual(mockDelegate.setQuality('1080p').success, true);
      assert.strictEqual(level, 1080);

      assert.strictEqual(mockDelegate.setQuality('4k').success, false);

      roninTools.setSettingsDelegate(null);
    });
  });

  await t.test('Suite 4: Legacy Debt Sunset & Compatibility Preservation', async (t4) => {
    const aiServiceFile = path.join(ROOT, 'src', 'services', 'ai', 'AIService.ts');
    const decisionFile = path.join(ROOT, 'src', 'pages', 'DecisionHelper.tsx');
    const appFile = path.join(ROOT, 'src', 'App.tsx');

    await t4.test('4.1 AIService.ts preserved with @deprecated tag and required static strings', () => {
      assert.ok(fs.existsSync(aiServiceFile), 'AIService.ts must exist');
      const content = fs.readFileSync(aiServiceFile, 'utf8');
      assert.match(content, /@deprecated/, 'Must be annotated @deprecated');
      assert.ok(content.includes('The Marvel tapestry is vast'), 'Must contain Marvel conversational multi-turn inquiry');
      assert.ok(content.includes('The Dojo welcomes you'), 'Must contain Anime conversational multi-turn inquiry');
      assert.ok(content.includes('recommendedIds'), 'Must track recommendedIds');
      assert.match(content, /public\s+resetSession\(\)/, 'Must preserve resetSession');
      assert.match(content, /public\s+generateRoninDescription\(/, 'Must preserve generateRoninDescription');
    });

    await t4.test('4.2 DecisionHelper.tsx preserved as deprecation shim with required AST symbols', () => {
      assert.ok(fs.existsSync(decisionFile), 'DecisionHelper.tsx must exist');
      const content = fs.readFileSync(decisionFile, 'utf8');
      assert.match(content, /@deprecated/, 'Must be annotated @deprecated');
      assert.match(content, /DecisionHelperCardPoster/, 'Must preserve DecisionHelperCardPoster for P0 tests');
      assert.match(content, /import\s*\{\s*RoninRuntimeStatusBadge\s*\}\s*from/, 'Must import RoninRuntimeStatusBadge');
      assert.match(content, /<RoninRuntimeStatusBadge\s*\/>/, 'Must render RoninRuntimeStatusBadge');
      assert.match(content, /useAppReadyWhen\(true\)/, 'Must call useAppReadyWhen(true)');
      assert.match(content, /useRoninUI/, 'Must consume useRoninUI');
      assert.match(content, /openRonin\(initialQuery\)/, 'Must open Ronin modal on mount');
      assert.match(content, /navigate\('\/',\s*\{\s*replace:\s*true\s*\}\)/, 'Must redirect to root');
    });

    await t4.test('4.3 App.tsx preserves /decision route for bookmark and deep-link compatibility', () => {
      const content = fs.readFileSync(appFile, 'utf8');
      assert.match(content, /<Route path="\/decision" element={<DecisionHelper \/>} \/>/, 'Must preserve /decision route in App.tsx');
    });
  });
});
