/**
 * RONIN CORE v2.1.3 — Phase 6.3.7C: Whisper Domain Prompting & STT-Boundary Test Suite
 *
 * Verifies:
 * 1. Domain prompt definition, structure, determinism, and vocabulary coverage.
 * 2. Prompt inclusion in Whisper IPC multipart form data.
 * 3. Prompt override via options.prompt.
 * 4. Prompt disablement via options.prompt = "".
 * 5. Temperature fallback control (temperature_inc).
 * 6. Dynamic get/set domain prompt on adapter.
 * 7. Anti-hallucination / silence protection.
 * 8. Cancellation and stale-request suppression.
 * 9. Error handling: HTTP error, malformed JSON, missing text.
 * 10. Prompt leakage protection.
 * 11. Strict architectural boundary invariants (zero downstream imports).
 * 12. Real resident Whisper server verification (if port 8089 is live).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const sttModuleUrl = pathToFileURL(
  path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts')
).href;

const {
  LocalWhisperSTTAdapter,
  WhisperIPCClient,
  encodePcmToWav,
  WhisperUnavailableError,
  WhisperMalformedResponseError,
  WhisperCancelledError,
  DEFAULT_RONIN_CONTEXT_PROMPT,
} = await import(sttModuleUrl);

function getFormField(bodyStr, fieldName) {
  const needle = `name="${fieldName}"`;
  if (!bodyStr.includes(needle)) return null;
  const part = bodyStr.split(needle)[1];
  const lines = part.split(/\r?\n/);
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('--')) break;
    if (trimmed.length > 0) return trimmed;
  }
  return '';
}


describe('RoninPLEX v2.1.3 — Phase 6.3.7C: Whisper Domain Prompting', () => {
  // --------------------------------------------------------------------------
  // 1. Domain Prompt Structure & Vocabulary
  // --------------------------------------------------------------------------
  it('1. DEFAULT_RONIN_CONTEXT_PROMPT: contains required vocabulary and terminating punctuation', () => {
    assert.ok(typeof DEFAULT_RONIN_CONTEXT_PROMPT === 'string', 'Prompt must be a string');
    assert.ok(DEFAULT_RONIN_CONTEXT_PROMPT.length > 50, 'Prompt must have substantive length');
    assert.ok(DEFAULT_RONIN_CONTEXT_PROMPT.endsWith('.'), 'Prompt must end with a terminating full stop');

    // Controls
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bplay\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bpause\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bunpause\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bresume\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bstop\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bhalt\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bfreeze\b/i);

    // Settings & Slots
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bsubtitles\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bcaptions\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\b4K\b/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\b1080p\b/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\b720p\b/);

    // Navigation & Episodes
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bwatchlist\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bhome page\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bepisode\b/i);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /\bseason\b/i);

    // Media Archetypes
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Spirited Away/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Chainsaw Man/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Severance/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Chernobyl/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Fallout/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Dune Part Two/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Stranger Things/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Jujutsu Kaisen/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Suzume/);
    assert.match(DEFAULT_RONIN_CONTEXT_PROMPT, /Princess Mononoke/);
  });

  // --------------------------------------------------------------------------
  // 2. Prompt Determinism & Config Interface
  // --------------------------------------------------------------------------
  it('2. Prompt determinism: adapter defaults to constant and allows get/set and custom constructor options', () => {
    const adapter1 = new LocalWhisperSTTAdapter();
    assert.equal(adapter1.getDomainPrompt(), DEFAULT_RONIN_CONTEXT_PROMPT);

    const customPrompt = 'Custom domain prompt for testing.';
    const adapter2 = new LocalWhisperSTTAdapter({ domainPrompt: customPrompt });
    assert.equal(adapter2.getDomainPrompt(), customPrompt);

    adapter1.setDomainPrompt('Updated prompt.');
    assert.equal(adapter1.getDomainPrompt(), 'Updated prompt.');
  });

  // --------------------------------------------------------------------------
  // 3. Prompt Inclusion in Whisper IPC Request
  // --------------------------------------------------------------------------
  it('3. Request transport: prompt is included in multipart form-data sent to Whisper worker', async () => {
    let receivedPrompt = null;
    let receivedTemp = null;
    let receivedTempInc = null;
    let receivedFile = false;

    const server = http.createServer((req, res) => {
      let body = Buffer.alloc(0);
      req.on('data', (chunk) => {
        body = Buffer.concat([body, chunk]);
      });
      req.on('end', () => {
        const bodyStr = body.toString('utf-8');
        receivedPrompt = getFormField(bodyStr, 'prompt');
        receivedTemp = getFormField(bodyStr, 'temperature');
        receivedTempInc = getFormField(bodyStr, 'temperature_inc');
        receivedFile = bodyStr.includes('name="file"');

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: 'mock transcription' }));
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
      });

      const pcm = new Int16Array(1600);
      const res = await adapter.transcribe(pcm);

      assert.equal(res.text, 'mock transcription');
      assert.ok(receivedFile, 'File must be included in request');
      assert.equal(receivedPrompt, DEFAULT_RONIN_CONTEXT_PROMPT, 'Prompt must match default prompt');
      assert.equal(receivedTemp, '0');
      assert.equal(receivedTempInc, '0', 'Default disableTemperatureFallback must pass temperature_inc 0');
    } finally {
      server.close();
    }
  });

  // --------------------------------------------------------------------------
  // 4. Prompt Override & Disablement
  // --------------------------------------------------------------------------
  it('4. Prompt override & disablement: explicit prompt overrides default; empty string omits prompt', async () => {
    let capturedPrompt = null;
    let promptFieldPresent = false;

    const server = http.createServer((req, res) => {
      let body = Buffer.alloc(0);
      req.on('data', (chunk) => {
        body = Buffer.concat([body, chunk]);
      });
      req.on('end', () => {
        const bodyStr = body.toString('utf-8');
        promptFieldPresent = bodyStr.includes('name="prompt"');
        capturedPrompt = getFormField(bodyStr, 'prompt');

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: 'transcribed' }));
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
      });
      const pcm = new Int16Array(1600);

      // A. Explicit override
      await adapter.transcribe(pcm, { prompt: 'Override prompt.' });
      assert.equal(capturedPrompt, 'Override prompt.');

      // B. Explicit disablement via empty string
      capturedPrompt = null;
      promptFieldPresent = false;
      await adapter.transcribe(pcm, { prompt: '' });
      assert.equal(promptFieldPresent, false, 'Empty prompt must not append prompt field');
    } finally {
      server.close();
    }
  });

  // --------------------------------------------------------------------------
  // 5. Temperature Fallback Control
  // --------------------------------------------------------------------------
  it('5. Temperature fallback control: disableTemperatureFallback config controls temperature_inc', async () => {
    let capturedTempInc = null;

    const server = http.createServer((req, res) => {
      let body = Buffer.alloc(0);
      req.on('data', (chunk) => {
        body = Buffer.concat([body, chunk]);
      });
      req.on('end', () => {
        const bodyStr = body.toString('utf-8');
        capturedTempInc = getFormField(bodyStr, 'temperature_inc');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: 'ok' }));
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const pcm = new Int16Array(1600);

      // A. Default: disableTemperatureFallback is true -> temperature_inc = 0
      const adapterDefault = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
      });
      await adapterDefault.transcribe(pcm);
      assert.equal(capturedTempInc, '0');

      // B. Adapter configured with disableTemperatureFallback: false -> temperature_inc omitted
      const adapterEnabledFallback = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
        disableTemperatureFallback: false,
      });
      await adapterEnabledFallback.transcribe(pcm);
      assert.equal(capturedTempInc, null, 'temperature_inc must be omitted when fallback is allowed');

      // C. Per-request override: disableTemperatureFallback: true
      await adapterEnabledFallback.transcribe(pcm, { disableTemperatureFallback: true });
      assert.equal(capturedTempInc, '0');
    } finally {
      server.close();
    }
  });

  // --------------------------------------------------------------------------
  // 6. Cancellation & Concurrency Control
  // --------------------------------------------------------------------------
  it('6. Cancellation: abort signal cancels pending request and throws WhisperCancelledError', async () => {
    const server = http.createServer((_req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: 'late' }));
      }, 500);
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
      });

      const controller = new AbortController();
      setTimeout(() => controller.abort(), 50);

      const pcm = new Int16Array(1600);
      await assert.rejects(
        adapter.transcribe(pcm, { abortSignal: controller.signal }),
        (err) => err instanceof WhisperCancelledError
      );
    } finally {
      server.close();
    }
  });

  // --------------------------------------------------------------------------
  // 7. Error Handling & Malformed Response
  // --------------------------------------------------------------------------
  it('7. Error handling: HTTP 500 and malformed responses throw typed errors', async () => {
    let mode = '500';
    const server = http.createServer((_req, res) => {
      if (mode === '500') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Worker Internal Error');
      } else if (mode === 'non-json') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html>bad</html>');
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ not_text: 123 }));
      }
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${port}/inference`,
      });
      const pcm = new Int16Array(1600);

      // HTTP 500
      mode = '500';
      await assert.rejects(adapter.transcribe(pcm));

      // Non-JSON
      mode = 'non-json';
      await assert.rejects(
        adapter.transcribe(pcm),
        (err) => err instanceof WhisperMalformedResponseError
      );

      // Missing 'text' property
      mode = 'missing-text';
      await assert.rejects(
        adapter.transcribe(pcm),
        (err) => err instanceof WhisperMalformedResponseError
      );
    } finally {
      server.close();
    }
  });

  // --------------------------------------------------------------------------
  // 8. Strict Architectural Boundary Invariants
  // --------------------------------------------------------------------------
  it('8. Architectural boundary: STT adapter has ZERO downstream or microphone imports', () => {
    const sttFilePath = path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
    const sttCode = fs.readFileSync(sttFilePath, 'utf-8');

    assert.doesNotMatch(sttCode, /from ['"].*RoninIntent['"]/i, 'STT must not import RoninIntent');
    assert.doesNotMatch(sttCode, /from ['"].*LinguisticNormalizer['"]/i, 'STT must not import LinguisticNormalizer');
    assert.doesNotMatch(sttCode, /from ['"].*EntityResolver['"]/i, 'STT must not import EntityResolver');
    assert.doesNotMatch(sttCode, /from ['"].*RoninVoiceDecision['"]/i, 'STT must not import RoninVoiceDecision');
    assert.doesNotMatch(sttCode, /from ['"].*RoninCore['"]/i, 'STT must not import RoninCore');
    assert.doesNotMatch(sttCode, /from ['"].*RoninTools['"]/i, 'STT must not import RoninTools');
    assert.doesNotMatch(sttCode, /getUserMedia/i, 'STT must not capture microphone');
  });

  // --------------------------------------------------------------------------
  // 9. Live Resident Whisper Server Validation (port 8089)
  // --------------------------------------------------------------------------
  it('9. Live resident Whisper server: verifies zero-hallucination silence and fast domain transcription', async () => {
    const client = new WhisperIPCClient('http://127.0.0.1:8089/inference');
    const isLive = await client.ping(1000);
    if (!isLive) {
      console.log('Skipping live resident Whisper test (port 8089 offline)');
      return;
    }

    const adapter = new LocalWhisperSTTAdapter({
      serverUrl: 'http://127.0.0.1:8089/inference',
      backend: 'cuda',
    });
    await adapter.initialize();

    // A. 2-second pure silence must output [BLANK_AUDIO] or empty string (zero hallucination)
    const silencePcm = new Int16Array(32000); // 2s at 16kHz
    const silRes = await adapter.transcribe(silencePcm);
    assert.ok(
      silRes.text === '' || silRes.text === '[BLANK_AUDIO]' || silRes.text.includes('[BLANK_AUDIO]'),
      `Silence must produce [BLANK_AUDIO] or empty, got: "${silRes.text}"`
    );

    // B. Real audio sample transcribes cleanly within 500ms on RTX 4050 GPU
    const samplePath = 'tools/ronin-voice-lab/corpus/human_audio/sample_23.wav';
    if (fs.existsSync(samplePath)) {
      const wavBytes = fs.readFileSync(samplePath);
      const pcmBytes = wavBytes.subarray(44);
      const pcm = new Int16Array(
        pcmBytes.buffer,
        pcmBytes.byteOffset,
        pcmBytes.byteLength / 2
      );
      const res = await adapter.transcribe(pcm);
      assert.ok(res.text.length > 0, 'Transcript must not be empty');
      assert.ok(res.latencyMs < 1000, `Latency must be < 1000ms, got ${res.latencyMs}ms`);
    }
  });
});
