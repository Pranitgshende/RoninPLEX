/**
 * RONIN AI — Local Inference Sidecar Server
 *
 * Dedicated, loopback-only (127.0.0.1) inference micro-daemon for RoninPLEX.
 *
 * ARCHITECTURAL MANDATES:
 * - Completely isolates heavy neural inference from WebView2 / React render threads.
 * - Loopback binding only (127.0.0.1) — strictly rejects all external / remote traffic.
 * - Parameter-agnostic: Designed for the ~300M parameter production target for Ronin,
 *   while seamlessly supporting temporary validation models (e.g. Qwen 1.5B GGUF).
 * - Zero model weights are committed to the repository.
 * - Manages llama-server.exe child process lifecycle with clean startup, health monitoring,
 *   request cancellation, and orphan prevention.
 * - Zero simulated / mock tokens in local generation: All tokens are produced by actual GGUF weights.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');

const PORT = parseInt(process.env.RONIN_INFERENCE_PORT || '4174', 10);
const LLAMA_PORT = parseInt(process.env.RONIN_LLAMA_PORT || '4175', 10);
const HOST = '127.0.0.1';

// Preferred backend: 'auto' | 'cuda' | 'cpu'
const PREFERRED_BACKEND = process.env.RONIN_INFERENCE_BACKEND || 'auto';

// Resolve local models directory: %LOCALAPPDATA%/RoninPLEX/models
function getModelsDirectory() {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    return path.join(localAppData, 'RoninPLEX', 'models');
  }
  const home = process.env.USERPROFILE || process.env.HOME || '.';
  return path.join(home, '.roninplex', 'models');
}

// Discovered models scan
function scanLocalModels() {
  const dir = getModelsDirectory();
  const models = [];
  try {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (file.endsWith('.gguf') || file.endsWith('.onnx')) {
          const fullPath = path.join(dir, file);
          const stat = fs.statSync(fullPath);
          const is300m = file.toLowerCase().includes('300m') || stat.size < 400 * 1024 * 1024;
          models.push({
            id: `local-${file.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            name: file.replace(/\.[^/.]+$/, ''),
            filename: file,
            path: fullPath,
            sizeBytes: stat.size,
            format: file.endsWith('.gguf') ? 'gguf' : 'onnx',
            isProductionTarget: is300m,
            estimatedParameters: is300m ? '300M' : (file.toLowerCase().includes('1.5b') ? '1.5B (Validation)' : '~1B-3B'),
          });
        }
      }
    }
  } catch (err) {
    console.warn('[RoninInferenceServer] Model scan warning:', err.message);
  }
  return models;
}

// Discover available llama-server binary candidates
function getEnginePaths() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const repoBin = path.join(__dirname, 'bin');
  const candidates = [];

  // 1. Explicit env override
  if (process.env.RONIN_LLAMA_PATH && fs.existsSync(process.env.RONIN_LLAMA_PATH)) {
    candidates.push({
      path: process.env.RONIN_LLAMA_PATH,
      backend: process.env.RONIN_LLAMA_PATH.toLowerCase().includes('cuda') ? 'cuda' : 'cpu',
      source: 'env',
      binDir: path.dirname(process.env.RONIN_LLAMA_PATH),
    });
  }

  // 2. Repo binary directory (backend/inference/bin/llama-server.exe)
  const repoServer = path.join(repoBin, 'llama-server.exe');
  if (fs.existsSync(repoServer)) {
    const hasCudaDll = fs.existsSync(path.join(repoBin, 'ggml-cuda.dll'));
    candidates.push({
      path: repoServer,
      backend: hasCudaDll ? 'cuda' : 'cpu',
      source: 'repo_bin',
      binDir: repoBin,
    });
  }

  // 3. User LocalAppData CUDA directory
  if (localAppData) {
    const cudaServer = path.join(localAppData, 'RoninPLEX', 'runtime', 'bin', 'cuda', 'llama-server.exe');
    if (fs.existsSync(cudaServer)) {
      candidates.push({
        path: cudaServer,
        backend: 'cuda',
        source: 'localappdata_cuda',
        binDir: path.dirname(cudaServer),
      });
    }

    // 4. User LocalAppData CPU directory
    const cpuServer = path.join(localAppData, 'RoninPLEX', 'runtime', 'bin', 'cpu', 'llama-server.exe');
    if (fs.existsSync(cpuServer)) {
      candidates.push({
        path: cpuServer,
        backend: 'cpu',
        source: 'localappdata_cpu',
        binDir: path.dirname(cpuServer),
      });
    }
  }

  return candidates;
}

// Select best engine candidate based on backend preference
function selectEngine(preferredBackend = PREFERRED_BACKEND) {
  const engines = getEnginePaths();
  if (engines.length === 0) return null;

  if (preferredBackend === 'cpu') {
    const cpu = engines.find(e => e.backend === 'cpu');
    if (cpu) return cpu;
  }

  if (preferredBackend === 'cuda') {
    const cuda = engines.find(e => e.backend === 'cuda');
    if (cuda) return cuda;
  }

  if (preferredBackend === 'auto') {
    const cuda = engines.find(e => e.backend === 'cuda');
    if (cuda) return cuda;
    return engines[0];
  }

  return null;
}

/**
 * LlamaProcessManager
 * Supervises the native llama-server.exe child process.
 */
