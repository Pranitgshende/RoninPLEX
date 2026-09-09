import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RoninPLEX v2.1.2 — Frameless Windows Titlebar & Auto-Hide Ribbon Suite', () => {
  const root = process.cwd();
  const tauriConfPath = path.join(root, 'src-tauri', 'tauri.conf.json');
  const capabilitiesPath = path.join(root, 'src-tauri', 'capabilities', 'default.json');
  const ribbonPath = path.join(root, 'src', 'components', 'window', 'RoninWindowRibbon.tsx');
  const hookPath = path.join(root, 'src', 'hooks', 'useWindowRibbon.ts');
  const navbarPath = path.join(root, 'src', 'components', 'common', 'Navbar.tsx');
  const appPath = path.join(root, 'src', 'App.tsx');
  const hostPath = path.join(root, 'src', 'components', 'player', 'PersistentPlayerHost.tsx');

  // ============================================================================
  // AREA 1: TAURI CONFIGURATION & CAPABILITIES
  // ============================================================================
  describe('Area 1: Tauri Frameless Configuration & Window Permissions', () => {
    test('tauri.conf.json configures frameless window with decorations: false while preserving resizable and maximized', () => {
      const conf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
      const mainWindow = conf.app.windows.find(w => w.label === 'main');
      assert.ok(mainWindow, 'Main window must be configured');
      assert.strictEqual(mainWindow.decorations, false, 'decorations must be false for custom frameless titlebar');
      assert.strictEqual(mainWindow.resizable, true, 'resizable must be preserved as true');
      assert.strictEqual(mainWindow.maximized, true, 'maximized startup must be preserved');
      assert.strictEqual(mainWindow.fullscreen, false, 'fullscreen must remain false at startup');
      assert.strictEqual(mainWindow.minWidth, 960, 'minWidth constraint must be preserved');
      assert.strictEqual(mainWindow.minHeight, 600, 'minHeight constraint must be preserved');
    });

    test('default.json capability grants required minimum window permissions for caption controls & dragging', () => {
      const cap = JSON.parse(fs.readFileSync(capabilitiesPath, 'utf8'));
      assert.ok(Array.isArray(cap.permissions), 'permissions must be an array');
      
      const required = [
        'core:default',
        'core:window:allow-close',
        'core:window:allow-minimize',
        'core:window:allow-maximize',
        'core:window:allow-unmaximize',
        'core:window:allow-toggle-maximize',
        'core:window:allow-is-maximized',
        'core:window:allow-start-dragging',
        'core:window:allow-set-fullscreen',
      ];

      for (const perm of required) {
        assert.ok(cap.permissions.includes(perm), `Capability must grant '${perm}'`);
      }
    });
  });

  // ============================================================================
  // AREA 2: STATIC APPLICATION NAVBAR INVARIANT
  // ============================================================================
  describe('Area 2: Application Navbar Remains Permanently Static', () => {
    test('Navbar.tsx does not import useWindowRibbon or any auto-hide hooks', () => {
      const navbar = fs.readFileSync(navbarPath, 'utf8');
      assert.doesNotMatch(navbar, /useWindowRibbon/, 'Navbar must NOT import useWindowRibbon');
      assert.doesNotMatch(navbar, /useAutoHideRibbon/, 'Navbar must NOT import useAutoHideRibbon');
      assert.doesNotMatch(navbar, /data-tauri-drag-region/, 'Navbar must NOT become a window drag region');
    });

    test('Navbar.tsx has zero top activation zones or conditional translate-y auto-hide styles', () => {
      const navbar = fs.readFileSync(navbarPath, 'utf8');
      assert.doesNotMatch(navbar, /-translate-y-full/, 'Navbar must NOT have -translate-y-full hiding classes');
      assert.doesNotMatch(navbar, /activationProps/, 'Navbar must NOT have activationProps');
      assert.match(navbar, /className=\{`fixed top-0 left-0 right-0 z-40 transition-all duration-300/, 'Navbar must preserve static z-40 header');
    });
  });

  // ============================================================================
  // AREA 3: CUSTOM WINDOW RIBBON COMPONENT & HOOK ARCHITECTURE
  // ============================================================================
  describe('Area 3: RoninWindowRibbon Component & useWindowRibbon Hook', () => {
    test('RoninWindowRibbon.tsx source file exists and exports component', () => {
      assert.ok(fs.existsSync(ribbonPath), 'RoninWindowRibbon.tsx must exist');
      const code = fs.readFileSync(ribbonPath, 'utf8');
      assert.match(code, /export const RoninWindowRibbon:/, 'Must export RoninWindowRibbon component');
    });

    test('useWindowRibbon.ts source file exists and exports hook with Tauri environment safety', () => {
      assert.ok(fs.existsSync(hookPath), 'useWindowRibbon.ts must exist');
      const code = fs.readFileSync(hookPath, 'utf8');
      assert.match(code, /export function useWindowRibbon/, 'Must export useWindowRibbon hook');
      assert.match(code, /__TAURI_INTERNALS__/, 'Must guard Tauri window calls with environment check');
    });

    test('RoninWindowRibbon defines 6px top activation zone and overlay header at z-[45]', () => {
      const code = fs.readFileSync(ribbonPath, 'utf8');
      // Activation zone (h-1.5 = 6px)
      assert.match(code, /fixed top-0 left-0 right-0 h-1\.5 z-\[45\]/, 'Activation zone must be ~6px (h-1.5) at z-[45]');
      // Ribbon container
      assert.match(code, /fixed top-0 left-0 right-0 h-8 z-\[45\]/, 'Ribbon must be h-8 (32px) at z-[45]');
    });

    test('RoninWindowRibbon respects reduced motion preferences', () => {
      const code = fs.readFileSync(ribbonPath, 'utf8');
      assert.match(code, /useReducedMotion\(\)/, 'Must consume useReducedMotion hook');
      assert.match(code, /reducedMotion \? 'transition-none' : 'transition-\[transform,opacity\] duration-150 ease-out'/, 'Must disable transition if reduced motion preferred');
    });
  });

  // ============================================================================
  // AREA 4: WINDOW DRAGGING & CAPTION CONTROLS
  // ============================================================================
  describe('Area 4: Window Dragging & Native-Style Caption Controls', () => {
    test('Non-interactive area provides native data-tauri-drag-region without redundant JS listeners', () => {
      const code = fs.readFileSync(ribbonPath, 'utf8');
      assert.match(code, /data-tauri-drag-region/, 'Must declare data-tauri-drag-region on drag container');
      assert.doesNotMatch(code, /onPointerDown=\{handleStartDragging\}/, 'Must NOT declare redundant manual startDragging on drag container');
      assert.doesNotMatch(code, /onDoubleClick=\{handleToggleMaximize\}/, 'Must NOT declare competing JS double-click handler on drag container');
    });

    test('Caption controls container isolates buttons from accidental window dragging', () => {
      const code = fs.readFileSync(ribbonPath, 'utf8');
      assert.doesNotMatch(code, /data-tauri-drag-region="false"/, 'Must NOT use fake data-tauri-drag-region="false" opt-out');
      assert.match(code, /pointer-events-auto/, 'Caption controls must retain pointer-events-auto');
    });

    test('Provides Minimize, Maximize/Restore, and Close buttons with proper ARIA and destructive styling', () => {
      const code = fs.readFileSync(ribbonPath, 'utf8');
      // Minimize
      assert.match(code, /aria-label="Minimize Window"/, 'Minimize button must have descriptive aria-label');
      assert.match(code, /onClick=\{handleMinimize\}/, 'Minimize button must bind handleMinimize');
      // Maximize / Restore
      assert.match(code, /aria-label=\{isMaximized \? 'Restore Window' : 'Maximize Window'\}/, 'Maximize button must dynamically reflect state');
      assert.match(code, /onClick=\{handleToggleMaximize\}/, 'Maximize button must bind handleToggleMaximize');
      // Close
      assert.match(code, /aria-label="Close Window"/, 'Close button must have descriptive aria-label');
      assert.match(code, /onClick=\{handleClose\}/, 'Close button must bind handleClose');
      assert.match(code, /hover:bg-red-600 active:bg-red-700/, 'Close button must have destructive red hover treatment');
    });
  });

  // ============================================================================
  // AREA 5: FULLSCREEN SUPPRESSION & PIP COEXISTENCE LAYERING
  // ============================================================================
  describe('Area 5: Fullscreen Suppression & PiP Coexistence Layering', () => {
    test('useWindowRibbon suppresses ribbon strictly when window is fullscreen, preserving windowed /watch titlebar access', () => {
      const hookCode = fs.readFileSync(hookPath, 'utf8');
      assert.match(hookCode, /const isSuppressed = isFullscreen;/, 'isSuppressed must strictly depend on isFullscreen');
      assert.doesNotMatch(hookCode, /location\.pathname\.startsWith\('\/watch'\)/, 'Must NOT suppress titlebar based on /watch route');
      const ribbonCode = fs.readFileSync(ribbonPath, 'utf8');
      assert.match(ribbonCode, /if \(isSuppressed\) \{\s*return null;\s*\}/, 'Ribbon must unmount/return null when suppressed');
    });

    test('Layering hierarchy ensures PiP (z-50) strictly floats above window ribbon (z-[45])', () => {
      const hostCode = fs.readFileSync(hostPath, 'utf8');
      assert.match(hostCode, /fixed z-50 rounded-2xl shadow-2xl/, 'PiP must remain at z-50');
      const ribbonCode = fs.readFileSync(ribbonPath, 'utf8');
      assert.match(ribbonCode, /z-\[45\]/, 'Window ribbon must reside at z-[45]');
    });

    test('App.tsx mounts RoninWindowRibbon globally at root', () => {
      const appCode = fs.readFileSync(appPath, 'utf8');
      assert.match(appCode, /import \{ RoninWindowRibbon \} from '\.\/components\/window\/RoninWindowRibbon';/, 'App must import RoninWindowRibbon');
      assert.match(appCode, /<RoninWindowRibbon \/>/, 'App must render RoninWindowRibbon');
      assert.match(appCode, /\{!isWatchPage && <Navbar \/>\}/, 'Navbar must remain conditionally rendered by route independently');
    });
  });
});
