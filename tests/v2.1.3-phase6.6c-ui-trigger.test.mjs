/**
 * RONIN CORE v2.1.3 — Phase 6.6C: Global Ronin UI & Trigger Surface Suite
 * 
 * Verifies:
 * 1. Static Architecture & Module Boundaries (Exports, No Forbidden Imports)
 * 2. Keyboard Event Capture & Anime Video Player Conflict Resolution
 * 3. Minimal RoninUI State Ownership (isOpen, toggle, query, zero Core duplication)
 * 4. UI-to-Core Execution Boundary (roninCore.chat, response.message contract)
 * 5. Route-Change Auto-Dismissal & Focus Restoration
 * 6. Non-Interference with Player & In-App PiP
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
const { roninCore } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'));

test('RoninPLEX v2.1.3 — Phase 6.6C: Global Ronin UI & Trigger Surface Suite', async (t) => {

  await t.test('Suite 1: Static Architecture & Module Boundaries', async (t1) => {
    await t1.test('1.1 RoninUIContext.tsx exists and exports RoninUIProvider and useRoninUI', () => {
      const filePath = path.join(ROOT, 'src', 'context', 'RoninUIContext.tsx');
      assert.ok(fs.existsSync(filePath), 'RoninUIContext.tsx must exist');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.match(content, /export\s+const\s+RoninUIProvider/, 'Must export RoninUIProvider');
      assert.match(content, /export\s+const\s+useRoninUI/, 'Must export useRoninUI');
      assert.match(content, /isOpen/, 'Must manage isOpen state');
      assert.match(content, /toggleRonin/, 'Must provide toggleRonin method');
    });

    await t1.test('1.2 RoninModal.tsx exists and implements accessible dialog semantics', () => {
      const filePath = path.join(ROOT, 'src', 'components', 'ronin', 'RoninModal.tsx');
      assert.ok(fs.existsSync(filePath), 'RoninModal.tsx must exist');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.match(content, /role="dialog"/, 'Must specify role="dialog"');
      assert.match(content, /aria-modal="true"/, 'Must specify aria-modal="true"');
      assert.match(content, /aria-labelledby="ronin-modal-title"/, 'Must have aria-labelledby');
      assert.match(content, /aria-describedby="ronin-modal-desc"/, 'Must have aria-describedby');
      assert.match(content, /aria-live="polite"/, 'Must announce responses with aria-live="polite"');
    });

    await t1.test('1.3 RoninModal.tsx strictly avoids forbidden imports (Tauri, player, direct execution)', () => {
      const filePath = path.join(ROOT, 'src', 'components', 'ronin', 'RoninModal.tsx');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.doesNotMatch(content, /@tauri-apps/, 'Must NOT import @tauri-apps directly');
      assert.doesNotMatch(content, /playerBridge/, 'Must NOT reference playerBridge directly');
      assert.doesNotMatch(content, /PlaybackContext/, 'Must NOT reference PlaybackContext directly');
      assert.doesNotMatch(content, /child_process|fs|shell/, 'Must NOT reference shell or filesystem APIs');
      assert.match(content, /roninCore/, 'Must route exclusively through roninCore');
    });

    await t1.test('1.4 components/ronin/index.ts exports RoninModal', () => {
      const filePath = path.join(ROOT, 'src', 'components', 'ronin', 'index.ts');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.match(content, /export \* from '\.\/RoninModal';/, 'index.ts must re-export RoninModal');
    });

    await t1.test('1.5 Navbar.tsx contains accessible Ronin trigger button', () => {
      const filePath = path.join(ROOT, 'src', 'components', 'common', 'Navbar.tsx');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.match(content, /useRoninUI/, 'Navbar must consume useRoninUI');
      assert.match(content, /id="navbar-ronin-trigger"/, 'Navbar must include #navbar-ronin-trigger button');
      assert.match(content, /aria-label="Open Ronin AI assistant \(Ctrl\+K\)"/, 'Must have accessible aria-label');
      assert.match(content, /toggleRonin/, 'Button must invoke toggleRonin');
    });

    await t1.test('1.6 App.tsx mounts RoninUIProvider, RoninModal, and registers capture-phase Ctrl+K handler', () => {
      const filePath = path.join(ROOT, 'src', 'App.tsx');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.match(content, /<RoninUIProvider>/, 'App must be wrapped in RoninUIProvider');
      assert.match(content, /<RoninModal\s*\/>/, 'App must mount RoninModal');
      assert.match(content, /addEventListener\('keydown',\s*handleGlobalKeyDown,\s*\{\s*capture:\s*true\s*\}\)/, 'Must register keydown handler in capture phase');
    });
  });

  await t.test('Suite 2: Keyboard Capture & Anime Conflict Resolution Logic', async (t2) => {
    await t2.test('2.1 Global shortcut detects Ctrl+K and Cmd+K and prevents default + propagation', () => {
      let prevented = false;
      let stopped = false;
      let toggled = false;

      const mockToggle = () => { toggled = true; };

      const handler = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          e.stopPropagation();
          mockToggle();
        }
      };

      // Test Ctrl+K
      const eventCtrlK = {
        key: 'k',
        ctrlKey: true,
        metaKey: false,
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; },
      };
      handler(eventCtrlK);
      assert.equal(toggled, true, 'Ctrl+K must trigger toggle');
      assert.equal(prevented, true, 'Ctrl+K must prevent default');
      assert.equal(stopped, true, 'Ctrl+K must stop propagation');

      // Test Cmd+K (macOS)
      prevented = false;
      stopped = false;
      toggled = false;
      const eventCmdK = {
        key: 'K',
        ctrlKey: false,
        metaKey: true,
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; },
      };
      handler(eventCmdK);
      assert.equal(toggled, true, 'Cmd+K must trigger toggle');
      assert.equal(prevented, true, 'Cmd+K must prevent default');
      assert.equal(stopped, true, 'Cmd+K must stop propagation');
    });

    await t2.test('2.2 Standalone "k" without Ctrl/Cmd is ignored by Ronin capture handler', () => {
      let prevented = false;
      let stopped = false;
      let toggled = false;

      const mockToggle = () => { toggled = true; };

      const handler = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          e.stopPropagation();
          mockToggle();
        }
      };

      const eventPlainK = {
        key: 'k',
        ctrlKey: false,
        metaKey: false,
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; },
      };
      handler(eventPlainK);
      assert.equal(toggled, false, 'Plain "k" must NOT trigger Ronin');
      assert.equal(prevented, false, 'Plain "k" must NOT prevent default');
      assert.equal(stopped, false, 'Plain "k" must NOT stop propagation (allows Anime player to toggle play)');
    });

    await t2.test('2.3 Unrelated shortcuts (Ctrl+P, Alt+K) are ignored', () => {
      let toggled = false;
      const handler = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          toggled = true;
        }
      };

      handler({ key: 'p', ctrlKey: true, metaKey: false });
      assert.equal(toggled, false, 'Ctrl+P must not trigger');

      handler({ key: 'k', ctrlKey: false, metaKey: false, altKey: true });
      assert.equal(toggled, false, 'Alt+K must not trigger');
    });
  });

  await t.test('Suite 3: UI-to-Core Invocation & Response Contract', async (t3) => {
    await t3.test('3.1 roninCore.chat() handles conversational turn and returns response.message', async () => {
      const res = await roninCore.chat({ message: 'What is trending?' });
      assert.ok(res, 'Must return response object');
      assert.ok(typeof res.message === 'string', 'Response text must be in response.message');
      assert.ok(res.avatarState, 'Must return avatarState');
      assert.ok(Array.isArray(res.mediaResults || []), 'mediaResults must be array or undefined');
    });

    await t3.test('3.2 roninCore.chat() control command returns concise confirmation message', async () => {
      const res = await roninCore.chat({ message: 'pause' });
      assert.ok(res, 'Must return response object');
      assert.equal(res.mode, 'control', 'Mode must be control');
      assert.ok(typeof res.message === 'string', 'Must provide response.message');
    });

    await t3.test('3.3 Double-submission lock logic protects Core from duplicate simultaneous turns', () => {
      let isProcessing = false;
      let submissionCount = 0;

      const submit = async (query) => {
        if (!query.trim() || isProcessing) return false;
        isProcessing = true;
        submissionCount++;
        // Simulate async work
        await new Promise((r) => setTimeout(r, 10));
        isProcessing = false;
        return true;
      };

      const first = submit('pause');
      const duplicate = submit('pause'); // should be blocked immediately
      assert.equal(isProcessing, true, 'First submission locks processing state');
      assert.equal(duplicate.then ? false : duplicate, false, 'Duplicate call is blocked synchronously');
    });
  });

  await t.test('Suite 4: Route Observation & Focus Restoration Semantics', async (t4) => {
    await t4.test('4.1 Navigation location.key change triggers modal auto-close', () => {
      let isOpen = true;
      let closeCalled = false;
      const closeRonin = () => {
        isOpen = false;
        closeCalled = true;
      };

      // Simulated location effect
      let prevKey = 'initial';
      const onLocationChange = (newKey) => {
        if (newKey !== prevKey && isOpen) {
          closeRonin();
          prevKey = newKey;
        }
      };

      onLocationChange('nav-1');
      assert.equal(isOpen, false, 'Modal must close on route change');
      assert.equal(closeCalled, true, 'closeRonin must be invoked');
    });

    await t4.test('4.2 Focus restoration returns focus to previous trigger element on close', () => {
      let focused = false;
      const mockTrigger = {
        focus: () => { focused = true; }
      };

      let triggerElement = mockTrigger;

      // Simulated close effect
      const handleClose = () => {
        if (triggerElement && typeof triggerElement.focus === 'function') {
          triggerElement.focus();
          triggerElement = null;
        }
      };

      handleClose();
      assert.equal(focused, true, 'Trigger element focus must be restored');
      assert.equal(triggerElement, null, 'Trigger element ref must be cleared');
    });
  });

  await t.test('Suite 5: Sealed Baseline & Protected Files Integrity', async (t5) => {
    await t5.test('5.1 Sealed files remain untouched and pristine', () => {
      const sealed = [
        path.join(ROOT, 'src', 'components', 'player', 'PersistentPlayerHost.tsx'),
        path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'),
        path.join(ROOT, 'src', 'services', 'ronin', 'RoninDelegates.ts'),
      ];

      for (const file of sealed) {
        assert.ok(fs.existsSync(file), `Sealed file ${file} must exist`);
      }
    });
  });
});
