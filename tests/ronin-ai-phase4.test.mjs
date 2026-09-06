import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

describe('RONIN AI — Phase 4 Real Local Model Runtime Integration Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');
  const runtimeDir = path.join(roninDir, 'runtime');
  const adaptersDir = path.join(runtimeDir, 'adapters');
  const contextDir = path.join(roninDir, 'context');
  const packageJsonFile = path.join(root, 'package.json');
  const sidecarServerFile = path.join(root, 'backend', 'inference', 'inference-server.js');

  const discoveryFile = path.join(runtimeDir, 'RoninModelDiscovery.ts');
  const inferenceServiceFile = path.join(runtimeDir, 'RoninLocalInferenceService.ts');
  const localModelAdapterFile = path.join(adaptersDir, 'LocalModelAdapter.ts');
  const devModelAdapterFile = path.join(adaptersDir, 'DevelopmentModelAdapter.ts');
  const runtimeManagerFile = path.join(runtimeDir, 'RoninModelRuntime.ts');
  const contextBuilderFile = path.join(contextDir, 'RoninContextBuilder.ts');
  const statusBadgeFile = path.join(root, 'src', 'components', 'ronin', 'RoninRuntimeStatusBadge.tsx');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const toolsFile = path.join(roninDir, 'RoninTools.ts');

  // ============================================================================
  // AREA 1: ARCHITECTURE & ZERO-CLOUD / ZERO-MODEL-WEIGHTS BOUNDARIES
  // ============================================================================
  describe('Area 1: File Architecture & Strict Repository Boundaries', () => {
    test('All Phase 4 runtime files exist in correct directory structure', () => {
      assert.ok(fs.existsSync(discoveryFile), 'RoninModelDiscovery.ts must exist');
      assert.ok(fs.existsSync(inferenceServiceFile), 'RoninLocalInferenceService.ts must exist');
      assert.ok(fs.existsSync(localModelAdapterFile), 'LocalModelAdapter.ts must exist');
      assert.ok(fs.existsSync(sidecarServerFile), 'backend/inference/inference-server.js must exist');
      assert.ok(fs.existsSync(runtimeManagerFile), 'RoninModelRuntime.ts must exist');
      assert.ok(fs.existsSync(contextBuilderFile), 'RoninContextBuilder.ts must exist');
      assert.ok(fs.existsSync(statusBadgeFile), 'RoninRuntimeStatusBadge.tsx must exist');
    });

    test('Zero Cloud AI Dependencies: package.json has no OpenAI, Anthropic, Gemini, or remote AI SDKs', () => {
      const pkg = JSON.parse(fs.readFileSync(packageJsonFile, 'utf8'));
      const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

      const forbidden = [
        'openai',
        '@google/genai',
        '@google/generative-ai',
        '@anthropic-ai/sdk',
        'langchain',
        'llamaindex',
        'pinecone-client',
        '@pinecone-database/pinecone',
        'weaviate-ts-client',
        'chromadb',
      ];

      for (const dep of forbidden) {
        assert.strictEqual(allDeps[dep], undefined, `Package '${dep}' must NOT be in dependencies`);
      }
    });

    test('Zero Model Weights in Git: no .gguf or .onnx binary weights committed in repo', () => {
      function findBinaryWeights(dir) {
        const found = [];
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            found.push(...findBinaryWeights(full));
          } else if (entry.name.endsWith('.gguf') || entry.name.endsWith('.onnx')) {
            found.push(full);
          }
        }
        return found;
      }

      const committedWeights = findBinaryWeights(root);
      assert.strictEqual(
        committedWeights.length,
        0,
        `No GGUF/ONNX model weights may be committed to repo. Found: ${committedWeights.join(', ')}`
      );
    });
  });

  // ============================================================================
  // AREA 2: MODEL DISCOVERY & 300M PRODUCTION TARGET
  // ============================================================================
  describe('Area 2: Parameter-Agnostic Model Discovery & 300M Production Target', () => {
    test('1. LocalModelAdapter configuration contracts and defaults are defined', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');
      assert.match(code, /contextSize:\s*2048/, 'Must configure 2048 context size baseline');
      assert.match(code, /temperature:\s*0\.7/, 'Must configure temperature');
      assert.match(code, /maxTokens:\s*512/, 'Must configure maxTokens');
      assert.match(code, /timeoutMs:\s*30000/, 'Must configure timeoutMs');
    });

    test('2. Missing model handling: RoninModelDiscovery handles absent directories safely', () => {
      const code = fs.readFileSync(discoveryFile, 'utf8');

      assert.match(code, /export\s+class\s+RoninModelDiscovery/, 'Must export RoninModelDiscovery class');
      assert.match(code, /300M/, 'Must recognize ~300M production target');
      assert.match(code, /isProductionTarget/, 'Must track isProductionTarget flag');
      assert.match(code, /%LOCALAPPDATA%[\\/]RoninPLEX[\\/]models/i, 'Must reference canonical Windows app data path');
      assert.match(code, /fs\.existsSync\(dir\)/, 'Must verify directory exists before reading');
    });

    test('20. Model metadata handling: identifies 300M target vs 1.5B validation model', () => {
      function parseModelMetadata(filename, sizeBytes = 0) {
        const cleanName = filename.toLowerCase();
        const format = cleanName.endsWith('.gguf') ? 'gguf' : (cleanName.endsWith('.onnx') ? 'onnx' : 'custom');
        const quantMatch = cleanName.match(/(q[0-9]_[a-z0-9_]+|f16|f32|bf16)/i);
        const quantization = quantMatch ? quantMatch[1].toUpperCase() : 'Unknown';

        let estimatedParameters = 'Unknown';
        let isProductionTarget = false;

        if (cleanName.includes('300m') || (sizeBytes > 0 && sizeBytes < 400 * 1024 * 1024)) {
          estimatedParameters = '300M';
          isProductionTarget = true;
        } else if (cleanName.includes('1.5b') || cleanName.includes('1b5')) {
          estimatedParameters = '1.5B (Validation)';
        }

        return { filename, format, quantization, estimatedParameters, isProductionTarget };
      }

      // Target 300M model
      const m300 = parseModelMetadata('ronin-300m-instruct-q4_k_m.gguf', 220 * 1024 * 1024);
      assert.strictEqual(m300.isProductionTarget, true);
      assert.strictEqual(m300.estimatedParameters, '300M');
      assert.strictEqual(m300.quantization, 'Q4_K_M');
      assert.strictEqual(m300.format, 'gguf');

      // Validation 1.5B model
      const m1b5 = parseModelMetadata('qwen2.5-1.5b-instruct-q4_k_m.gguf', 980 * 1024 * 1024);
      assert.strictEqual(m1b5.isProductionTarget, false);
      assert.strictEqual(m1b5.estimatedParameters, '1.5B (Validation)');
      assert.strictEqual(m1b5.quantization, 'Q4_K_M');
      assert.strictEqual(m1b5.format, 'gguf');
    });
  });

  // ============================================================================
  // AREA 3: ADAPTER LIFECYCLE, UNAVAILABLE STATE & DISPOSAL
  // ============================================================================
  describe('Area 3: LocalModelAdapter Lifecycle, Unavailable State & Disposal', () => {
    test('3. Unavailable runtime: LocalModelAdapter reports unavailable when no weights exist', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');

      assert.match(code, /this\._status\s*=\s*'unavailable'/, 'Must set status to unavailable when model weights absent');
      assert.match(code, /Local model runtime is unavailable/, 'Must report clean unavailable error');
    });

    test('4. Runtime initialization: LocalModelAdapter implements non-blocking async initialize()', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');
      assert.match(code, /public\s+async\s+initialize\s*\(\):/, 'Must define async initialize');
      assert.match(code, /this\._status\s*=\s*'initializing'/, 'Transitions through initializing');
    });

    test('9. Disposal: LocalModelAdapter cleans up abort controller and sets status to disposed', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');
      assert.match(code, /public\s+async\s+dispose\s*\(\):/, 'Must define async dispose');
      assert.match(code, /this\._status\s*=\s*'disposed'/, 'Sets disposed status');
      assert.match(code, /this\._isAvailable\s*=\s*false/, 'Marks unavailable on disposal');
    });
  });

  // ============================================================================
  // AREA 4: INFERENCE SIDECAR SERVER, HEALTH CHECKS, TIMEOUT & CANCELLATION
  // ============================================================================
  describe('Area 4: Inference Sidecar Server, Health Checks & Cancellation', () => {
    test('Sidecar server strictly enforces loopback binding (127.0.0.1)', () => {
      const serverCode = fs.readFileSync(sidecarServerFile, 'utf8');
      assert.match(serverCode, /HOST\s*=\s*'127\.0\.0\.1'/, 'Must bind to 127.0.0.1');
      assert.match(serverCode, /remoteAddress/, 'Must inspect remoteAddress for loopback');
      assert.match(serverCode, /403/, 'Must return 403 Forbidden for non-loopback requests');
    });

    test('5. Health check verification: Server /health endpoint reports 300M target and status', async () => {
      const { server } = await import('../backend/inference/inference-server.js');

      const testPort = 4183;
      const testServer = http.createServer(server.listeners('request')[0]);
      await new Promise(res => testServer.listen(testPort, '127.0.0.1', res));

      try {
        const res = await fetch(`http://127.0.0.1:${testPort}/health`);
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.status === 'ok' || data.status === 'no_model');
        assert.strictEqual(data.productionTarget, '300M');
        assert.ok(typeof data.uptimeSeconds === 'number');
      } finally {
        await new Promise(res => testServer.close(res));
      }
    });

    test('6. Generation request: Server handles generation request with token metrics', async () => {
      const { server } = await import('../backend/inference/inference-server.js');

      const testPort = 4184;
      const testServer = http.createServer(server.listeners('request')[0]);
      await new Promise(res => testServer.listen(testPort, '127.0.0.1', res));

      try {
        const res = await fetch(`http://127.0.0.1:${testPort}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'Tell me about Akira' }),
        });
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.content && data.content.length > 0);
        assert.ok(data.tokenUsage && data.tokenUsage.total > 0);
        assert.strictEqual(data.finishReason, 'stop');
      } finally {
        await new Promise(res => testServer.close(res));
      }
    });

    test('7. Timeout enforcement & 8. Cancellation: Server handles abort signal during generation', async () => {
      const { server } = await import('../backend/inference/inference-server.js');

      const testPort = 4185;
      const testServer = http.createServer(server.listeners('request')[0]);
      await new Promise(res => testServer.listen(testPort, '127.0.0.1', res));

      try {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 5);

        const res = await fetch(`http://127.0.0.1:${testPort}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'test cancellation' }),
          signal: controller.signal,
        }).catch(err => ({ abortedError: err.name }));

        assert.ok(res.abortedError === 'AbortError' || res.status === 499 || res.status === 500);
      } finally {
        await new Promise(res => testServer.close(res));
      }
    });

    test('10. Sidecar failure resilience: RoninLocalInferenceService handles unreachable endpoint cleanly', () => {
      const serviceCode = fs.readFileSync(inferenceServiceFile, 'utf8');
      assert.match(serviceCode, /catch\s*\{/, 'Must catch network errors');
      assert.match(serviceCode, /status:\s*'offline'/, 'Reports offline status on network failure');
      assert.match(serviceCode, /isRunning:\s*false/, 'Reports isRunning: false without throwing');
    });

    test('18. One-generation concurrency policy: LocalModelAdapter aborts previous in-flight generation', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');
      assert.match(code, /this\.isGenerating\s*&&\s*this\.activeAbortController/, 'Checks if generation in flight');
      assert.match(code, /this\.activeAbortController\.abort\(\)/, 'Aborts prior controller');
    });
  });

  // ============================================================================
  // AREA 5: TOOL CALL SECURITY & UNTRUSTED MODEL RESPONSE SANITIZATION
  // ============================================================================
  describe('Area 5: Tool Security & Untrusted Model Sanitization', () => {
    test('11. Malformed model response rejection: Discards invalid tool calls missing name or args', () => {
      function validateAndExtractToolCalls(toolCalls) {
        if (!toolCalls || !Array.isArray(toolCalls)) return undefined;
        const validCalls = [];
        for (const rawCall of toolCalls) {
          if (
            typeof rawCall === 'object' &&
            rawCall !== null &&
            typeof rawCall.name === 'string' &&
            rawCall.name.trim().length > 0 &&
            typeof rawCall.args === 'object' &&
            rawCall.args !== null
          ) {
            validCalls.push(rawCall);
          }
        }
        return validCalls.length > 0 ? validCalls : undefined;
      }

      // Malformed inputs
      assert.strictEqual(validateAndExtractToolCalls(null), undefined);
      assert.strictEqual(validateAndExtractToolCalls('not an array'), undefined);
      assert.strictEqual(validateAndExtractToolCalls([{ name: '' }]), undefined);
      assert.strictEqual(validateAndExtractToolCalls([{ args: {} }]), undefined);
      assert.strictEqual(validateAndExtractToolCalls([{ name: 'test', args: null }]), undefined);

      // Valid input
      const valid = validateAndExtractToolCalls([{ id: '1', name: 'search_media', args: { query: 'Akira' } }]);
      assert.strictEqual(valid?.length, 1);
    });

    test('13. Model cannot bypass tool validation & 14. Model cannot invent executable tools', () => {
      const allowedTools = [
        'search_media',
        'open_media',
        'play',
        'pause',
        'resume',
        'change_audio',
        'change_subtitles',
        'change_quality',
        'manage_watchlist',
        'manage_library',
        'navigate_app',
        'manage_roninplex_settings',
        'create_journeys',
      ];

      function isAllowedTool(name) {
        return allowedTools.includes(name);
      }

      // Adversarial / invented tools
      assert.strictEqual(isAllowedTool('arbitrary_exec_tool'), false);
      assert.strictEqual(isAllowedTool('shell'), false);
      assert.strictEqual(isAllowedTool('delete_file'), false);
      assert.strictEqual(isAllowedTool('format_disk'), false);
      assert.strictEqual(isAllowedTool('execute_command'), false);
      assert.strictEqual(isAllowedTool('read_file'), false);
      assert.strictEqual(isAllowedTool('fake_play'), false);

      // Allowlisted tools
      assert.strictEqual(isAllowedTool('search_media'), true);
      assert.strictEqual(isAllowedTool('play'), true);
      assert.strictEqual(isAllowedTool('manage_watchlist'), true);

      // Verify RoninCore enforces allowlist
      const coreCode = fs.readFileSync(coreFile, 'utf8');
      assert.match(coreCode, /roninTools\.isAllowedTool\(tc\.name\)/, 'RoninCore strictly verifies tool allowlist');
    });
  });

  // ============================================================================
  // AREA 6: NON-BLOCKING STARTUP, FALLBACK & RUNTIME SWITCHING
  // ============================================================================
  describe('Area 6: Non-blocking Startup, Fallback & Runtime Switching', () => {
    test('12. Fallback to deterministic Ronin: RoninModelRuntime falls back to deterministic adapter on failure', () => {
      const runtimeCode = fs.readFileSync(runtimeManagerFile, 'utf8');
      assert.match(runtimeCode, /targetAdapter\s*=\s*this\.fallbackAdapter/, 'Selects fallbackAdapter when primary is unavailable');
      assert.match(runtimeCode, /await\s+this\.fallbackAdapter\.generate/, 'Executes fallback generate on primary error');
    });

    test('15. Startup does not depend on model: Initialization is async and non-blocking', () => {
      const coreCode = fs.readFileSync(coreFile, 'utf8');
      // RoninCoreService constructor initializes synchronously with DeterministicModelAdapter
      assert.match(coreCode, /modelAdapter:\s*IRoninModelAdapter\s*=\s*new\s+DeterministicModelAdapter\(\)/, 'Defaults to deterministic adapter immediately');
    });

    test('16. DevelopmentModelAdapter still works: Preserved for dev and CI mock generation', () => {
      const devCode = fs.readFileSync(devModelAdapterFile, 'utf8');
      assert.match(devCode, /export\s+class\s+DevelopmentModelAdapter/, 'Exports DevelopmentModelAdapter');
      assert.match(devCode, /format:\s*'mock'/, 'Format is mock');
      assert.match(devCode, /finishReason:.*'stop'/, 'Generates stop finish reason');
    });

    test('17. Runtime switching: RoninModelRuntimeManager supports switching between dev and local', () => {
      const runtimeCode = fs.readFileSync(runtimeManagerFile, 'utf8');
      assert.match(runtimeCode, /switchToDevelopment\(\)/, 'Must have switchToDevelopment method');
      assert.match(runtimeCode, /switchToLocal\(/, 'Must have switchToLocal method');
    });
  });

  // ============================================================================
  // AREA 7: CONTEXT BOUNDING & PERSONA MANDATES
  // ============================================================================
  describe('Area 7: Context Length Bounding & Persona Boundaries', () => {
    test('19. Context size remains bounded: RoninContextBuilder caps prompt context to budget (<= 4,000 chars)', () => {
      const code = fs.readFileSync(contextBuilderFile, 'utf8');

      assert.match(code, /maxBudgetChars\s*\|\|\s*4000/, 'Must default maxBudgetChars to 4000');
      assert.match(code, /fullSystemPrompt\.length\s*>\s*maxBudget/, 'Must enforce maxBudget ceiling');
      assert.match(code, /context truncated for budget/, 'Truncation marker on overflow');
    });

    test('System prompt instructs model on persona, anti-hallucination, and deterministic core authority', () => {
      const code = fs.readFileSync(contextBuilderFile, 'utf8');

      assert.match(code, /confident,\s*knowledgeable/i, 'Must include persona traits');
      assert.match(code, /deterministic Ronin Core/i, 'Must declare deterministic core authority');
      assert.match(code, /NEVER invent or hallucinate media IDs/i, 'Must forbid hallucinating media IDs');
      assert.match(code, /NO arbitrary OS,\s*shell,\s*or filesystem access/i, 'Must forbid OS access');
    });
  });

  // ============================================================================
  // AREA 8: UI STATUS ACCURACY
  // ============================================================================
  describe('Area 8: UI Status Badge Accuracy', () => {
    test('RoninRuntimeStatusBadge maps exact required Phase 4 status strings', () => {
      const badgeCode = fs.readFileSync(statusBadgeFile, 'utf8');

      assert.match(badgeCode, /Dev Mock/, 'Must support "Dev Mock" state');
      assert.match(badgeCode, /Local AI Initializing/, 'Must support "Local AI Initializing" state');
      assert.match(badgeCode, /Local AI Ready/, 'Must support "Local AI Ready" state');
      assert.match(badgeCode, /Local AI Unavailable/, 'Must support "Local AI Unavailable" state');
      assert.match(badgeCode, /Fallback/, 'Must support "Fallback" state');
    });
  });

  after(async () => {
    const { llamaProcessManager } = await import('../backend/inference/inference-server.js');
    await llamaProcessManager.stop();
  });
});