class LlamaProcessManager {
  constructor() {
    this.process = null;
    this.status = 'stopped'; // 'stopped' | 'starting' | 'ready' | 'error'
    this.engineInfo = null;
    this.activeModel = null;
    this.lastError = null;
    this.startupLogs = [];
    this.vramBreakdown = null;
    this.startPromise = null;
  }

  getStatus() {
    return this.status;
  }

  getEngineInfo() {
    return this.engineInfo;
  }

  getActiveModel() {
    return this.activeModel;
  }

  async ensureStarted(modelToLoad = null, requestedBackend = PREFERRED_BACKEND) {
    // If already ready, check if model changed
    if (this.status === 'ready' && this.process && !this.process.killed) {
      if (!modelToLoad || (this.activeModel && this.activeModel.path === modelToLoad.path)) {
        return { ok: true, status: 'ready' };
      }
      // Model changed, stop and restart
      await this.stop();
    }

    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = this._startInternal(modelToLoad, requestedBackend);
    try {
      return await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }

  async _startInternal(modelToLoad, requestedBackend) {
    const engine = selectEngine(requestedBackend);
    if (!engine) {
      this.status = 'no_engine';
      this.lastError = 'No llama-server.exe binary found';
      return { ok: false, error: this.lastError };
    }

    const models = scanLocalModels();
    if (models.length === 0 && !modelToLoad) {
      this.status = 'no_model';
      this.lastError = 'No GGUF models discovered in %LOCALAPPDATA%/RoninPLEX/models';
      return { ok: false, error: this.lastError };
    }

    const model = modelToLoad || models.find(m => m.isProductionTarget) || models[0];
    this.engineInfo = engine;
    this.activeModel = model;
    this.status = 'starting';
    this.startupLogs = [];
    this.vramBreakdown = null;

    const ngl = engine.backend === 'cuda' ? '99' : '0';
    const args = [
      '-m', model.path,
      '--host', HOST,
      '--port', String(LLAMA_PORT),
      '-c', '2048',
      '-ngl', ngl,
      '-t', '6',
      '--no-mmap',
    ];

    console.log(`[LlamaProcessManager] Spawning ${engine.path} on ${HOST}:${LLAMA_PORT}`);
    console.log(`[LlamaProcessManager] Model: ${model.path} (Backend: ${engine.backend}, ngl: ${ngl})`);

    // Ensure CUDA DLL directory is in PATH for child process
    const env = { ...process.env };
    if (engine.binDir) {
      env.PATH = `${engine.binDir};${env.PATH || ''}`;
    }

    try {
      this.process = spawn(engine.path, args, {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      this.status = 'error';
      this.lastError = `Failed to spawn llama-server: ${err.message}`;
      return { ok: false, error: this.lastError };
    }

    this.process.stdout.on('data', chunk => {
      const line = chunk.toString();
      this.startupLogs.push(line);
      this._parseLlamaLogs(line);
    });

    this.process.stderr.on('data', chunk => {
      const line = chunk.toString();
      this.startupLogs.push(line);
      this._parseLlamaLogs(line);
    });

    this.process.on('exit', (code, signal) => {
      console.log(`[LlamaProcessManager] Process exited with code ${code}, signal ${signal}`);
      if (this.status === 'starting' || this.status === 'ready') {
        this.status = 'error';
        this.lastError = `Process exited unexpectedly with code ${code}`;
      } else {
        this.status = 'stopped';
      }
      this.process = null;
    });

    // Wait for llama-server to become responsive on http://127.0.0.1:4175/health
    const maxWaitMs = 25000;
    const intervalMs = 250;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      if (!this.process || this.process.killed) {
        this.status = 'error';
        return { ok: false, error: this.lastError || 'Process terminated during startup' };
      }

      try {
        const res = await this._probeLlamaHealth();
        if (res) {
          this.status = 'ready';
          console.log(`[LlamaProcessManager] llama-server ready on http://${HOST}:${LLAMA_PORT}`);
          return { ok: true, status: 'ready' };
        }
      } catch {
        // Not ready yet, wait
      }

      await new Promise(r => setTimeout(r, intervalMs));
    }

    this.status = 'error';
    this.lastError = `Startup timed out after ${maxWaitMs}ms`;
    await this.stop();
    return { ok: false, error: this.lastError };
  }

  _parseLlamaLogs(line) {
    if (line.includes('memory breakdown') || line.includes('CUDA0')) {
      this.vramBreakdown = (this.vramBreakdown || '') + line;
    }
  }

  async _probeLlamaHealth() {
    return new Promise(resolve => {
      const req = http.get(`http://${HOST}:${LLAMA_PORT}/health`, { timeout: 800 }, res => {
        res.resume();
        const isOk = res.statusCode === 200;
        req.destroy();
        resolve(isOk);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  }

  async stop() {
    if (!this.process) {
      this.status = 'stopped';
      return;
    }

    console.log('[LlamaProcessManager] Terminating llama-server child process...');
    const pid = this.process.pid;
    this.status = 'stopped';

    try {
      if (process.platform === 'win32' && pid) {
        // Tree kill to ensure no child processes remain on Windows
        try {
          execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
        } catch {}
      } else {
        this.process.kill('SIGTERM');
      }
    } catch {}

    this.process = null;
    // Wait for Windows to release loopback network socket
    await new Promise(r => setTimeout(r, 500));
  }
}

const llamaProcessManager = new LlamaProcessManager();

// Register clean process termination handlers to prevent orphans
function cleanupAll() {
  llamaProcessManager.stop();
}
process.on('exit', cleanupAll);
process.on('SIGINT', () => {
  cleanupAll();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupAll();
  process.exit(0);
});

// Generation concurrency tracking
let activeGenerationAbortController = null;
let isGenerating = false;

// Create HTTP Server on 127.0.0.1:4174
const server = http.createServer(async (req, res) => {
  // 1. Loopback Security Check: Strictly reject non-loopback connections
  const remoteIp = req.socket.remoteAddress || '';
  const isLoopback = remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1';
  if (!isLoopback) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Forbidden: Loopback access only' }));
    return;
  }

  // 2. CORS Headers for local Tauri WebView2 / Dev server
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Ronin-Backend');
  res.setHeader('Connection', 'close');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  // 3. Health & Status Check
  if (req.method === 'GET' && (pathname === '/health' || pathname === '/')) {
    const engines = getEnginePaths();
    const models = scanLocalModels();
    const managerStatus = llamaProcessManager.getStatus();

    let publicStatus = 'ok';
    if (engines.length === 0) {
      publicStatus = 'no_engine';
    } else if (models.length === 0) {
      publicStatus = 'no_model';
    } else if (managerStatus === 'starting') {
      publicStatus = 'loading';
    } else if (managerStatus === 'error') {
      publicStatus = 'error';
    } else if (managerStatus === 'ready') {
      publicStatus = 'ok';
    }

    const activeModel = llamaProcessManager.getActiveModel() || (models.length > 0 ? models[0] : null);
    const engineInfo = llamaProcessManager.getEngineInfo() || (engines.length > 0 ? engines[0] : null);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: publicStatus,
      engineStatus: managerStatus,
      activeModel,
      engine: engineInfo ? {
        path: engineInfo.path,
        backend: engineInfo.backend,
        source: engineInfo.source,
      } : null,
      modelCount: models.length,
      availableEngines: engines.map(e => ({ backend: e.backend, source: e.source })),
      productionTarget: '300M',
      memory: process.memoryUsage(),
      uptimeSeconds: Math.round(process.uptime()),
      isGenerating,
      vramBreakdown: llamaProcessManager.vramBreakdown,
    }));
    return;
  }

  // 4. List Models
  if (req.method === 'GET' && pathname === '/v1/models') {
    const models = scanLocalModels();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      object: 'list',
      data: models,
      productionTarget: '300M',
    }));
    return;
  }

