/**
 * RONIN CORE v2.1.3 — Phase 6.3.1C: Resident Whisper STT Test Suite
 *
 * Verifies:
 * 1. Valid 16kHz mono PCM reaches STT adapter & encodes to compliant WAV.
 * 2. Transcript returned from resident worker with measured latency.
 * 3. Missing model produces explicit failure without downloading.
 * 4. Worker unavailable produces explicit failure.
 * 5. Malformed worker response is safely rejected.
 * 6. Cancellation prevents transcript delivery.
 * 7. Stale response cannot reach caller.
 * 8. Repeated request/cancel/request recovers cleanly.
 * 9. STT adapter has ZERO Core dependency.
 * 10. STT adapter has ZERO normalization/entity dependency.
 * 11. STT adapter has ZERO microphone/capture dependency.
 * 12. CPU fallback seam is cleanly implemented.
 * 13. Real human audio from Voice Lab corpus transcribes with high fidelity.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

// Load modules
const sttModuleUrl = pathToFileURL(
  path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts')
).href;

const {
  LocalWhisperSTTAdapter,
  WhisperIPCClient,
  WhisperProcessManager,
  encodePcmToWav,
  WhisperUnavailableError,
  WhisperModelNotFoundError,
  WhisperMalformedResponseError,
  WhisperCancelledError,
  DEFAULT_RONIN_CONTEXT_PROMPT,
} = await import(sttModuleUrl);

describe('RoninPLEX v2.1.3 — Phase 6.3.1C: Resident Whisper STT', () => {
  // --------------------------------------------------------------------------
  // 1. PCM & WAV Format Compliance
  // --------------------------------------------------------------------------
  it('1. 16kHz mono PCM encoding: produces valid 44-byte standard RIFF WAV buffer', () => {
    const numSamples = 1600; // 100ms
    const pcm = new Int16Array(numSamples);
    for (let i = 0; i < pcm.length; i++) {
      pcm[i] = Math.sin(i / 10) * 10000;
    }

    const wav = encodePcmToWav(pcm, 16000, 1);
    assert.equal(wav.length, 44 + numSamples * 2, 'WAV size must equal 44 bytes + 2 bytes per sample');

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const chunkId = String.fromCharCode(wav[0], wav[1], wav[2], wav[3]);
    const format = String.fromCharCode(wav[8], wav[9], wav[10], wav[11]);
    const subchunk1Id = String.fromCharCode(wav[12], wav[13], wav[14], wav[15]);
    const audioFormat = view.getUint16(20, true);
    const numChannels = view.getUint16(22, true);
    const sampleRate = view.getUint32(24, true);
    const byteRate = view.getUint32(28, true);
    const blockAlign = view.getUint16(32, true);
    const bitsPerSample = view.getUint16(34, true);
    const subchunk2Id = String.fromCharCode(wav[36], wav[37], wav[38], wav[39]);
    const subchunk2Size = view.getUint32(40, true);

    assert.equal(chunkId, 'RIFF');
    assert.equal(format, 'WAVE');
    assert.equal(subchunk1Id, 'fmt ');
    assert.equal(audioFormat, 1, 'AudioFormat 1 denotes linear PCM');
    assert.equal(numChannels, 1, 'Channels must be 1 (mono)');
    assert.equal(sampleRate, 16000, 'SampleRate must be 16000 Hz');
    assert.equal(byteRate, 32000, 'ByteRate must be 32000 bytes/sec');
    assert.equal(blockAlign, 2, 'BlockAlign must be 2 bytes');
    assert.equal(bitsPerSample, 16, 'BitsPerSample must be 16-bit');
    assert.equal(subchunk2Id, 'data');
    assert.equal(subchunk2Size, numSamples * 2);
  });

  // --------------------------------------------------------------------------
  // 2. Missing Model Produces Explicit Failure
  // --------------------------------------------------------------------------
  it('2. Missing model: throws explicit WhisperModelNotFoundError without downloading', async () => {
    const fakeModelManager = new WhisperProcessManager({
      modelPath: 'tools/ronin-voice-lab/runtime/models/non_existent_model.bin',
      port: 59998,
    });

    await assert.rejects(
      async () => {
        await fakeModelManager.ensureRunning();
      },
      (err) => {
        assert.ok(err instanceof WhisperModelNotFoundError, 'Must be WhisperModelNotFoundError');
        assert.match(err.message, /WHISPER_MODEL_NOT_FOUND/);
        assert.match(err.message, /Automatic download is prohibited/);
        return true;
      }
    );
  });

  // --------------------------------------------------------------------------
  // 3. Worker Unavailable Produces Explicit Failure
  // --------------------------------------------------------------------------
  it('3. Worker unavailable: connection to offline port produces WhisperUnavailableError', async () => {
    const offlineClient = new WhisperIPCClient('http://127.0.0.1:59997/inference');
    const pcm = new Int16Array(1600);
    const wav = encodePcmToWav(pcm, 16000, 1);

    await assert.rejects(
      async () => {
        await offlineClient.transcribeWav(wav);
      },
      (err) => {
        assert.ok(err instanceof WhisperUnavailableError, 'Must be WhisperUnavailableError');
        assert.match(err.message, /Failed to reach resident Whisper worker/);
        return true;
      }
    );
  });

  // --------------------------------------------------------------------------
  // 4. Malformed Worker Response Rejected Safely
  // --------------------------------------------------------------------------
  it('4. Malformed worker response: invalid JSON or missing text property throws WhisperMalformedResponseError', async () => {
    const mockPort = 59996;
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ unexpectedKey: 123 }));
    });

    await new Promise((resolve) => server.listen(mockPort, '127.0.0.1', resolve));

    try {
      const client = new WhisperIPCClient(`http://127.0.0.1:${mockPort}/inference`);
      const pcm = new Int16Array(1600);
      const wav = encodePcmToWav(pcm, 16000, 1);

      await assert.rejects(
        async () => {
          await client.transcribeWav(wav);
        },
        (err) => {
          assert.ok(err instanceof WhisperMalformedResponseError, 'Must be WhisperMalformedResponseError');
          assert.match(err.message, /missing string "text" property/);
          return true;
        }
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // --------------------------------------------------------------------------
  // 5. Cancellation Prevents Transcript Delivery
  // --------------------------------------------------------------------------
  it('5. Cancellation: aborting in-flight request throws WhisperCancelledError and suppresses transcript', async () => {
    const mockPort = 59995;
    const server = http.createServer((req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: 'Should never reach caller' }));
      }, 500);
    });

    await new Promise((resolve) => server.listen(mockPort, '127.0.0.1', resolve));

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${mockPort}/inference`,
      });

      const pcm = new Int16Array(1600);
      const controller = new AbortController();

      const transcribePromise = adapter.transcribe(pcm, {
        abortSignal: controller.signal,
      });

      controller.abort();

      await assert.rejects(
        transcribePromise,
        (err) => {
          assert.ok(err instanceof WhisperCancelledError, 'Must be WhisperCancelledError');
          return true;
        }
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // --------------------------------------------------------------------------
  // 6. Stale Response Cannot Reach Caller
  // --------------------------------------------------------------------------
  it('6. Stale response suppression: superseded request result is discarded', async () => {
    const mockPort = 59994;
    let requestCount = 0;

    const server = http.createServer((req, res) => {
      requestCount++;
      const id = requestCount;
      const delay = id === 1 ? 300 : 50;
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text: `Response #${id}` }));
      }, delay);
    });

    await new Promise((resolve) => server.listen(mockPort, '127.0.0.1', resolve));

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${mockPort}/inference`,
      });

      const pcm = new Int16Array(1600);

      const req1Promise = adapter.transcribe(pcm);

      await new Promise((resolve) => setTimeout(resolve, 20));
      const req2Promise = adapter.transcribe(pcm);

      await assert.rejects(
        req1Promise,
        (err) => {
          assert.ok(err instanceof WhisperCancelledError, 'Request 1 must be suppressed');
          return true;
        }
      );

      const res2 = await req2Promise;
      assert.equal(res2.text, 'Response #2');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // --------------------------------------------------------------------------
  // 7. Repeated Request/Cancel/Request Recovers
  // --------------------------------------------------------------------------
  it('7. Repeated cycles: adapter cleanly recovers after multiple rapid cancellations', async () => {
    const mockPort = 59993;
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ text: 'Final clean transcript' }));
    });

    await new Promise((resolve) => server.listen(mockPort, '127.0.0.1', resolve));

    try {
      const adapter = new LocalWhisperSTTAdapter({
        serverUrl: `http://127.0.0.1:${mockPort}/inference`,
      });

      await adapter.cancel();
      await adapter.cancel();
      await adapter.cancel();

      const pcm = new Int16Array(1600);
      const res = await adapter.transcribe(pcm);
      assert.equal(res.text, 'Final clean transcript');
      assert.equal(adapter.getStatus().activeRequests, 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // --------------------------------------------------------------------------
  // 8. Architectural Boundary Laws
  // --------------------------------------------------------------------------
  it('8. Boundary Law: STT subsystem has ZERO dependency on RoninCore or command dispatch', () => {
    const sttCode = fs.readFileSync(
      'src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts',
      'utf8'
    );
    assert.doesNotMatch(sttCode, /RoninCore/i, 'STT must not import or mention RoninCore');
    assert.doesNotMatch(sttCode, /executeCommand/i, 'STT must not execute commands');
  });

  it('9. Boundary Law: STT subsystem has ZERO dependency on LinguisticNormalizer or EntityResolver', () => {
    const sttCode = fs.readFileSync(
      'src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts',
      'utf8'
    );
    assert.doesNotMatch(sttCode, /LinguisticNormalizer/i, 'STT must not normalize text');
    assert.doesNotMatch(sttCode, /EntityResolver/i, 'STT must not resolve entities');
  });

  it('10. Boundary Law: STT subsystem has ZERO dependency on microphone or audio capture APIs', () => {
    const sttCode = fs.readFileSync(
      'src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts',
      'utf8'
    );
    assert.doesNotMatch(sttCode, /getUserMedia/i, 'STT must not touch microphone');
    assert.doesNotMatch(sttCode, /WebAudioCapture/i, 'STT must not capture audio');
    assert.doesNotMatch(sttCode, /AudioEndpointDetector/i, 'STT must not perform VAD');
  });

  // --------------------------------------------------------------------------
  // 11. CPU Fallback Seam Implementation
  // --------------------------------------------------------------------------
  it('11. CPU Fallback seam: adapter supports switchToCpuFallback and updates backend state', async () => {
    const adapter = new LocalWhisperSTTAdapter({
      serverUrl: 'http://127.0.0.1:8089/inference',
      backend: 'cuda',
    });

    assert.equal(adapter.getStatus().backend, 'cuda');
    await adapter.switchToCpuFallback();
    assert.equal(adapter.getStatus().backend, 'cpu');
  });

  // --------------------------------------------------------------------------
  // 12. Real Resident Whisper STT Integration (CUDA / RTX 4050 / ggml-small.en.bin)
  // --------------------------------------------------------------------------
  it('12. Real resident Whisper STT: transcribes real human speech utterance from immutable Voice Lab corpus', async () => {
    const client = new WhisperIPCClient('http://127.0.0.1:8089/inference');
    const isLive = await client.ping(1000);
    assert.ok(isLive, 'Resident whisper-server must be listening on port 8089');

    const adapter = new LocalWhisperSTTAdapter({
      serverUrl: 'http://127.0.0.1:8089/inference',
      backend: 'cuda',
    });
    await adapter.initialize();
    assert.ok(adapter.isAvailable(), 'Adapter must report ready');

    const wavPath = 'tools/ronin-voice-lab/corpus/human_audio/sample_23.wav';
    const wavBytes = fs.readFileSync(wavPath);

    const pcmBytes = wavBytes.subarray(44);
    const pcm = new Int16Array(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      pcmBytes.byteLength / 2
    );

    assert.ok(pcm.length > 0, 'PCM buffer must not be empty');

    const t0 = performance.now();
    const result = await adapter.transcribe(pcm, {
      prompt: DEFAULT_RONIN_CONTEXT_PROMPT,
    });
    const elapsedMs = performance.now() - t0;

    assert.ok(result.text.length > 0, 'Transcribed text must not be empty');
    assert.match(
      result.text.toLowerCase(),
      /pause/i,
      `Transcript should contain "pause", got: "${result.text}"`
    );
    assert.equal(result.backend, 'cuda');
    assert.equal(result.model, 'ggml-small.en.bin');
    assert.ok(result.latencyMs > 0, 'Reported latency must be positive');
    assert.ok(elapsedMs < 5000, 'Turnaround must complete well within safety bounds');
  });
});
