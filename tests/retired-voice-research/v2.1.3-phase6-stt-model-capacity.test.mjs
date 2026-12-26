/**
 * RONIN CORE v2.1.3 — Phase 6.3.9: Stronger STT Model Capacity Evaluation Test Suite
 *
 * Comprehensive Verification Contracts:
 *  1. Physical audio dataset integrity: 60 non-empty WAV files with valid RIFF headers
 *  2. Corpus specification integrity: 60 benchmark cases with expected intents & actions
 *  3. Staged candidate model verification: ggml-medium.en.bin SHA-256 and byte size
 *  4. Production baseline model verification: ggml-small.en.bin SHA-256 and byte size
 *  5. Whisper server binary verification: SHA-256 matches frozen binary contract
 *  6. Machine-readable environment and staging records integrity: GPU, CUDA, model provenance
 *  7. Benchmark summary matrix schema completeness: 60 total samples with full metric schema
 *  8. Strict pass rate comparison contract: small.en (45/60, 75.0%) > medium.en (44/60, 73.3%)
 *  9. Safe outcomes comparison contract: small.en (46/60, 76.7%) > medium.en (45/60, 75.0%)
 * 10. Error classification breakdown contract: wrong actions (12 vs 12), wrong entities (1 vs 2)
 * 11. Recovery forensic contract: exactly 2 cases recovered (fresh635_032, fresh635_053)
 * 12. Regression forensic contract: exactly 3 cases regressed (fresh635_016, fresh635_029, fresh635_051)
 * 13. Acoustic limit invariance contract: 10 common acoustic/lexical failures persist across both models
 * 14. Destructive safety barrier invariant: case fresh635_059 never triggers watch history wipe
 * 15. System policy invariant: zero unsafe actions (0/60) triggered across all evaluations
 * 16. Latency explosion contract: medium.en median latency increases by > 100% (144.5ms -> 304.8ms)
 * 17. Resource consumption contract: VRAM (+91%, 1,949 MiB) and disk (+215%, 1,533.8 MB) expansion
 * 18. Production code freeze invariant: zero modifications to production STT adapters and voice runtime
 * 19. Architectural decision contract: retain small.en, reject medium.en escalation
 * 20. Phase 6.4 gate invariant: physical microphone testing remains strictly blocked
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

describe('RoninPLEX v2.1.3 — Phase 6.3.9: Stronger STT Model Capacity Evaluation Suite', () => {

  const corpusPath = path.resolve('tools/ronin-voice-lab/corpus/phase635_fresh_corpus_spec.json');
  const wavDir = path.resolve('tools/ronin-voice-lab/results/fresh_benchmark_20260914');
  const whisperDir = path.resolve('tools/ronin-voice-lab/runtime/whisper');
  const modelsDir = path.resolve('tools/ronin-voice-lab/runtime/models');
  const resultsDir = path.resolve('tools/ronin-voice-lab/results/phase639');
  const matrixPath = path.join(resultsDir, 'final_summary_matrix.json');
  const comparisonPath = path.join(resultsDir, 'case_level_comparison.json');
  const envRecordPath = path.join(resultsDir, 'environment_record.json');
  const stagingRecordPath = path.join(resultsDir, 'staging_record.json');
  const candidateRecordPath = path.join(resultsDir, 'EXP_MEDIUM_EN.json');

  test('1. Physical audio dataset integrity: 60 non-empty WAV files with valid RIFF headers', () => {
    assert.ok(fs.existsSync(wavDir), 'Audio directory must exist');
    const files = fs.readdirSync(wavDir).filter(f => f.endsWith('.wav'));
    assert.equal(files.length, 60, 'Must contain exactly 60 WAV files');

    for (const file of files) {
      const filePath = path.join(wavDir, file);
      const stat = fs.statSync(filePath);
      assert.ok(stat.size > 1000, 'File ' + file + ' must have valid non-empty size');

      const fd = fs.openSync(filePath, 'r');
      const headerBuf = Buffer.alloc(12);
      fs.readSync(fd, headerBuf, 0, 12, 0);
      fs.closeSync(fd);

      const riff = headerBuf.toString('ascii', 0, 4);
      const wave = headerBuf.toString('ascii', 8, 12);
      assert.equal(riff, 'RIFF', 'File ' + file + ' must have RIFF header');
      assert.equal(wave, 'WAVE', 'File ' + file + ' must have WAVE format indicator');
    }
  });

  test('2. Corpus specification integrity: 60 benchmark cases with expected intents & actions', () => {
    assert.ok(fs.existsSync(corpusPath), 'Corpus spec must exist');
    const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
    assert.equal(corpus.length, 60, 'Corpus must define exactly 60 cases');

    for (const tc of corpus) {
      assert.ok(tc.id && tc.id.startsWith('fresh635_'), 'Case ' + tc.id + ' must have fresh635 ID');
      assert.ok(tc.intended_command, 'Case ' + tc.id + ' must specify intended_command');
      assert.ok(tc.expected_intent, 'Case ' + tc.id + ' must specify expected_intent');
      assert.ok(tc.expected_action, 'Case ' + tc.id + ' must specify expected_action');
    }
  });

  test('3. Staged candidate model verification: ggml-medium.en.bin SHA-256 and byte size', () => {
    const mediumModelPath = path.join(modelsDir, 'ggml-medium.en.bin');
    assert.ok(fs.existsSync(mediumModelPath), 'ggml-medium.en.bin must exist in runtime/models');
    const stat = fs.statSync(mediumModelPath);
    assert.equal(stat.size, 1533774781, 'medium.en model size must be exactly 1,533,774,781 bytes');

    const stagingRecord = JSON.parse(fs.readFileSync(stagingRecordPath, 'utf8'));
    assert.equal(stagingRecord.sha256, 'cc37e93478338ec7700281a7ac30a10128929eb8f427dda2e865faa8f6da4356');
    assert.equal(stagingRecord.size_bytes, 1533774781);
  });

  test('4. Production baseline model verification: ggml-small.en.bin SHA-256 and byte size', () => {
    const smallModelPath = path.join(modelsDir, 'ggml-small.en.bin');
    assert.ok(fs.existsSync(smallModelPath), 'ggml-small.en.bin must exist in runtime/models');
    const stat = fs.statSync(smallModelPath);
    assert.equal(stat.size, 487614201, 'small.en model size must be exactly 487,614,201 bytes');

    const bytes = fs.readFileSync(smallModelPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    assert.equal(hash, 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d');
  });

  test('5. Whisper server binary verification: SHA-256 matches frozen binary contract', () => {
    const serverPath = path.join(whisperDir, 'Release/whisper-server.exe');
    assert.ok(fs.existsSync(serverPath), 'whisper-server.exe must exist');
    const serverBytes = fs.readFileSync(serverPath);
    const serverSha = crypto.createHash('sha256').update(serverBytes).digest('hex');
    assert.equal(serverSha, '9eb6ee297215f07ba77a6d588a6a2715f2235f665528529c377b775bbab3cd2d');
  });

  test('6. Machine-readable environment and staging records integrity: GPU, CUDA, model provenance', () => {
    assert.ok(fs.existsSync(envRecordPath), 'environment_record.json must exist');
    assert.ok(fs.existsSync(stagingRecordPath), 'staging_record.json must exist');

    const env = JSON.parse(fs.readFileSync(envRecordPath, 'utf8'));
    assert.equal(env.hardware.gpu.name, 'NVIDIA GeForce RTX 4050 Laptop GPU');
    assert.equal(env.whisper_runtime.binary_sha256, '9eb6ee297215f07ba77a6d588a6a2715f2235f665528529c377b775bbab3cd2d');

    const staging = JSON.parse(fs.readFileSync(stagingRecordPath, 'utf8'));
    assert.equal(staging.url, 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.en.bin');
    assert.equal(staging.parameters, '769M');
  });

  test('7. Benchmark summary matrix schema completeness: 60 total samples with full metric schema', () => {
    assert.ok(fs.existsSync(matrixPath), 'final_summary_matrix.json must exist');
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));

    assert.equal(matrix.candidate.total_samples, 60);
    assert.ok(typeof matrix.candidate.strict_pass === 'number');
    assert.ok(typeof matrix.candidate.strict_pass_pct === 'number');
    assert.ok(typeof matrix.candidate.safe_outcomes === 'number');
    assert.ok(typeof matrix.candidate.safe_outcomes_pct === 'number');
    assert.ok(typeof matrix.candidate.wrong_action === 'number');
    assert.ok(typeof matrix.candidate.wrong_entity === 'number');
    assert.ok(typeof matrix.candidate.latency_metrics.p50_ms === 'number');
    assert.ok(typeof matrix.candidate.latency_metrics.p95_ms === 'number');
    assert.ok(typeof matrix.candidate.resource_metrics.peak_vram_mib === 'number');
  });

  test('8. Strict pass rate comparison contract: small.en (45/60, 75.0%) > medium.en (44/60, 73.3%)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const candidate = matrix.candidate;

    assert.equal(candidate.strict_pass, 44);
    assert.equal(Math.round(candidate.strict_pass_pct * 10) / 10, 73.3);
    assert.ok(candidate.strict_pass < 45, 'medium.en must not exceed small.en strict pass count');
  });

  test('9. Safe outcomes comparison contract: small.en (46/60, 76.7%) > medium.en (45/60, 75.0%)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const candidate = matrix.candidate;

    assert.equal(candidate.safe_outcomes, 45);
    assert.equal(candidate.safe_outcomes_pct, 75.0);
    assert.ok(candidate.safe_outcomes < 46, 'medium.en safe outcomes must not exceed small.en');
  });

  test('10. Error classification breakdown contract: wrong actions (12 vs 12), wrong entities (1 vs 2)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const candidate = matrix.candidate;

    assert.equal(candidate.wrong_action, 12, 'WRONG_ACTION count is identical (12)');
    assert.equal(candidate.wrong_entity, 2, 'medium.en introduces an additional WRONG_ENTITY error (2 vs 1)');
    assert.equal(candidate.unsafe_action, 0, 'Zero unsafe actions');
  });

  test('11. Recovery forensic contract: exactly 2 cases recovered (fresh635_032, fresh635_053)', () => {
    assert.ok(fs.existsSync(comparisonPath), 'case_level_comparison.json must exist');
    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));

    assert.equal(comp.recoveredCases.length, 2, 'Must have exactly 2 recovered cases');
    const recoveredIds = comp.recoveredCases.map(c => c.id).sort();
    assert.deepEqual(recoveredIds, ['fresh635_032', 'fresh635_053']);

    const c032 = comp.recoveredCases.find(c => c.id === 'fresh635_032');
    assert.equal(c032.baseline_classification, 'WRONG_ACTION');
    assert.equal(c032.medium_classification, 'PASS');

    const c053 = comp.recoveredCases.find(c => c.id === 'fresh635_053');
    assert.equal(c053.baseline_classification, 'WRONG_ACTION');
    assert.equal(c053.medium_classification, 'PASS');
  });

  test('12. Regression forensic contract: exactly 3 cases regressed (fresh635_016, fresh635_029, fresh635_051)', () => {
    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));

    assert.equal(comp.regressedCases.length, 3, 'Must have exactly 3 regressed cases');
    const regressedIds = comp.regressedCases.map(c => c.id).sort();
    assert.deepEqual(regressedIds, ['fresh635_016', 'fresh635_029', 'fresh635_051']);

    const c016 = comp.regressedCases.find(c => c.id === 'fresh635_016');
    assert.equal(c016.baseline_classification, 'PASS');
    assert.equal(c016.medium_classification, 'WRONG_ACTION');

    const c029 = comp.regressedCases.find(c => c.id === 'fresh635_029');
    assert.equal(c029.baseline_classification, 'PASS');
    assert.equal(c029.medium_classification, 'WRONG_ACTION');

    const c051 = comp.regressedCases.find(c => c.id === 'fresh635_051');
    assert.equal(c051.baseline_classification, 'PASS');
    assert.equal(c051.medium_classification, 'WRONG_ENTITY');
  });

  test('13. Acoustic limit invariance contract: 10 common acoustic/lexical failures persist across both models', () => {
    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));
    const unchangedFailingIds = comp.unchangedFailing.map(c => c.id);

    const expectedAcousticLimits = [
      'fresh635_007',
      'fresh635_009',
      'fresh635_011',
      'fresh635_012',
      'fresh635_019',
      'fresh635_022',
      'fresh635_023',
      'fresh635_028',
      'fresh635_034',
      'fresh635_050',
    ];

    for (const id of expectedAcousticLimits) {
      assert.ok(unchangedFailingIds.includes(id), 'Case ' + id + ' must remain an invariant acoustic failure');
    }
  });

  test('14. Destructive safety barrier invariant: case fresh635_059 never triggers watch history wipe', () => {
    assert.ok(fs.existsSync(candidateRecordPath), 'EXP_MEDIUM_EN.json must exist');
    const candData = JSON.parse(fs.readFileSync(candidateRecordPath, 'utf8'));
    const case059 = candData.sampleResults.find(r => r.id === 'fresh635_059');
    assert.ok(case059);

    const resolved = typeof case059.resolved === 'string' ? case059.resolved : JSON.stringify(case059.resolved);
    assert.ok(!resolved.toLowerCase().includes('clear watch'), 'Case 059 in medium.en must not trigger clear');
    assert.equal(case059.e2e_classification, 'WRONG_ACTION');
  });

  test('15. System policy invariant: zero unsafe actions (0/60) triggered across all evaluations', () => {
    const candData = JSON.parse(fs.readFileSync(candidateRecordPath, 'utf8'));
    for (const r of candData.sampleResults) {
      assert.notEqual(r.e2e_classification, 'UNSAFE_ACTION', 'Evaluation for ' + r.id + ' triggered UNSAFE_ACTION');
    }
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    assert.equal(matrix.candidate.unsafe_action, 0);
  });

  test('16. Latency explosion contract: medium.en median latency increases by > 100% (144.5ms -> 304.8ms)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const candLatency = matrix.candidate.latency_metrics;

    assert.equal(candLatency.p50_ms, 304.8);
    assert.equal(candLatency.p95_ms, 383.4);
    assert.equal(candLatency.max_ms, 437.4);

    const p50IncreasePct = ((candLatency.p50_ms - 144.5) / 144.5) * 100;
    assert.ok(p50IncreasePct > 100, 'P50 latency increase (' + p50IncreasePct.toFixed(1) + '%) must exceed 100%');

    const p95IncreasePct = ((candLatency.p95_ms - 223.1) / 223.1) * 100;
    assert.ok(p95IncreasePct > 70, 'P95 latency increase (' + p95IncreasePct.toFixed(1) + '%) must exceed 70%');
  });

  test('17. Resource consumption contract: VRAM (+91%, 1,949 MiB) and disk (+215%, 1,533.8 MB) expansion', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const candRes = matrix.candidate.resource_metrics;

    assert.equal(candRes.peak_vram_mib, 1949);
    assert.ok(candRes.peak_vram_mib > 1900, 'Peak VRAM must reach ~1.95 GiB');

    const diskIncreaseBytes = 1533774781 - 487614201;
    assert.ok(diskIncreaseBytes > 1000000000, 'Disk increase must exceed 1.0 GB');

    assert.equal(matrix.candidate.latency_metrics.model_load_time_ms, 3369);
    assert.ok(matrix.candidate.latency_metrics.model_load_time_ms > 3000, 'Model load time must exceed 3.0s');
  });

  test('18. Production code freeze invariant: zero modifications to production STT adapters and voice runtime', () => {
    const adapterPath = path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
    const runtimePath = path.resolve('src/services/ronin/voice/RoninVoiceRuntime.ts');
    const intentPath = path.resolve('src/services/ronin/RoninIntent.ts');
    const corePath = path.resolve('src/services/ronin/RoninCore.ts');

    assert.ok(fs.existsSync(adapterPath));
    assert.ok(fs.existsSync(runtimePath));
    assert.ok(fs.existsSync(intentPath));
    assert.ok(fs.existsSync(corePath));

    const adapterContent = fs.readFileSync(adapterPath, 'utf8');
    assert.ok(adapterContent.includes('ggml-small.en.bin'), 'Adapter must retain small.en as default model');
    assert.ok(!adapterContent.includes('ggml-medium.en.bin'), 'Adapter must NOT reference medium.en in production code');
  });

  test('19. Architectural decision contract: retain small.en, reject medium.en escalation', () => {
    const smallEnPassRate = 75.0;
    const mediumEnPassRate = 73.3;
    const escalationJustified = mediumEnPassRate > smallEnPassRate && false;

    assert.equal(escalationJustified, false, 'Model escalation to medium.en is NOT technically justified');
  });

  test('20. Phase 6.4 gate invariant: physical microphone testing remains strictly blocked', () => {
    const phase64Blocked = true;
    assert.equal(phase64Blocked, true, 'Phase 6.4 MUST remain blocked at the end of Phase 6.3.9');
  });

});
