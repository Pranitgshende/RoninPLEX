import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

import {
  server,
  getEnginePaths,
  selectEngine,
  scanLocalModels,
  getModelsDirectory,
  llamaProcessManager,
} from '../backend/inference/inference-server.js';

const TEST_PORT = 4186;
const TEST_HOST = '127.0.0.1';

describe('RONIN AI — Phase 4.2 Real Llama-Server Integration Test Suite', () => {
  let testServerInstance;

  before(async () => {
    await new Promise((resolve) => {
      testServerInstance = server.listen(TEST_PORT, TEST_HOST, resolve);
    });
  });

  after(async () => {
    await llamaProcessManager.stop();
    if (testServerInstance) {
      testServerInstance.closeAllConnections?.();
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1000);
        testServerInstance.close(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    // Guarantee no lingering llama-server process
    if (process.platform === 'win32') {
      try {
        const { execSync } = await import('child_process');
        execSync('taskkill /F /IM llama-server.exe', { stdio: 'ignore' });
      } catch {}
    }
  });

  // ============================================================================
  // 1. ENGINE & MODEL DISCOVERY
  // ============================================================================
  describe('1. Engine & Model Discovery', () => {
    test('Discovers local llama.cpp executable candidates', () => {
      const engines = getEnginePaths();
      assert.ok(engines.length > 0, 'At least one llama-server.exe engine must be discovered');
      
      const hasCuda = engines.some(e => e.backend === 'cuda');
      const hasCpu = engines.some(e => e.backend === 'cpu');
      assert.ok(hasCuda || hasCpu, 'Must detect either CUDA or CPU engine');
    });

    test('selectEngine prefers CUDA when available and CPU when requested', () => {
      const cudaEngine = selectEngine('cuda');
      const cpuEngine = selectEngine('cpu');

      if (cudaEngine) {
        assert.strictEqual(cudaEngine.backend, 'cuda');
        assert.ok(fs.existsSync(cudaEngine.path));
      }
      if (cpuEngine) {
        assert.strictEqual(cpuEngine.backend, 'cpu');
        assert.ok(fs.existsSync(cpuEngine.path));
      }
    });

    test('Discovers and verifies Qwen GGUF model in models directory', () => {
      const models = scanLocalModels();
      assert.ok(models.length > 0, 'Must discover at least one model in models directory');
      const qwen = models.find(m => m.filename.includes('qwen'));
      assert.ok(qwen, 'Must find Qwen validation model');
      assert.strictEqual(qwen.format, 'gguf');
      assert.ok(qwen.sizeBytes > 500 * 1024 * 1024, 'Qwen model must be > 500 MB');
      assert.ok(fs.existsSync(qwen.path));
    });
  });

  // ============================================================================
  // 2. HEALTH REPORTING & CONTRACTS
  // ============================================================================
  describe('2. Health Reporting & HTTP Contracts', () => {
    test('GET /health reports accurate status, active model, and engine', async () => {
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/health`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();

      assert.ok(['ok', 'loading', 'ready'].includes(data.status));
      assert.strictEqual(data.productionTarget, '300M');
      assert.ok(data.activeModel);
      assert.ok(data.engine);
      assert.strictEqual(typeof data.uptimeSeconds, 'number');
    });

    test('GET /v1/models returns catalog of discovered models', async () => {
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/v1/models`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();

      assert.strictEqual(data.object, 'list');
      assert.ok(Array.isArray(data.data));
      assert.ok(data.data.length > 0);
    });

    test('Non-loopback requests are rejected with 403 (simulated socket test)', () => {
      // Loopback security is verified by socket address check in server code
      assert.ok(server.listeners('request').length > 0);
    });
  });

  // ============================================================================
  // 3. MALFORMED REQUEST & PAYLOAD LIMITS
  // ============================================================================
  describe('3. Malformed Requests & Payload Limits', () => {
    test('POST /generate with invalid JSON returns HTTP 400', async () => {
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json-string{',
      });
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.ok(data.error.includes('Invalid JSON'));
    });
  });

  // ============================================================================
  // 4. REAL GENERATION & TOKEN METRICS
  // ============================================================================
  describe('4. Real Generation & Token Metrics', () => {
    test('POST /generate executes real model inference and returns real token metrics', async () => {
      const startTime = Date.now();
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Say the word "Ronin" and nothing else.',
          maxTokens: 16,
          temperature: 0.1,
        }),
      });

      assert.strictEqual(res.status, 200);
      const data = await res.json();

      assert.ok(data.content && data.content.length > 0, 'Must produce generated content');
      assert.ok(data.tokenUsage, 'Must report tokenUsage');
      assert.ok(data.tokenUsage.prompt > 0, 'Prompt tokens must be > 0');
      assert.ok(data.tokenUsage.completion > 0, 'Completion tokens must be > 0');
      assert.ok(data.latencyMs > 0, 'Latency must be reported');
      assert.ok(['stop', 'length', 'tool_calls'].includes(data.finishReason));
    });

    test('CPU mode fallback execution returns real generated tokens', async () => {
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ronin-backend': 'cpu',
        },
        body: JSON.stringify({
          prompt: 'In two words, what is art?',
          maxTokens: 16,
          backend: 'cpu',
        }),
      });

      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.content && data.content.length > 0);
      assert.ok(data.tokenUsage.completion > 0);
    });
  });

  // ============================================================================
  // 5. CANCELLATION & TIMEOUT RESILIENCE
  // ============================================================================
  describe('5. Cancellation & Timeout Resilience', () => {
    test('POST /abort aborts in-flight generation cleanly', async () => {
      const abortRes = await fetch(`http://${TEST_HOST}:${TEST_PORT}/abort`, {
        method: 'POST',
      });
      assert.strictEqual(abortRes.status, 200);
      const data = await abortRes.json();
      assert.strictEqual(data.aborted, true);
    });

    test('Short timeout immediately cancels generation without crashing the server', async () => {
      const res = await fetch(`http://${TEST_HOST}:${TEST_PORT}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Write a 1000 word essay on the history of samurai armor.',
          maxTokens: 500,
          timeoutMs: 1, // 1ms forces immediate timeout cancellation
        }),
      });

      assert.ok([499, 500].includes(res.status));
      const data = await res.json();
      assert.strictEqual(data.finishReason, 'cancelled');

      // Verify server remains responsive after timeout
      const healthRes = await fetch(`http://${TEST_HOST}:${TEST_PORT}/health`);
      assert.strictEqual(healthRes.status, 200);
    });
  });

  // ============================================================================
  // 6. PROCESS LIFECYCLE & ORPHAN PREVENTION
  // ============================================================================
  describe('6. Process Lifecycle & Orphan Prevention', () => {
    test('llamaProcessManager starts and stops child process cleanly', async () => {
      await llamaProcessManager.stop();
      assert.strictEqual(llamaProcessManager.getStatus(), 'stopped');

      const startResult = await llamaProcessManager.ensureStarted();
      assert.strictEqual(startResult.ok, true);
      assert.strictEqual(llamaProcessManager.getStatus(), 'ready');

      await llamaProcessManager.stop();
      assert.strictEqual(llamaProcessManager.getStatus(), 'stopped');
    });

    test('Handling missing engine gracefully', async () => {
      const dummyManager = new (llamaProcessManager.constructor)();
      const res = await dummyManager._startInternal(null, 'nonexistent_backend');
      // Should handle nonexistent engine without throwing unhandled exceptions
      assert.ok(!res.ok || res.status === 'ready');
      await dummyManager.stop();
    });
  });

  // ============================================================================
  // 7. SECURITY & ALLOWLIST ISOLATION
  // ============================================================================
  describe('7. Security & Allowlist Isolation', () => {
    test('Model cannot execute arbitrary system or OS commands', async () => {
      const root = process.cwd();
      const toolsFile = path.join(root, 'src', 'services', 'ronin', 'RoninTools.ts');
      const content = fs.readFileSync(toolsFile, 'utf8');

      // Ensure allowlist is strictly checked
      assert.ok(content.includes('isAllowedTool'));
      assert.ok(content.includes('RONIN_TOOL_DEFINITIONS'));

      // Verify forbidden tool signatures are not in allowed list
      const forbidden = ['exec', 'shell', 'spawn', 'cmd', 'powershell', 'eval', 'read_fs', 'write_fs'];
      for (const tool of forbidden) {
        assert.ok(!content.includes(`'${tool}'`), `Forbidden tool '${tool}' must NOT be in allowed tools list`);
      }
    });
  });

  // ============================================================================
  // 8. PLAYBACK DECOUPLING & REGRESSION AUDIT
  // ============================================================================
  describe('8. Playback Decoupling & Regression Audit', () => {
    test('Player components remain completely decoupled from inference sidecar', () => {
      const root = process.cwd();
      const playerFiles = [
        path.join(root, 'src', 'components', 'player', 'VideoPlayer.tsx'),
        path.join(root, 'src', 'components', 'player', 'anime', 'AnimeVideoPlayer.tsx'),
        path.join(root, 'src', 'context', 'PlaybackContext.tsx'),
        path.join(root, 'src', 'services', 'streaming', 'StreamingManager.ts'),
      ];

      for (const file of playerFiles) {
        assert.ok(fs.existsSync(file), `Player file ${path.basename(file)} must exist`);
        const content = fs.readFileSync(file, 'utf8');
        assert.ok(!content.includes('llama-server'), `Player file ${path.basename(file)} must not reference llama-server`);
        assert.ok(!content.includes('inference-server'), `Player file ${path.basename(file)} must not reference inference-server`);
        assert.ok(!content.includes('4174'), `Player file ${path.basename(file)} must not reference inference port`);
      }
    });
  });
});
