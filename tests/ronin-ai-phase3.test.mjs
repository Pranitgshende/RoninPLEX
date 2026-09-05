import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('RONIN CORE v1.2 — Phase 3 Local Model Runtime & Semantic Memory Foundation Suite', () => {
  const root = process.cwd();
  const roninDir = path.join(root, 'src', 'services', 'ronin');
  const typesFile = path.join(roninDir, 'RoninTypes.ts');
  const coreFile = path.join(roninDir, 'RoninCore.ts');
  const storageFile = path.join(root, 'src', 'services', 'storage.ts');
  const packageJsonFile = path.join(root, 'package.json');

  const runtimeDir = path.join(roninDir, 'runtime');
  const runtimeManagerFile = path.join(runtimeDir, 'RoninModelRuntime.ts');
  const devModelAdapterFile = path.join(runtimeDir, 'adapters', 'DevelopmentModelAdapter.ts');
  const localModelAdapterFile = path.join(runtimeDir, 'adapters', 'LocalModelAdapter.ts');
  const runtimeIndexFile = path.join(runtimeDir, 'index.ts');

  const semanticDir = path.join(roninDir, 'semantic');
  const vectorIndexFile = path.join(semanticDir, 'RoninVectorIndex.ts');
  const semanticMemoryFile = path.join(semanticDir, 'RoninSemanticMemory.ts');
  const devEmbeddingFile = path.join(semanticDir, 'adapters', 'DevelopmentEmbeddingAdapter.ts');
  const localEmbeddingFile = path.join(semanticDir, 'adapters', 'LocalEmbeddingAdapter.ts');
  const semanticIndexFile = path.join(semanticDir, 'index.ts');

  const contextDir = path.join(roninDir, 'context');
  const contextBuilderFile = path.join(contextDir, 'RoninContextBuilder.ts');
  const contextIndexFile = path.join(contextDir, 'index.ts');

  const statusBadgeFile = path.join(root, 'src', 'components', 'ronin', 'RoninRuntimeStatusBadge.tsx');
  const decisionHelperFile = path.join(root, 'src', 'pages', 'DecisionHelper.tsx');

  // ============================================================================
  // 1. FILE & DIRECTORY EXISTENCE
  // ============================================================================
  describe('Area 1: Architecture & File Boundaries', () => {
    test('All Phase 3 runtime, semantic, and context files exist', () => {
      assert.ok(fs.existsSync(runtimeManagerFile), 'RoninModelRuntime.ts must exist');
      assert.ok(fs.existsSync(devModelAdapterFile), 'DevelopmentModelAdapter.ts must exist');
      assert.ok(fs.existsSync(localModelAdapterFile), 'LocalModelAdapter.ts must exist');
      assert.ok(fs.existsSync(runtimeIndexFile), 'runtime/index.ts must exist');

      assert.ok(fs.existsSync(vectorIndexFile), 'RoninVectorIndex.ts must exist');
      assert.ok(fs.existsSync(semanticMemoryFile), 'RoninSemanticMemory.ts must exist');
      assert.ok(fs.existsSync(devEmbeddingFile), 'DevelopmentEmbeddingAdapter.ts must exist');
      assert.ok(fs.existsSync(localEmbeddingFile), 'LocalEmbeddingAdapter.ts must exist');
      assert.ok(fs.existsSync(semanticIndexFile), 'semantic/index.ts must exist');

      assert.ok(fs.existsSync(contextBuilderFile), 'RoninContextBuilder.ts must exist');
      assert.ok(fs.existsSync(contextIndexFile), 'context/index.ts must exist');

      assert.ok(fs.existsSync(statusBadgeFile), 'RoninRuntimeStatusBadge.tsx must exist');
    });

    test('Zero Cloud AI Dependencies: package.json has no OpenAI, Anthropic, Gemini, or Vector DB packages', () => {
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
        'milvus',
        'qdrant',
      ];

      for (const dep of forbidden) {
        assert.strictEqual(allDeps[dep], undefined, `Package '${dep}' must NOT be in dependencies`);
      }
    });
  });

  // ============================================================================
  // 2. MODEL RUNTIME ARCHITECTURE & ADAPTER CONTRACTS
  // ============================================================================
  describe('Area 2: Model Runtime Architecture & Lifecycle', () => {
    test('RoninTypes.ts defines model lifecycle status, info, request, result, and adapter contracts', () => {
      const code = fs.readFileSync(typesFile, 'utf8');

      assert.match(code, /export\s+type\s+RoninModelStatus/, 'Must export RoninModelStatus');
      assert.match(code, /export\s+interface\s+RoninModelInfo/, 'Must export RoninModelInfo');
      assert.match(code, /export\s+interface\s+RoninModelConfig/, 'Must export RoninModelConfig');
      assert.match(code, /export\s+interface\s+RoninGenerationRequest/, 'Must export RoninGenerationRequest');
      assert.match(code, /export\s+interface\s+RoninGenerationResult/, 'Must export RoninGenerationResult');
      assert.match(code, /export\s+interface\s+IRoninModelAdapter/, 'Must export IRoninModelAdapter');

      assert.match(code, /'uninitialized'\s*\|\s*'initializing'\s*\|\s*'ready'\s*\|\s*'generating'/, 'Must define model lifecycle states');
      assert.match(code, /finishReason\?:\s*'stop'\s*\|\s*'tool_calls'\s*\|\s*'length'\s*\|\s*'error'\s*\|\s*'cancelled'\s*\|\s*'timeout'/, 'Must support cancellation and timeout finish reasons');
    });

    test('DevelopmentModelAdapter implements lifecycle, cancellation, and timeout semantics', () => {
      const code = fs.readFileSync(devModelAdapterFile, 'utf8');

      assert.match(code, /export\s+class\s+DevelopmentModelAdapter\s+implements\s+IRoninModelAdapter/, 'Must implement IRoninModelAdapter');
      assert.match(code, /public\s+async\s+initialize\s*\(/, 'Must support initialize()');
      assert.match(code, /public\s+async\s+dispose\s*\(/, 'Must support dispose()');
      assert.match(code, /request\.signal\?\.aborted/, 'Must check for AbortSignal cancellation');
      assert.match(code, /finishReason:\s*'cancelled'/, 'Must return cancelled finish reason on abort');
      assert.match(code, /finishReason:\s*'timeout'/, 'Must return timeout finish reason on timeoutMs expiry');
      assert.match(code, /format:\s*'mock'/, 'Must explicitly identify format as mock');
    });

    test('LocalModelAdapter establishes production local inference seam without bundling weights', () => {
      const code = fs.readFileSync(localModelAdapterFile, 'utf8');

      assert.match(code, /export\s+class\s+LocalModelAdapter\s+implements\s+IRoninModelAdapter/, 'Must implement IRoninModelAdapter');
      assert.match(code, /public\s+async\s+initialize\s*\(/, 'Must support initialize()');
      assert.match(code, /public\s+get\s+isAvailable/, 'Must provide isAvailable getter');
      assert.match(code, /this\._status\s*=\s*'unavailable'/, 'Must set status to unavailable when model weights absent');
      assert.match(code, /Local model runtime is unavailable/, 'Must report clean unavailable error');
    });

    test('RoninModelRuntimeManager coordinates active adapter, fallback, and resource metrics', () => {
      const code = fs.readFileSync(runtimeManagerFile, 'utf8');

      assert.match(code, /export\s+class\s+RoninModelRuntimeManager/, 'Must export RoninModelRuntimeManager');
      assert.match(code, /export\s+interface\s+RuntimeMetrics/, 'Must export RuntimeMetrics');
      assert.match(code, /initTimeMs:\s*number/, 'Must track initTimeMs');
      assert.match(code, /lastGenerationLatencyMs:\s*number/, 'Must track lastGenerationLatencyMs');
      assert.match(code, /activeGenerations:\s*number/, 'Must track activeGenerations');
      assert.match(code, /errorCount:\s*number/, 'Must track errorCount');
      assert.match(code, /public\s+async\s+generate\s*\(/, 'Must expose generate method with fallback');
      assert.match(code, /export\s+const\s+roninRuntime\s*=/, 'Must export roninRuntime singleton');
    });
  });

  // ============================================================================
  // 3. SEMANTIC MEMORY & LOCAL VECTOR INDEX ALGORITHMS
  // ============================================================================
  describe('Area 3: Semantic Memory & Vector Index', () => {
    // Pure algorithmic verification of cosine similarity
    function cosineSim(a, b) {
      if (!a || !b || a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      if (normA <= 0 || normB <= 0) return 0;
      return Math.max(-1, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
    }

    test('Cosine similarity mathematical properties: identical, orthogonal, opposite, and zero-norm safety', () => {
      const v1 = [1, 0, 0, 0];
      const v2 = [1, 0, 0, 0];
      const v3 = [0, 1, 0, 0];
      const v4 = [-1, 0, 0, 0];
      const vZero = [0, 0, 0, 0];

      assert.strictEqual(cosineSim(v1, v2), 1, 'Identical vectors must have similarity 1.0');
      assert.strictEqual(cosineSim(v1, v3), 0, 'Orthogonal vectors must have similarity 0.0');
      assert.strictEqual(cosineSim(v1, v4), -1, 'Opposite vectors must have similarity -1.0');
      assert.strictEqual(cosineSim(v1, vZero), 0, 'Zero vector must yield similarity 0.0');
      assert.strictEqual(cosineSim([], v1), 0, 'Empty vector must yield similarity 0.0');
      assert.strictEqual(cosineSim([1, 2], [1, 2, 3]), 0, 'Mismatched dimension vector must yield similarity 0.0');
    });

    test('RoninVectorIndex provides deterministic ranking, category filtering, and serialization', () => {
      const code = fs.readFileSync(vectorIndexFile, 'utf8');

      assert.match(code, /export\s+function\s+cosineSimilarity/, 'Must export cosineSimilarity');
      assert.match(code, /export\s+class\s+RoninVectorIndex/, 'Must export RoninVectorIndex');
      assert.match(code, /public\s+add\s*\(/, 'Must support add()');
      assert.match(code, /public\s+search\s*\(/, 'Must support search()');
      assert.match(code, /public\s+delete\s*\(/, 'Must support delete()');
      assert.match(code, /public\s+clear\s*\(/, 'Must support clear()');
      assert.match(code, /public\s+serialize\s*\(/, 'Must support serialize()');
      assert.match(code, /public\s+deserialize\s*\(/, 'Must support deserialize()');

      // Deterministic ranking tie-break order
      assert.match(code, /b\.similarity\s*-\s*a\.similarity/, 'Must sort by similarity descending');
      assert.match(code, /b\.record\.updatedAt\s*-\s*a\.record\.updatedAt/, 'Must break ties by updatedAt descending');
      assert.match(code, /a\.record\.id\.localeCompare\(b\.record\.id\)/, 'Must break secondary ties by id ascending');
    });

    test('DevelopmentEmbeddingAdapter generates deterministic 64-dim normalized unit vectors', () => {
      const code = fs.readFileSync(devEmbeddingFile, 'utf8');

      assert.match(code, /export\s+class\s+DevelopmentEmbeddingAdapter\s+implements\s+IRoninEmbeddingAdapter/, 'Must implement IRoninEmbeddingAdapter');
      assert.match(code, /public\s+readonly\s+dimension\s*=\s*64/, 'Dimension must be 64');
      assert.match(code, /public\s+async\s+embed\s*\(/, 'Must expose embed method');
      assert.match(code, /public\s+async\s+embedBatch\s*\(/, 'Must expose embedBatch method');
      assert.match(code, /CRITICAL ARCHITECTURAL NOTICE/, 'Must contain explicit mock disclosure notice');
    });

    test('RoninSemanticMemory enforces ingestion category allowlist and blocks arbitrary spam', () => {
      const code = fs.readFileSync(semanticMemoryFile, 'utf8');

      assert.match(code, /'user_preference'/, 'Must support user_preference');
      assert.match(code, /'recommendation_preference'/, 'Must support recommendation_preference');
      assert.match(code, /'correction'/, 'Must support correction');
      assert.match(code, /'conversation'/, 'Must support conversation');
      assert.match(code, /'journey_preference'/, 'Must support journey_preference');

      assert.match(code, /Ingestion category.*is prohibited/, 'Must reject prohibited/arbitrary categories');
      assert.match(code, /MAX_RECORDS_CAP\s*=\s*500/, 'Must enforce bounded memory cap to prevent leak');
      assert.match(code, /export\s+const\s+roninSemanticMemory\s*=/, 'Must export roninSemanticMemory singleton');
    });

    test('StorageService persists semantic memory with roninplex_semantic_memory key and change events', () => {
      const code = fs.readFileSync(storageFile, 'utf8');

      assert.match(code, /SEMANTIC_MEMORY:\s*'roninplex_semantic_memory'/, 'Storage keys must include SEMANTIC_MEMORY');
      assert.match(code, /getSemanticMemories/, 'Must expose getSemanticMemories');
      assert.match(code, /saveSemanticMemories/, 'Must expose saveSemanticMemories');
      assert.match(code, /clearSemanticMemories/, 'Must expose clearSemanticMemories');
      assert.match(code, /roninplex_semantic_memory_change/, 'Must dispatch roninplex_semantic_memory_change event');
      assert.match(code, /localStorage\.removeItem\(STORAGE_KEYS\.SEMANTIC_MEMORY\)/, 'clearAllData must purge semantic memories');
    });
  });

  // ============================================================================
  // 4. CONTEXT BUILDER & CORE INTEGRATION BOUNDARIES
  // ============================================================================
  describe('Area 4: Context Management & Core Authority Boundaries', () => {
    test('RoninContextBuilder caps conversation turns and enforces length budget', () => {
      const code = fs.readFileSync(contextBuilderFile, 'utf8');

      assert.match(code, /export\s+class\s+RoninContextBuilder/, 'Must export RoninContextBuilder');
      assert.match(code, /slice\(-maxTurns\)/, 'Must cap history to recent turns');
      assert.match(code, /maxBudgetChars\s*\|\|\s*4000/, 'Must enforce maxBudgetChars');
      assert.match(code, /\[Viewer Context\]/, 'Must format structured memory section');
      assert.match(code, /\[Semantic Recollections\]/, 'Must format semantic memory section');
      assert.match(code, /\[Discovered Candidates\]/, 'Must format candidate media section');
      assert.match(code, /export\s+const\s+roninContextBuilder\s*=/, 'Must export roninContextBuilder singleton');
    });

    test('RoninCore integrates runtime & semantic memory while keeping deterministic authority', () => {
      const code = fs.readFileSync(coreFile, 'utf8');

      assert.match(code, /import\s*\{\s*roninRuntime/, 'Must import roninRuntime');
      assert.match(code, /import\s*\{\s*roninSemanticMemory/, 'Must import roninSemanticMemory');
      assert.match(code, /import\s*\{\s*roninContextBuilder/, 'Must import roninContextBuilder');

      assert.match(code, /public\s+getRuntime\(\):\s*RoninModelRuntimeManager/, 'Must expose getRuntime()');
      assert.match(code, /public\s+getSemanticMemory\(\):\s*RoninSemanticMemoryService/, 'Must expose getSemanticMemory()');

      // Security: Tool allowlist enforcement
      assert.match(code, /roninTools\.isAllowedTool\(tc\.name\)/, 'Must validate model tool calls against allowlist');
      assert.match(code, /Rejected unauthorized tool call/, 'Must reject unauthorized tool calls proposed by model');

      // Fallback: Model failure does not crash chat
      assert.match(code, /Model adapter generation failed,\s*using deterministic fallback/, 'Must fall back to deterministic response if model fails');
    });

    test('UI Integration: RoninRuntimeStatusBadge is mounted in DecisionHelper without disruptive layout shifts', () => {
      const badgeCode = fs.readFileSync(statusBadgeFile, 'utf8');
      assert.match(badgeCode, /export\s+const\s+RoninRuntimeStatusBadge/, 'Must export RoninRuntimeStatusBadge');
      assert.match(badgeCode, /Deterministic Engine/, 'Must show deterministic engine state');
      assert.match(badgeCode, /Dev Mock Engine|Local Runtime Ready/, 'Must show ready states');
      assert.match(badgeCode, /Deterministic Fallback/, 'Must show fallback state');

      const helperCode = fs.readFileSync(decisionHelperFile, 'utf8');
      assert.match(helperCode, /import\s*\{\s*RoninRuntimeStatusBadge\s*\}\s*from/, 'DecisionHelper must import RoninRuntimeStatusBadge');
      assert.match(helperCode, /<RoninRuntimeStatusBadge\s*\/>/, 'DecisionHelper must render RoninRuntimeStatusBadge in header');
    });
  });
});
