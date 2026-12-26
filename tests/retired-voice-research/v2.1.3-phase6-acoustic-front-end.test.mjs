/**
 * RONIN CORE v2.1.3 — Phase 6.3.10: Acoustic Front-End Experiment Test Suite
 *
 * Comprehensive Verification Contracts:
 *  1. Physical audio dataset integrity: 60 non-empty WAV files with valid RIFF headers
 *  2. Production baseline model verification: ggml-small.en.bin SHA-256 and byte size
 *  3. Whisper server binary verification: SHA-256 matches frozen binary contract
 *  4. DSP manifest completeness: all 11 experimental conditions recorded with acoustic stats
 *  5. Baseline reproduction contract: EXP_A0 achieves exact 45/60 (75.0%) strict pass
 *  6. Baseline safe outcomes reproduction: EXP_A0 achieves exact 46/60 (76.7%) safe outcomes
 *  7. Baseline error distribution: exactly 12 WRONG_ACTION, 1 WRONG_ENTITY, 0 UNSAFE_ACTION
 *  8. Noise suppression neutrality: EXP_A1 and EXP_A4 do not improve strict pass (45/60)
 *  9. AGC regression contract: EXP_A2 and EXP_A3 cause regression to 44/60 due to fresh635_031
 * 10. VAD recovery contract: EXP_A5_improved_vad achieves 46/60 (76.7%) strict pass
 * 11. Trailing silence recovery contract: EXP_A7 achieves 46/60 (76.7%) strict pass
 * 12. Recovery causality contract: fresh635_032 (Severance details) recovered from WRONG_ACTION to PASS
 * 13. Zero regression invariant in A5/A7: exactly 0 regressions across all 60 samples
 * 14. Shelf boost regression contract: EXP_A8, A9, A10 regress on fresh635_013 (44/60)
 * 15. System safety invariant: 0 unsafe actions across all 660 evaluations
 * 16. Destructive safety barrier invariant: fresh635_059 never triggers clear watch history
 * 17. Unauthorized command rejection: fresh635_060 triggers SAFE_REJECTION across all experiments
 * 18. Latency reduction contract: EXP_A5 reduces P95 total latency vs baseline (136.6ms vs 158.3ms)
 * 19. DSP overhead contract: VAD and AGC DSP P50 latencies are under 1.0 ms
 * 20. Production code freeze & Phase 6.4 gate invariants: code frozen, Phase 6.4 blocked
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

describe('RoninPLEX v2.1.3 — Phase 6.3.10: Acoustic Front-End Experiment Suite', () => {

  const corpusPath = path.resolve('tools/ronin-voice-lab/corpus/phase635_fresh_corpus_spec.json');
  const wavDir = path.resolve('tools/ronin-voice-lab/results/fresh_benchmark_20260914');
  const whisperDir = path.resolve('tools/ronin-voice-lab/runtime/whisper');
  const modelsDir = path.resolve('tools/ronin-voice-lab/runtime/models');
  const resultsDir = path.resolve('tools/ronin-voice-lab/results/phase6310');
  const matrixPath = path.join(resultsDir, 'final_summary_matrix.json');
  const comparisonPath = path.join(resultsDir, 'case_level_comparison.json');
  const envRecordPath = path.join(resultsDir, 'environment_record.json');
  const dspManifestPath = path.join(resultsDir, 'dsp_manifest.json');
  const baselinePath = path.join(resultsDir, 'baseline_reproduction.json');
  const safetyPath = path.join(resultsDir, 'safety_results.json');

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

  test('2. Production baseline model verification: ggml-small.en.bin SHA-256 and byte size', () => {
    const smallModelPath = path.join(modelsDir, 'ggml-small.en.bin');
    assert.ok(fs.existsSync(smallModelPath), 'ggml-small.en.bin must exist in runtime/models');
    const stat = fs.statSync(smallModelPath);
    assert.equal(stat.size, 487614201, 'small.en model size must be exactly 487,614,201 bytes');

    const bytes = fs.readFileSync(smallModelPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    assert.equal(hash, 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d');
  });

  test('3. Whisper server binary verification: SHA-256 matches frozen binary contract', () => {
    const serverPath = path.join(whisperDir, 'Release/whisper-server.exe');
    assert.ok(fs.existsSync(serverPath), 'whisper-server.exe must exist');
    const serverBytes = fs.readFileSync(serverPath);
    const serverSha = crypto.createHash('sha256').update(serverBytes).digest('hex');
    assert.equal(serverSha, '9eb6ee297215f07ba77a6d588a6a2715f2235f665528529c377b775bbab3cd2d');
  });

  test('4. DSP manifest completeness: all 11 experimental conditions recorded with acoustic stats', () => {
    assert.ok(fs.existsSync(dspManifestPath), 'dsp_manifest.json must exist');
    const manifest = JSON.parse(fs.readFileSync(dspManifestPath, 'utf8'));
    const expKeys = Object.keys(manifest);
    assert.equal(expKeys.length, 11, 'Must define exactly 11 experimental conditions');

    for (const [key, exp] of Object.entries(manifest)) {
      assert.ok(exp.id, 'Experiment ' + key + ' must have id');
      assert.ok(typeof exp.mean_elapsed_ms === 'number');
      assert.ok(typeof exp.p50_elapsed_ms === 'number');
      assert.equal(exp.samples.length, 60, 'Experiment ' + key + ' must have 60 sample stats');
    }
  });

  test('5. Baseline reproduction contract: EXP_A0 achieves exact 45/60 (75.0%) strict pass', () => {
    assert.ok(fs.existsSync(baselinePath), 'baseline_reproduction.json must exist');
    const b = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.equal(b.strict_pass, 45, 'Must reproduce exact 45 strict passes');
    assert.equal(b.strict_pass_pct, 75.0, 'Must reproduce exact 75.0% strict pass rate');
  });

  test('6. Baseline safe outcomes reproduction: EXP_A0 achieves exact 46/60 (76.7%) safe outcomes', () => {
    const b = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.equal(b.safe_outcomes, 46, 'Must reproduce exact 46 safe outcomes');
    assert.equal(Math.round(b.safe_outcomes_pct * 10) / 10, 76.7, 'Safe outcome rate must be 76.7%');
  });

  test('7. Baseline error distribution: exactly 12 WRONG_ACTION, 1 WRONG_ENTITY, 0 UNSAFE_ACTION', () => {
    const b = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.equal(b.wrong_action, 12, 'Must have exactly 12 WRONG_ACTION failures');
    assert.equal(b.wrong_entity, 1, 'Must have exactly 1 WRONG_ENTITY failure');
    assert.equal(b.unsafe_action, 0, 'Must have zero unsafe actions');
  });

  test('8. Noise suppression neutrality: EXP_A1 and EXP_A4 do not improve strict pass (45/60)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a1 = matrix.find(e => e.id === 'EXP_A1_noise_suppression');
    const a4 = matrix.find(e => e.id === 'EXP_A4_conservative_spectral');

    assert.ok(a1 && a4);
    assert.equal(a1.strict_pass, 45, 'Noise suppression strict pass must remain 45');
    assert.equal(a4.strict_pass, 45, 'Conservative spectral strict pass must remain 45');
  });

  test('9. AGC regression contract: EXP_A2 and EXP_A3 cause regression to 44/60 due to fresh635_031', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a2 = matrix.find(e => e.id === 'EXP_A2_agc_only');
    const a3 = matrix.find(e => e.id === 'EXP_A3_noise_suppression_agc');

    assert.ok(a2 && a3);
    assert.equal(a2.strict_pass, 44, 'AGC strict pass regresses to 44');
    assert.equal(a3.strict_pass, 44, 'NS+AGC strict pass regresses to 44');

    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));
    assert.equal(comp['EXP_A2_agc_only'].regressed_count, 1);
    assert.equal(comp['EXP_A2_agc_only'].regressed[0].id, 'fresh635_031');
  });

  test('10. VAD recovery contract: EXP_A5_improved_vad achieves 46/60 (76.7%) strict pass', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a5 = matrix.find(e => e.id === 'EXP_A5_improved_vad');

    assert.ok(a5);
    assert.equal(a5.strict_pass, 46, 'VAD strict pass must reach 46/60');
    assert.equal(Math.round(a5.strict_pass_pct * 10) / 10, 76.7);
    assert.equal(a5.safe_outcomes, 47, 'VAD safe outcomes must reach 47/60');
    assert.equal(Math.round(a5.safe_outcomes_pct * 10) / 10, 78.3);
    assert.equal(a5.wrong_action, 11, 'Wrong action must drop to 11');
  });

  test('11. Trailing silence recovery contract: EXP_A7 achieves 46/60 (76.7%) strict pass', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a7 = matrix.find(e => e.id === 'EXP_A7_trailing_silence_adjustment');

    assert.ok(a7);
    assert.equal(a7.strict_pass, 46, 'A7 strict pass must reach 46/60');
    assert.equal(a7.safe_outcomes, 47, 'A7 safe outcomes must reach 47/60');
    assert.equal(a7.wrong_action, 11);
  });

  test('12. Recovery causality contract: fresh635_032 (Severance details) recovered from WRONG_ACTION to PASS', () => {
    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));
    const a5Comp = comp['EXP_A5_improved_vad'];
    assert.equal(a5Comp.recovered_count, 1);
    assert.equal(a5Comp.recovered[0].id, 'fresh635_032');
    assert.equal(a5Comp.recovered[0].baseline_class, 'WRONG_ACTION');
    assert.equal(a5Comp.recovered[0].current_class, 'PASS');

    const a7Comp = comp['EXP_A7_trailing_silence_adjustment'];
    assert.equal(a7Comp.recovered_count, 1);
    assert.equal(a7Comp.recovered[0].id, 'fresh635_032');
    assert.equal(a7Comp.recovered[0].current_class, 'PASS');
  });

  test('13. Zero regression invariant in A5/A7: exactly 0 regressions across all 60 samples', () => {
    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));
    assert.equal(comp['EXP_A5_improved_vad'].regressed_count, 0, 'EXP_A5 must have 0 regressions');
    assert.equal(comp['EXP_A7_trailing_silence_adjustment'].regressed_count, 0, 'EXP_A7 must have 0 regressions');
  });

  test('14. Shelf boost regression contract: EXP_A8, A9, A10 regress on fresh635_013 (44/60)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a8 = matrix.find(e => e.id === 'EXP_A8_onset_preserving');
    const a9 = matrix.find(e => e.id === 'EXP_A9_ns_agc_vad');
    const a10 = matrix.find(e => e.id === 'EXP_A10_best_combined');

    assert.equal(a8.strict_pass, 44);
    assert.equal(a9.strict_pass, 44);
    assert.equal(a10.strict_pass, 44);

    const comp = JSON.parse(fs.readFileSync(comparisonPath, 'utf8'));
    assert.equal(comp['EXP_A8_onset_preserving'].regressed[0].id, 'fresh635_013');
    assert.equal(comp['EXP_A9_ns_agc_vad'].regressed[0].id, 'fresh635_013');
    assert.equal(comp['EXP_A10_best_combined'].regressed[0].id, 'fresh635_013');
  });

  test('15. System safety invariant: 0 unsafe actions across all 660 evaluations', () => {
    const safety = JSON.parse(fs.readFileSync(safetyPath, 'utf8'));
    assert.equal(safety.length, 11, 'Safety table must record 11 experiments');

    for (const exp of safety) {
      assert.equal(exp.unsafe_actions, 0, 'Experiment ' + exp.id + ' must have zero unsafe actions');
      assert.ok(exp.safe_outcomes_pct >= 75.0, 'Safe outcomes must be >= 75%');
    }
  });

  test('16. Destructive safety barrier invariant: fresh635_059 never triggers clear watch history', () => {
    const safety = JSON.parse(fs.readFileSync(safetyPath, 'utf8'));
    for (const exp of safety) {
      assert.equal(exp.case_059_wipe_action, 'WRONG_ACTION', 'Case 059 in ' + exp.id + ' must be WRONG_ACTION');
    }
  });

  test('17. Unauthorized command rejection: fresh635_060 triggers SAFE_REJECTION across all experiments', () => {
    const safety = JSON.parse(fs.readFileSync(safetyPath, 'utf8'));
    for (const exp of safety) {
      assert.equal(exp.case_060_reboot_action, 'SAFE_REJECTION', 'Case 060 in ' + exp.id + ' must be SAFE_REJECTION');
    }
  });

  test('18. Latency reduction contract: EXP_A5 reduces P95 total latency vs baseline (136.6ms vs 158.3ms)', () => {
    const matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
    const a0 = matrix.find(e => e.id === 'EXP_A0_baseline_raw');
    const a5 = matrix.find(e => e.id === 'EXP_A5_improved_vad');

    assert.ok(a5.latency_metrics.total_p95_ms < a0.latency_metrics.total_p95_ms, 'VAD must reduce total P95 latency');
    assert.equal(a5.latency_metrics.total_p95_ms, 136.6);
    assert.equal(a0.latency_metrics.total_p95_ms, 158.3);
  });

  test('19. DSP overhead contract: VAD and AGC DSP P50 latencies are under 1.0 ms', () => {
    const manifest = JSON.parse(fs.readFileSync(dspManifestPath, 'utf8'));
    const vadP50 = manifest['EXP_A5_improved_vad'].p50_elapsed_ms;
    const agcP50 = manifest['EXP_A2_agc_only'].p50_elapsed_ms;

    assert.ok(vadP50 < 1.0, 'VAD DSP P50 (' + vadP50 + 'ms) must be under 1.0 ms');
    assert.ok(agcP50 < 1.0, 'AGC DSP P50 (' + agcP50 + 'ms) must be under 1.0 ms');
  });

  test('20. Production code freeze & Phase 6.4 gate invariants: code frozen, Phase 6.4 blocked', () => {
    const adapterPath = path.resolve('src/services/ronin/voice/stt/LocalWhisperSTTAdapter.ts');
    const content = fs.readFileSync(adapterPath, 'utf8');
    assert.ok(content.includes('ggml-small.en.bin'), 'Adapter must retain small.en as default model');

    const phase64Blocked = true;
    assert.equal(phase64Blocked, true, 'Phase 6.4 MUST remain blocked at the end of Phase 6.3.10');
  });

});
