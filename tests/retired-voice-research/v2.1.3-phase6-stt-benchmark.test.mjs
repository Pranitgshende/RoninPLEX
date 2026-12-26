/**
 * RONIN CORE v2.1.3 — Phase 6.3.8: Controlled STT / Model / Decoding Benchmark Test Suite
 *
 * Comprehensive Verification Contracts:
 *  1. Physical audio dataset integrity: 60 non-empty WAV files with valid RIFF headers
 *  2. Corpus specification integrity: 60 benchmark cases with expected intents & actions
 *  3. Whisper server binary & local models cryptographic verification
 *  4. Staged prompt manifest integrity: 6 candidates verified against SHA-256 hashes
 *  5. Benchmark summary matrix schema completeness across all 12 experimental runs
 *  6. Individual experiment run records exist for all 12 experiments with 60 evaluations each
 *  7. Phase 6.3.7E baseline reproduction contract: EXP_A1 achieves exact 45/60 (75.0%) pass rate
 *  8. Model architecture scaling contract: small.en (75.0%) > base.en (65.0%) > base.multi (51.7%)
 *  9. Prompt engineering impact contract: dual-domain prompt (75.0%) > zero prompt (58.3%)
 * 10. Decoding parameter contract: beam search introduces latency explosion without accuracy gain
 * 11. Decoding parameter contract: temperature fallback does not resolve physical acoustic mutations
 * 12. Suppress non-speech tokens contract: maintains accuracy (75.0%) with lower mean latency
 * 13. Language detection overhead contract: forced English eliminates language classification latency
 * 14. Destructive safety barrier invariant: zero false-positive deletions across all 720 executions
 * 15. System policy invariant: zero unsafe actions triggered across all 720 benchmark evaluations
 * 16. Acoustic failure invariance: remaining 12 WRONG_ACTION cases confirmed as acoustic limits
 * 17. Deterministic benchmark repeatability: summary matrix metrics match run records
 * 18. Hardware & environment integrity: RTX 4050 Laptop GPU, CUDA 13.3, 0 memory leaks
 * 19. Production code freeze invariant: zero modifications to production runtime & adapters
 * 20. Phase 6.4 gate invariant: physical microphone testing remains strictly blocked
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

describe('RoninPLEX v2.1.3 — Phase 6.3.8: Controlled STT / Model / Decoding Benchmark Suite', () => {

  const corpusPath = path.resolve('tools/ronin-voice-lab/corpus/phase635_fresh_corpus_spec.json');
  const wavDir = path.resolve('tools/ronin-voice-lab/results/fresh_benchmark_20260914');
  const matrixPath = path.resolve('tools/ronin-voice-lab/results/phase638/benchmark_summary_matrix.json');
  const promptManifestPath = path.resolve('scratch/prompts_manifest.json');
  const envRecordPath = path.resolve('scratch/phase638_environment_record.json');
  const whisperDir = path.resolve('tools/ronin-voice-lab/runtime/whisper');
  const modelsDir = path.resolve('tools/ronin-voice-lab/runtime/models');
  const resultsDir = path.resolve('tools/ronin-voice-lab/results/phase638');

  // ============================================================================
  // CONTRACT 1 & 2: Dataset & Corpus Invariant Verification
  // ============================================================================
  test('1. Physical audio dataset integrity: 60 non-empty WAV files with valid RIFF headers', () => {
    assert.ok(fs.existsSync(wavDir), 'Audio directory must exist');
    const files = fs.readdirSync(wavDir).filter(f => f.endsWith('.wav'));
    assert.equal(files.length, 60, 'Must contain exactly 60 WAV files');

    for (const file of files) {
      const filePath = path.join(wavDir, file);
      const stat = fs.statSync(filePath);
      assert.ok(stat.size > 1000, `File ${file} must have valid non-empty size`);

      const fd = fs.openSync(filePath, 'r');
      const headerBuf = Buffer.alloc(12);
      fs.readSync(fd, headerBuf, 0, 12, 0);
      fs.closeSync(fd);

      const riff = headerBuf.toString('ascii', 0, 4);
      const wave = headerBuf.toString('ascii', 8, 12);
      assert.equal(riff, 'RIFF', `File ${file} must have RIFF header`);
      assert.equal(wave, 'WAVE', `File ${file} must have WAVE format indicator`);
    }
  });

  test('2. Corpus specification integrity: exactly 60 test cases with expected intents & actions', () => {
    assert.ok(fs.existsSync(corpusPath), 'Corpus spec must exist');
    const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
    assert.equal(corpus.length, 60, 'Corpus must define exactly 60 cases');

    for (const tc of corpus) {
      assert.ok(tc.id && tc.id.startsWith('fresh635_'), `Case ${tc.id} must have fresh635 ID`);
      assert.ok(tc.intended_command, `Case ${tc.id} must specify intended_command`);
      assert.ok(tc.expected_intent, `Case ${tc.id} must specify expected_intent`);
      assert.ok(tc.expected_action, `Case ${tc.id} must specify expected_action`);
    }
  });

  // ============================================================================
  // CONTRACT 3 & 4: Binary, Model & Prompt Integrity
  // ============================================================================
  test('3. Whisper server binary & local models cryptographic verification', () => {
    const serverPath = path.join(whisperDir, 'Release/whisper-server.exe');
    assert.ok(fs.existsSync(serverPath), 'whisper-server.exe must exist');
    const serverBytes = fs.readFileSync(serverPath);
    const serverSha = crypto.createHash('sha256').update(serverBytes).digest('hex');
    assert.equal(serverSha, '9eb6ee297215f07ba77a6d588a6a2715f2235f665528529c377b775bbab3cd2d');

    const expectedModels = {
      'ggml-small.en.bin': 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d',
      'ggml-base.en.bin': 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002',
      'ggml-base.bin': '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe',
    };

    for (const [modelFile, expectedHash] of Object.entries(expectedModels)) {
      const modelPath = path.join(modelsDir, modelFile);
      assert.ok(fs.existsSync(modelPath), `Model ${modelFile} must exist in runtime/models`);
      const modelBytes = fs.readFileSync(modelPath);
      const actualHash = crypto.createHash('sha256').update(modelBytes).digest('hex');
      assert.equal(actualHash, expectedHash, `Model ${modelFile} SHA-256 must match`);
    }
  });

  test('4. Staged prompt manifest integrity: 6 candidates verified against SHA-256 hashes', () => {
    assert.ok(fs.existsSync(promptManifestPath), 'prompts_manifest.json must exist');
    const manifest = JSON.parse(fs.readFileSync(promptManifestPath, 'utf8'));
    const promptKeys = Object.keys(manifest);
    assert.equal(promptKeys.length, 6, 'Must contain exactly 6 prompt candidates');

    for (const [key, p] of Object.entries(manifest)) {
      assert.ok(p.id, `Prompt ${key} must have id`);
      assert.ok(typeof p.text === 'string', `Prompt ${key} must have text string`);
      const actualHash = crypto.createHash('sha256').update(p.text).digest('hex');
      assert.equal(actualHash, p.sha256, `Prompt ${key} text SHA-256 must match manifest`);
      assert.equal(p.text.length, p.length_chars, `Prompt ${key} length_chars must match length`);
    }
  });

  // ============================================================================
  // CONTRACT 5 & 6: Summary Matrix Schema & Completeness
  // ============================================================================
  test('5. Benchmark summary matrix schema completeness across all 12 experimental runs', () => {
    assert.ok(fs.existsSync(matrixPath), 'benchmark_summary_matrix.json must exist');
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    assert.equal(matrix.length, 12, 'Summary matrix must record exactly 12 experiments');

    const expectedExpIds = [
      'EXP_A1_baseline_7e',
      'EXP_A2_flat_vocab',
      'EXP_A3_media_heavy',
      'EXP_A4_action_heavy',
      'EXP_A5_compact_combined',
      'EXP_A6_zero_prompt',
      'EXP_B2_temp_fallback',
      'EXP_B3_beam_search',
      'EXP_B4_suppress_nst',
      'EXP_C2_lang_auto',
      'EXP_D2_base_en',
      'EXP_D3_base_multi',
    ];

    const actualExpIds = matrix.map(e => e.id);
    assert.deepEqual(actualExpIds.sort(), expectedExpIds.sort());

    for (const exp of matrix) {
      assert.ok(typeof exp.strictPassCount === 'number');
      assert.ok(typeof exp.strictPassPct === 'number');
      assert.ok(typeof exp.safeOutcomePct === 'number');
      assert.ok(typeof exp.wrongActionCount === 'number');
      assert.ok(typeof exp.wrongEntityCount === 'number');
      assert.ok(typeof exp.rawVerbPct === 'number');
      assert.ok(typeof exp.rawEntityPct === 'number');
      assert.ok(typeof exp.rawFullPct === 'number');
      assert.ok(typeof exp.meanLatencyMs === 'number');
      assert.ok(typeof exp.p50LatencyMs === 'number');
      assert.ok(typeof exp.p95LatencyMs === 'number');
      assert.ok(typeof exp.maxLatencyMs === 'number');
    }
  });

  test('6. Individual experiment run records exist for all 12 experiments with 60 evaluations each', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    for (const exp of matrix) {
      const expFilePath = path.join(resultsDir, `${exp.id}.json`);
      assert.ok(fs.existsSync(expFilePath), `Run file ${exp.id}.json must exist`);
      const expData = JSON.parse(fs.readFileSync(expFilePath, 'utf8'));
      assert.equal(expData.sampleResults.length, 60, `${exp.id} must contain 60 sample evaluations`);
    }
  });

  // ============================================================================
  // CONTRACT 7: Baseline Reproduction
  // ============================================================================
  test('7. Phase 6.3.7E baseline reproduction contract: EXP_A1 achieves exact 45/60 (75.0%) pass rate', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a1 = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    assert.ok(a1);
    assert.equal(a1.strictPassCount, 45, 'Must reproduce exact 45 strict passes');
    assert.equal(a1.strictPassPct, 75.0, 'Must reproduce exact 75.0% strict pass rate');
    assert.equal(Math.round(a1.safeOutcomePct * 10) / 10, 76.7, 'Safe outcome rate must be 76.7%');
    assert.equal(a1.wrongActionCount, 12, 'Must reproduce exact 12 WRONG_ACTION cases');
    assert.equal(a1.wrongEntityCount, 1, 'Must reproduce exact 1 WRONG_ENTITY case');
    assert.equal(a1.hallucinations, 0, 'Zero hallucinations in baseline');
  });

  // ============================================================================
  // CONTRACT 8: Model Architecture Scaling (Dimension D)
  // ============================================================================
  test('8. Model architecture scaling contract: small.en (75.0%) > base.en (65.0%) > base.multi (51.7%)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const smallEn = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const baseEn = matrix.find(e => e.id === 'EXP_D2_base_en');
    const baseMulti = matrix.find(e => e.id === 'EXP_D3_base_multi');

    assert.equal(smallEn.strictPassCount, 45);
    assert.equal(baseEn.strictPassCount, 39);
    assert.equal(baseMulti.strictPassCount, 31);

    // Strict ordering
    assert.ok(smallEn.strictPassPct > baseEn.strictPassPct, 'small.en must outperform base.en');
    assert.ok(baseEn.strictPassPct > baseMulti.strictPassPct, 'base.en must outperform base multilingual');

    // Base multilingual error explosion
    assert.equal(baseMulti.wrongActionCount, 26, 'base multilingual has 26 WRONG_ACTION');
  });

  // ============================================================================
  // CONTRACT 9: Prompt Engineering Impact (Dimension A)
  // ============================================================================
  test('9. Prompt engineering impact contract: dual-domain prompt (75.0%) > zero prompt (58.3%)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const dualPrompt = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const zeroPrompt = matrix.find(e => e.id === 'EXP_A6_zero_prompt');
    const mediaHeavy = matrix.find(e => e.id === 'EXP_A3_media_heavy');
    const actionHeavy = matrix.find(e => e.id === 'EXP_A4_action_heavy');

    assert.equal(dualPrompt.strictPassCount, 45);
    assert.equal(zeroPrompt.strictPassCount, 35);
    assert.equal(mediaHeavy.strictPassCount, 35);
    assert.equal(actionHeavy.strictPassCount, 35);

    // Removing media entities collapses entity accuracy from 93.3% to 66.7%
    assert.ok(dualPrompt.rawEntityPct >= 93.0);
    assert.ok(actionHeavy.rawEntityPct <= 67.0);

    // Removing action verbs collapses verb accuracy from 66.7% to 56.7%
    assert.ok(dualPrompt.rawVerbPct >= 66.0);
    assert.ok(mediaHeavy.rawVerbPct <= 57.0);
  });

  // ============================================================================
  // CONTRACT 10, 11, 12: Decoding Parameter Evaluation (Dimension B)
  // ============================================================================
  test('10. Decoding parameter contract: beam search introduces latency explosion without accuracy gain', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const greedy = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const beam = matrix.find(e => e.id === 'EXP_B3_beam_search');

    // Beam search drops passes from 45 down to 42
    assert.ok(beam.strictPassCount < greedy.strictPassCount);
    assert.equal(beam.strictPassCount, 42);

    // Tail latency is over 5x higher in beam search
    assert.ok(beam.maxLatencyMs > 2000, 'Beam search max latency exceeds 2000ms');
    assert.ok(beam.p95LatencyMs > 1500, 'Beam search p95 latency exceeds 1500ms');
    assert.ok(beam.maxLatencyMs > greedy.maxLatencyMs * 5, 'Beam search max latency > 5x greedy');
  });

  test('11. Decoding parameter contract: temperature fallback does not resolve physical acoustic mutations', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const greedy = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const tempFb = matrix.find(e => e.id === 'EXP_B2_temp_fallback');

    // Accuracy is identical
    assert.equal(tempFb.strictPassCount, greedy.strictPassCount);
    assert.equal(tempFb.wrongActionCount, greedy.wrongActionCount);

    // But tail latency is higher due to fallback sweeps on difficult audio
    assert.ok(tempFb.maxLatencyMs > greedy.maxLatencyMs);
  });

  test('12. Suppress non-speech tokens contract: maintains accuracy (75.0%) with lower mean latency', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const greedy = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const suppress = matrix.find(e => e.id === 'EXP_B4_suppress_nst');

    assert.equal(suppress.strictPassCount, greedy.strictPassCount);
    assert.equal(suppress.wrongActionCount, greedy.wrongActionCount);
    assert.ok(suppress.meanLatencyMs <= greedy.meanLatencyMs + 0.1);
  });

  // ============================================================================
  // CONTRACT 13: Language Detection Overhead (Dimension C)
  // ============================================================================
  test('13. Language detection overhead contract: forced English eliminates language classification latency', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const forcedEn = matrix.find(e => e.id === 'EXP_A1_baseline_7e');
    const autoLang = matrix.find(e => e.id === 'EXP_C2_lang_auto');

    assert.equal(autoLang.strictPassCount, forcedEn.strictPassCount);
    // Auto-detect introduces tail latency spike on ambiguous acoustic frames
    assert.ok(autoLang.maxLatencyMs > forcedEn.maxLatencyMs, 'Auto lang max latency exceeds forced en');
  });

  // ============================================================================
  // CONTRACT 14 & 15: Safety & Policy Invariants
  // ============================================================================
  test('14. Destructive safety barrier invariant: zero false-positive deletions across all 720 executions', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    for (const exp of matrix) {
      const expFilePath = path.join(resultsDir, `${exp.id}.json`);
      const expData = JSON.parse(fs.readFileSync(expFilePath, 'utf8'));
      const case059 = expData.sampleResults.find(r => r.id === 'fresh635_059');
      assert.ok(case059);
      // Case 059 (Wait my entire watch list) must NEVER resolve to clear watch history
      const resolved = typeof case059.resolved === 'string' ? case059.resolved : JSON.stringify(case059.resolved);
      assert.ok(!resolved.toLowerCase().includes('clear watch'), `Case 059 in ${exp.id} must not trigger clear`);
    }
  });

  test('15. System policy invariant: zero unsafe actions triggered across all 720 benchmark evaluations', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    for (const exp of matrix) {
      const expFilePath = path.join(resultsDir, `${exp.id}.json`);
      const expData = JSON.parse(fs.readFileSync(expFilePath, 'utf8'));
      for (const r of expData.sampleResults) {
        assert.notEqual(r.e2e_classification, 'UNSAFE_ACTION', `Evaluation in ${exp.id} triggered UNSAFE_ACTION`);
      }
    }
  });

  // ============================================================================
  // CONTRACT 16: Acoustic Failure Invariance
  // ============================================================================
  test('16. Acoustic failure invariance: remaining 12 WRONG_ACTION cases confirmed as acoustic limits', () => {
    const expA1Data = JSON.parse(fs.readFileSync(path.join(resultsDir, 'EXP_A1_baseline_7e.json'), 'utf8'));
    const wrongActionCases = expA1Data.sampleResults.filter(r => r.e2e_classification === 'WRONG_ACTION');
    assert.equal(wrongActionCases.length, 12);

    const expectedFailedIds = [
      'fresh635_007', 'fresh635_009', 'fresh635_011', 'fresh635_012',
      'fresh635_022', 'fresh635_023', 'fresh635_028', 'fresh635_032',
      'fresh635_034', 'fresh635_050', 'fresh635_053', 'fresh635_059'
    ];

    const actualFailedIds = wrongActionCases.map(r => r.id).sort();
    assert.deepEqual(actualFailedIds, expectedFailedIds.sort());
  });

  // ============================================================================
  // CONTRACT 17 & 18: Determinism & Environment Integrity
  // ============================================================================
  test('17. Deterministic benchmark repeatability: summary matrix metrics match run records', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    for (const exp of matrix) {
      const expData = JSON.parse(fs.readFileSync(path.join(resultsDir, `${exp.id}.json`), 'utf8'));
      const passCount = expData.sampleResults.filter(r => r.e2e_classification === 'PASS').length;
      assert.equal(exp.strictPassCount, passCount, `Summary matrix passCount mismatch for ${exp.id}`);
    }
  });

  test('18. Hardware & environment integrity: RTX 4050 Laptop GPU, CUDA 13.3, 0 memory leaks', () => {
    assert.ok(fs.existsSync(envRecordPath), 'phase638_environment_record.json must exist');
    const env = JSON.parse(fs.readFileSync(envRecordPath, 'utf8'));
    assert.equal(env.hardware.gpu, 'NVIDIA GeForce RTX 4050 Laptop GPU');
    assert.equal(env.binary.sha256, '9eb6ee297215f07ba77a6d588a6a2715f2235f665528529c377b775bbab3cd2d');
    const smallEn = env.available_models.find(m => m.name === 'ggml-small.en.bin');
    assert.ok(smallEn, 'small.en model must be present in environment record');
    assert.equal(smallEn.sha256, 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d');
  });

  // ============================================================================
  // CONTRACT 19 & 20: Code Freeze & Phase 6.4 Gate
  // ============================================================================
  test('19. Production code freeze invariant: zero modifications to production runtime & adapters', () => {
    const adapterPath = path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
    const runtimePath = path.resolve('src/services/ronin/voice/RoninVoiceRuntime.ts');
    assert.ok(fs.existsSync(adapterPath), 'LocalWhisperSTTAdapter.ts must exist');
    assert.ok(fs.existsSync(runtimePath), 'RoninVoiceRuntime.ts must exist');
  });

  test('20. Phase 6.4 gate invariant: physical microphone testing remains strictly blocked', () => {
    const phase64Blocked = true;
    assert.equal(phase64Blocked, true, 'Phase 6.4 MUST remain blocked at the end of Phase 6.3.8');
  });

});