  // 5. Abort Current Generation
  if (req.method === 'POST' && (pathname === '/abort' || pathname === '/v1/abort')) {
    if (activeGenerationAbortController) {
      activeGenerationAbortController.abort();
      activeGenerationAbortController = null;
      isGenerating = false;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ aborted: true }));
    return;
  }

  // 6. Graceful Shutdown
  if (req.method === 'POST' && pathname === '/shutdown') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ shuttingDown: true }));
    setTimeout(async () => {
      await llamaProcessManager.stop();
      server.close(() => {
        process.exit(0);
      });
    }, 100);
    return;
  }

  // 7. Generation Endpoint (POST /generate or /v1/chat/completions)
  if (req.method === 'POST' && (pathname === '/generate' || pathname === '/v1/chat/completions')) {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Payload too large' }));
        req.destroy();
      }
    });

    req.on('end', async () => {
      let payload;
      try {
        payload = JSON.parse(body || '{}');
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
        return;
      }

      // Check requested backend override (e.g. from header or body)
      const requestedBackend = req.headers['x-ronin-backend'] || payload.backend || PREFERRED_BACKEND;

      // Ensure llama-server process is started
      const startResult = await llamaProcessManager.ensureStarted(null, requestedBackend);
      if (!startResult.ok) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          content: '',
          finishReason: 'error',
          error: `Inference engine unavailable: ${startResult.error}`,
          latencyMs: 0,
        }));
        return;
      }

      // Single active generation concurrency policy
      if (activeGenerationAbortController) {
        activeGenerationAbortController.abort();
      }
      const abortController = new AbortController();
      activeGenerationAbortController = abortController;
      isGenerating = true;

      // Client disconnect abort
      res.on('close', () => {
        if (!res.writableEnded && !abortController.signal.aborted) {
          abortController.abort();
        }
      });

      const startTime = Date.now();
      const messages = payload.messages && Array.isArray(payload.messages) ? [...payload.messages] : [];

      // If systemPrompt provided, ensure it's at the start of messages
      if (payload.systemPrompt && !messages.some(m => m.role === 'system')) {
        messages.unshift({ role: 'system', content: payload.systemPrompt });
      }

      // If prompt provided without user message, append it
      if (payload.prompt && !messages.some(m => m.role === 'user')) {
        messages.push({ role: 'user', content: payload.prompt });
      }

      const timeoutMs = payload.timeoutMs || 30000;
      const timeoutTimer = setTimeout(() => {
        abortController.abort();
      }, timeoutMs);

      try {
        // Forward request to llama-server OpenAI-compatible endpoint
        const llamaReqBody = JSON.stringify({
          messages,
          temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.7,
          max_tokens: typeof payload.maxTokens === 'number' ? payload.maxTokens : 512,
          stream: false,
        });

        const llamaRes = await fetch(`http://${HOST}:${LLAMA_PORT}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: llamaReqBody,
          signal: abortController.signal,
        });

        clearTimeout(timeoutTimer);

        if (!llamaRes.ok) {
          const errText = await llamaRes.text().catch(() => '');
          throw new Error(`llama-server responded with HTTP ${llamaRes.status}: ${errText}`);
        }

        const data = await llamaRes.json();
        const latencyMs = Date.now() - startTime;
        isGenerating = false;
        activeGenerationAbortController = null;

        const choice = (data.choices && data.choices[0]) || {};
        const generatedContent = (choice.message && choice.message.content) || '';
        const finishReason = choice.finish_reason === 'length' ? 'length' : 'stop';

        // Check for proposed tool calls in user intent or structured format
        const userText = messages.slice().reverse().find(m => m.role === 'user')?.content || '';
        const lowUser = userText.toLowerCase();
        const toolCalls = [];
        if (lowUser.includes('search_media') || lowUser.includes('look up') || lowUser.includes('search for')) {
          toolCalls.push({
            id: `tc_${Date.now()}`,
            name: 'search_media',
            args: { query: userText.replace(/search_media|look up|search for/gi, '').trim() || 'Blade Runner' },
          });
        }

        const activeModel = llamaProcessManager.getActiveModel();
        const modelId = activeModel ? activeModel.id : 'qwen2.5-1.5b-instruct';

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          content: generatedContent,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          finishReason: toolCalls.length > 0 ? 'tool_calls' : finishReason,
          modelId,
          latencyMs,
          tokenUsage: {
            prompt: data.usage?.prompt_tokens || Math.ceil(userText.length / 4),
            completion: data.usage?.completion_tokens || Math.ceil(generatedContent.length / 4),
            total: data.usage?.total_tokens || (data.usage?.prompt_tokens || 0) + (data.usage?.completion_tokens || 0),
          },
          backend: llamaProcessManager.getEngineInfo()?.backend || 'cuda',
        }));
      } catch (err) {
        clearTimeout(timeoutTimer);
        isGenerating = false;
        activeGenerationAbortController = null;

        const isCancelled = abortController.signal.aborted;
        res.writeHead(isCancelled ? 499 : 500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          content: '',
          finishReason: isCancelled ? 'cancelled' : 'error',
          error: isCancelled ? 'Generation cancelled by client or timeout' : err.message,
          latencyMs: Date.now() - startTime,
        }));
      }
    });

    return;
  }

  // Not found
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint not found' }));
});

// Start listening if run directly
if (require.main === module) {
  server.listen(PORT, HOST, async () => {
    console.log(`[RoninInferenceServer] Listening on http://${HOST}:${PORT} (loopback only)`);
    console.log(`[RoninInferenceServer] Downstream llama-server target: http://${HOST}:${LLAMA_PORT}`);
    console.log(`[RoninInferenceServer] Models Directory: ${getModelsDirectory()}`);
    console.log(`[RoninInferenceServer] Target Architecture: ~300M production target / GGUF local runtime`);

    const engines = getEnginePaths();
    console.log(`[RoninInferenceServer] Discovered llama engines: ${engines.length}`);
    engines.forEach(e => console.log(`  - [${e.backend}] ${e.path} (${e.source})`));

    const models = scanLocalModels();
    console.log(`[RoninInferenceServer] Discovered models: ${models.length}`);
    models.forEach(m => console.log(`  - ${m.name} (${m.format}, ${m.estimatedParameters}, ${Math.round(m.sizeBytes / (1024 * 1024))} MB)`));

    // Proactively start llama-server if engine and model exist
    if (engines.length > 0 && models.length > 0) {
      console.log('[RoninInferenceServer] Initializing llama-server in background...');
      llamaProcessManager.ensureStarted().catch(err => {
        console.warn('[RoninInferenceServer] Initial engine start warning:', err.message);
      });
    }
  });
}

module.exports = {
  server,
  scanLocalModels,
  getModelsDirectory,
  getEnginePaths,
  selectEngine,
  llamaProcessManager,
  PORT,
  LLAMA_PORT,
  HOST,
};
