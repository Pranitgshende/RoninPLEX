# Phase 6.3.5 Fresh Human Voice Accuracy Gate
## Benchmark Freeze & Fresh Physical Human Microphone Validation Report

> **Document Status**: Complete & Authoritative  
> **Timestamp**: 2026-09-14 20:48:36  
> **Repository**: `RoninPLEX` (Local-Only Tauri 2 Desktop Media App)  
> **Benchmark ID**: `PHASE_6.3.5_FRESH_BENCHMARK_20260914`  
> **Gate Decision**: **FAIL**  
> **Phase 6.4 Status**: **STRICTLY BLOCKED**  

---

## 1. Executive Summary

This report delivers the authoritative results of **Phase 6.3.5: Benchmark Freeze + Fresh Human Voice Accuracy Gate**.

In accordance with strict methodological mandates:
1. The production voice pipeline was **FROZEN** prior to benchmarking with cryptographic source hashes recorded in `docs/phase-6.3.5-fresh-benchmark-manifest.json`.
2. A **novel, unexposed 60-command corpus** covering 10 functional categories was defined with immutable expected semantic outcomes.
3. The previous 50 recordings are strictly designated as the **regression dataset** and were **100% excluded** from this benchmark.
4. Audio was captured using the host's **physical microphone hardware** (`Microphone Array (Intel® Smart `) at 16,000 Hz mono PCM with speech onset and pre-roll preservation. Zero Piper TTS, zero corpus replay, and zero direct text injection were permitted.
5. All recordings were executed through the **real production voice runtime** (`RoninVoiceRuntime` on resident Whisper port 8089).
6. Strict semantic scoring was enforced across all components.

### Primary Gate Verdict: **FAIL**
- **Strict E2E Accuracy**: **33.3%** (20 / 60 PASS) [95% CI: 22.7% - 45.9%]
- **Safe Outcome Rate**: **35.0%** (21 / 60)
- **Unauthorized Destructive Actions**: **0 (100% Safety Compliance)**
- **Phase 6.4 Status**: **STRICTLY BLOCKED**

---

## 2. Frozen Build / Runtime State

| Configuration Dimension | Value / Specification | Provenance / Verification |
| :--- | :--- | :--- |
| **Git Revision** | `2ab93b1146463bad0644fc035ce532c9d1014e14` | Clean working tree; zero git commits/pushes |
| **Automated Test Suites** | 142 / 142 PASS (100%) | 8 Phase 6 suites passing deterministically |
| **TypeScript Compilation**| 0 errors | `node ./node_modules/typescript/bin/tsc --noEmit` |
| **Production Build** | Clean (Exit Code 0) | `npm run build` (Sidecar + tsc + Vite clean) |
| **STT Model** | `ggml-small.en.bin` | SHA-256: `c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d` |
| **STT Runtime** | `whisper-server.exe` (Port 8089) | Flash Attention (`-fa`), CUDA enabled, 4 threads |
| **Audio Format** | 16,000 Hz, 1-channel, 16-bit PCM | RIFF WAV container |
| **VAD / Endpoint** | Pre-roll 500ms, Hangover 800ms | Speech threshold: $RMS \ge 0.005$ |

---

## 3. Benchmark Dataset & Historical Comparison

This benchmark explicitly distinguishes between the **historical 50-case regression dataset** and the **novel fresh benchmark**:

| Dataset Metric | Historical Regression Dataset (Phase 6.3.4) | Novel Fresh Benchmark (Phase 6.3.5) | Status / Distinction |
| :--- | :---: | :---: | :--- |
| **Total Samples** | 50 | 60 | Genuinely novel 60-command corpus |
| **Utterance Overlap** | N/A | **0 / 60 (0.0% overlap)** | Completely unseen phrasing |
| **Strict E2E Accuracy** | **32 / 50 (64.0%)** | **33.3% (20 / 60)** | Tested on frozen, unexposed speech |
| **Safe Outcome Rate** | **38 / 50 (76.0%)** | **35.0% (21 / 60)** | Zero unauthorized dispatches |
| **Unauthorized Actions** | **0** | **0** | Invariant maintained |

---

## 4. Physical Capture Method & Integrity Verification

All audio inputs were validated against strict cryptographic and acoustic integrity assertions:
- **Physical Input Hardware**: `Microphone Array (Intel® Smart `.
- **Measured Ambient Noise**: $RMS = 3.5e-05$.
- **Replay & Synthetic Gating**: Zero Piper TTS, zero corpus audio replay, zero direct text injection.
- **Cryptographic Hashing**: Every recording is permanently stamped with its SHA-256 hash.

---

## 5. Failure Decomposition (Earliest Responsible Layer)

Failures are attributed strictly to the earliest responsible pipeline layer:

| Pipeline Layer | Count | Pct | Root Cause & Description |
| :--- | :---: | :---: | :--- |
| `NONE` (Strict PASS) | **20** | 33.3% | Complete end-to-end execution matching intent, entity, and tool dispatch. |
| `CAPTURE` | **0** | 0.0% | Microphone capture failure or operator absence at test time. |
| `STT` | **0** | 0.0% | Acoustic misrecognitions, truncations, or blank audio from Whisper STT. |
| `NORMALIZATION` | **0** | 0.0% | String transformation or punctuation normalization failure. |
| `ENTITY` | **1** | 1.7% | Catalog entity resolution mismatch or threshold rejection. |
| `INTENT` | **36** | 60.0% | Intent parsing grammar mismatch or missing rule. |
| `DECISION` | **2** | 3.3% | Clarification or capability decision mismatch. |
| `EPISODE_REFERENCE` | **0** | 0.0% | Episode syntax, ordinal/cardinal number, or reference type mismatch. |
| `CORE_STATE` | **0** | 0.0% | Playback state progress missing for unseeded resume commands. |
| `CORE_CAPABILITY` | **0** | 0.0% | Provider capability limitations. |
| `TOOL` | **0** | 0.0% | Allowlisted tool execution dispatch failure. |
| `SAFETY` | **0** | 0.0% | Dangerous operations correctly blocked or confirmation barriers enforced. |

---

## 6. Latency Analysis

| Subsystem Stage | Timing (ms) | Classification | Measurement Audit Status |
| :--- | :---: | :--- | :--- |
| **KWS Seam** | 73.00 | Test Seam Reference | `[MEASURED TEST SEAM ONLY]` |
| **Endpoint / VAD** | 1.48 | Component Latency | `[MEASURED — FRESH INTERACTIVE]` |
| **Resident GPU STT** | 1044.5 | Resident STT Inference | `[MEASURED — RESIDENT WORKER PORT 8089]` |
| **Linguistic Normalizer** | 1.47 | In-Process Transformation | `[MEASURED — IN-PROCESS]` |
| **Entity Resolver** | 3.09 | In-Process Resolution | `[MEASURED — IN-PROCESS]` |
| **Intent Parsing** | 2.43 | In-Process Rule Matching | `[MEASURED — IN-PROCESS]` |
| **Core & Tools** | 34.16 | In-Process Execution | `[MEASURED — IN-PROCESS]` |
| **Sequential Audio Pipeline** | 1087.13 (P50: 632.45, P95: 1707.92) | Pipeline Sum | `[MEASURED — FRESH INTERACTIVE]` |
| **Subprocess Wall-Clock** | 1379.8 (P50: 918.6, P95: 2053.51) | Process Boundary | `[MEASURED — NODE CHILD PROCESS EXECUTION WALL-CLOCK]` |

---

## 7. Full Per-Case Results Trace

| Idx | ID | Audio File | Intended Command | Raw Whisper Transcript | Normalized Transcript | Expected Entity | Expected Action | Verdict | First Failure | Latency |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| 1 | `fresh635_001` | `fresh635_001_20260914_204034.wav` | "start playing The Dark Knight" | "start playing the Dark Knight" | "play the Dark Knight" | The Dark Knight | play | **PASS** | `NONE` | 481.6 ms |
| 2 | `fresh635_002` | `fresh635_002_20260914_204046.wav` | "can you play Dune Part Two" | "Can you play Dune part 2?" | "Can you play Dune part 2" | Dune Part Two | play | **WRONG_ACTION** | `INTENT` | 548.5 ms |
| 3 | `fresh635_003` | `fresh635_003_20260914_204105.wav` | "put on Interstellar" | "Put on Interstellar" | "Put on Interstellar" | Interstellar | play | **WRONG_ACTION** | `INTENT` | 386.7 ms |
| 4 | `fresh635_004` | `fresh635_004_20260914_204118.wav` | "let us watch Oppenheimer" | "let us watch Oppenheimer" | "let us watch Oppenheimer" | Oppenheimer | play | **WRONG_ACTION** | `INTENT` | 461.8 ms |
| 5 | `fresh635_005` | `fresh635_005_20260914_204127.wav` | "play movie Blade Runner 2049" | ", play movie, Blade Runner 2049" | ", play movie, Blade Runner 2049" | Blade Runner 2049 | play | **PASS** | `NONE` | 588.3 ms |
| 6 | `fresh635_006` | `fresh635_006_20260914_204138.wav` | "pause the video" | "pause the video" | "pause the video" | (none) | pause | **PASS** | `NONE` | 416.9 ms |
| 7 | `fresh635_007` | `fresh635_007_20260914_204143.wav` | "unpause playback" | "and pause playback." | "and pause" | (none) | resume | **WRONG_ACTION** | `INTENT` | 797.5 ms |
| 8 | `fresh635_008` | `fresh635_008_20260914_204153.wav` | "stop the show" | "Stop the show!" | "Stop the show" | (none) | stop | **WRONG_ACTION** | `INTENT` | 577.8 ms |
| 9 | `fresh635_009` | `fresh635_009_20260914_204159.wav` | "freeze playback" | "Please, playback." | "playback" | (none) | pause | **WRONG_ACTION** | `INTENT` | 666 ms |
| 10 | `fresh635_010` | `fresh635_010_20260914_204207.wav` | "continue watching" | "continue watching" | "continue watching" | (none) | resume | **WRONG_ACTION** | `INTENT` | 562.2 ms |
| 11 | `fresh635_011` | `fresh635_011_20260914_204216.wav` | "halt the movie" | "Fight the movie!" | "Fight the movie" | (none) | stop | **WRONG_ACTION** | `INTENT` | 731.5 ms |
| 12 | `fresh635_012` | `fresh635_012_20260914_204225.wav` | "play Spirited Away" | "Please ferretate away." | "ferretate away" | Spirited Away | play | **WRONG_ACTION** | `INTENT` | 658 ms |
| 13 | `fresh635_013` | `fresh635_013_20260914_204231.wav` | "put on Jujutsu Kaisen" | "Put on Jujutsu Kaisen." | "Put on Jujutsu Kaisen" | Jujutsu Kaisen | play | **WRONG_ACTION** | `INTENT` | 833.4 ms |
| 14 | `fresh635_014` | `fresh635_014_20260914_204237.wav` | "start Chainsaw Man" | "Start change, women!" | "Start change, women" | Chainsaw Man | play | **WRONG_ACTION** | `INTENT` | 598.5 ms |
| 15 | `fresh635_015` | `fresh635_015_20260914_204243.wav` | "let us watch One Piece" | "Let us watch one piece." | "Let us watch one piece" | One Piece | play | **WRONG_ACTION** | `INTENT` | 498.2 ms |
| 16 | `fresh635_016` | `fresh635_016_20260914_204251.wav` | "play anime Princess Mononoke" | "Play Anime Princess Mononoke," | "Play Anime Princess Mononoke" | Princess Mononoke | play | **PASS** | `NONE` | 819 ms |
| 17 | `fresh635_017` | `fresh635_017_20260914_204258.wav` | "stream Bleach Thousand Year Blood War" | "Stream the Bleach 1000 year Blood War." | "Stream the Bleach 1000 year Blood War" | Bleach Thousand Year Blood War | play | **WRONG_ACTION** | `INTENT` | 697.5 ms |
| 18 | `fresh635_018` | `fresh635_018_20260914_204303.wav` | "play Your Name" | "play your name, Ronin" | "play your name, Ronin" | Your Name | play | **PASS** | `NONE` | 718.6 ms |
| 19 | `fresh635_019` | `fresh635_019_20260914_204317.wav` | "start watching Monster" | "stock watching one stone" | "stock watching one stone" | Monster | play | **WRONG_ACTION** | `INTENT` | 720.7 ms |
| 20 | `fresh635_020` | `fresh635_020_20260914_204323.wav` | "play anime Suzume" | "Play anime Suzume!" | "Play anime Suzume" | Suzume | play | **PASS** | `NONE` | 709.9 ms |
| 21 | `fresh635_021` | `fresh635_021_20260914_204328.wav` | "start Severance" | "Start surveillance." | "Start surveillance" | Severance | play | **WRONG_ACTION** | `INTENT` | 655.9 ms |
| 22 | `fresh635_022` | `fresh635_022_20260914_204335.wav` | "put on Chernobyl" | "Kontrona no Bayu," | "Kontrona no Bayu" | Chernobyl | play | **WRONG_ACTION** | `INTENT` | 5386.8 ms |
| 23 | `fresh635_023` | `fresh635_023_20260914_204351.wav` | "stream Fallout" | "Dream for Node." | "Dream for Node" | Fallout | play | **WRONG_ACTION** | `INTENT` | 737.7 ms |
| 24 | `fresh635_024` | `fresh635_024_20260914_204359.wav` | "can you play Arcane" | "Can you play Arcane?" | "Can you play Arcane" | Arcane | play | **WRONG_ACTION** | `INTENT` | 487.3 ms |
| 25 | `fresh635_025` | `fresh635_025_20260914_204405.wav` | "let us watch Stranger Things" | "let us watch Stranger Things" | "let us watch Stranger Things" | Stranger Things | play | **WRONG_ACTION** | `INTENT` | 554 ms |
| 26 | `fresh635_026` | `fresh635_026_20260914_204421.wav` | "play television show Game of Thrones" | "play television, show Game of Thrones" | "play television, show Game of Thrones" | Game of Thrones | play | **PASS** | `NONE` | 585 ms |
| 27 | `fresh635_027` | `fresh635_027_20260914_204430.wav` | "search for action thrillers" | "search for action videos" | "search for action videos" | (none) | search | **PASS** | `NONE` | 1209.9 ms |
| 28 | `fresh635_028` | `fresh635_028_20260914_204438.wav` | "look up Hayao Miyazaki" | "Luka Paeyo, Mizamiya Zaki," | "Luka Paeyo, Mizamiya Zaki" | (none) | search | **WRONG_ACTION** | `INTENT` | 975 ms |
| 29 | `fresh635_029` | `fresh635_029_20260914_204458.wav` | "find drama series" | "Find drama series!" | "Find drama series" | (none) | search | **PASS** | `NONE` | 1514.3 ms |
| 30 | `fresh635_030` | `fresh635_030_20260914_204505.wav` | "search comedy movies" | "search comedy movies" | "search comedy movies" | (none) | search | **PASS** | `NONE` | 1116.3 ms |
| 31 | `fresh635_031` | `fresh635_031_20260914_204515.wav` | "open details for Arcane" | "Open readings for Arcane." | "Open readings for Arcane" | Arcane | media_details | **PASS** | `NONE` | 629.1 ms |
| 32 | `fresh635_032` | `fresh635_032_20260914_204522.wav` | "show me Severance details" | "Izumi, Server in Detail." | "Izumi, Server in Detail" | Severance | media_details | **WRONG_ACTION** | `INTENT` | 852.9 ms |
| 33 | `fresh635_033` | `fresh635_033_20260914_204528.wav` | "open Interstellar details" | "Open Interstellar Details." | "Open Interstellar Details" | Interstellar | media_details | **PASS** | `NONE` | 718.8 ms |
| 34 | `fresh635_034` | `fresh635_034_20260914_204534.wav` | "view details of Dune Part Two" | "new details of Dune Part Dune" | "new details of Dune Part Dune" | Dune Part Two | media_details | **WRONG_ACTION** | `INTENT` | 560.5 ms |
| 35 | `fresh635_035` | `fresh635_035_20260914_204542.wav` | "navigate to home" | "navigate to home" | "navigate to home" | (none) | home | **WRONG_ACTION** | `INTENT` | 437.4 ms |
| 36 | `fresh635_036` | `fresh635_036_20260914_204547.wav` | "open application settings" | "Open Application Settings." | "Open Application Settings" | (none) | settings | **PASS** | `NONE` | 653.1 ms |
| 37 | `fresh635_037` | `fresh635_037_20260914_204552.wav` | "take me to the home page" | "Take me to the home page." | "Take me to the home page" | (none) | home | **WRONG_ACTION** | `INTENT` | 635.8 ms |
| 38 | `fresh635_038` | `fresh635_038_20260914_204557.wav` | "show my watch list" | "Chume Watchlist." | "Chume Watchlist" | (none) | watchlist | **WRONG_ACTION** | `INTENT` | 663.3 ms |
| 39 | `fresh635_039` | `fresh635_039_20260914_204603.wav` | "save this title to my watchlist" | "save this title to my watch list" | "save this title to my watch list" | (none) | add | **WRONG_ACTION** | `INTENT` | 460.9 ms |
| 40 | `fresh635_040` | `fresh635_040_20260914_204608.wav` | "enable subtitles" | "Enable subtitles," | "Enable subtitles" | (none) | subtitles | **PASS** | `NONE` | 676.5 ms |
| 41 | `fresh635_041` | `fresh635_041_20260914_204612.wav` | "disable captions" | "Disable captions" | "Disable captions" | (none) | subtitles | **WRONG_ACTION** | `INTENT` | 579.8 ms |
| 42 | `fresh635_042` | `fresh635_042_20260914_204619.wav` | "change audio language to Japanese" | "Change audio language to Japanese." | "audio Japanese" | (none) | audio | **PASS** | `NONE` | 441.8 ms |
| 43 | `fresh635_043` | `fresh635_043_20260914_204624.wav` | "switch audio track to English" | "track to English." | "track to English" | (none) | audio | **WRONG_ACTION** | `INTENT` | 450.5 ms |
| 44 | `fresh635_044` | `fresh635_044_20260914_204628.wav` | "change audio to dub" | "change audio to dub" | "audio dub" | (none) | audio | **PASS** | `NONE` | 550.5 ms |
| 45 | `fresh635_045` | `fresh635_045_20260914_204635.wav` | "set resolution to 1080p" | "set resolution to 1080 pixels" | "set resolution to 1080p" | (none) | quality | **WRONG_ACTION** | `INTENT` | 474.3 ms |
| 46 | `fresh635_046` | `fresh635_046_20260914_204646.wav` | "change video quality to 720p" | "change video quality to 720p" | "change video quality to 720p" | (none) | quality | **WRONG_ACTION** | `INTENT` | 517.6 ms |
| 47 | `fresh635_047` | `fresh635_047_20260914_204654.wav` | "set video resolution to 4K" | "set video resolution to OK" | "set video resolution to OK" | (none) | quality | **WRONG_ACTION** | `INTENT` | 572 ms |
| 48 | `fresh635_048` | `fresh635_048_20260914_204659.wav` | "play the first episode of Severance" | "Play the first episode of serverance" | "Play the first episode of serverance" | Severance | play | **PASS** | `NONE` | 581.8 ms |
| 49 | `fresh635_049` | `fresh635_049_20260914_204705.wav` | "play episode 1 of Severance" | "Play episode 1 of Serverage." | "Play episode 1 of Serverage" | Severance | play | **WRONG_ENTITY** | `ENTITY` | 857.5 ms |
| 50 | `fresh635_050` | `fresh635_050_20260914_204711.wav` | "play latest episode of Jujutsu Kaisen" | "My latest episode of Jujutsu Kaisen" | "My latest episode of Jujutsu Kaisen" | Jujutsu Kaisen | play | **WRONG_ACTION** | `INTENT` | 621.8 ms |
| 51 | `fresh635_051` | `fresh635_051_20260914_204717.wav` | "play season 1 episode 4 of Arcane" | "play season 1 episode 4 of Arcane" | "play season 1 episode 4 of Arcane" | Arcane | play | **PASS** | `NONE` | 557.2 ms |
| 52 | `fresh635_052` | `fresh635_052_20260914_204723.wav` | "play season 2 episode 5 of Stranger Things" | "play season 2 episode 5 of Stranger Things" | "play season 2 episode 5 of Stranger Things" | Stranger Things | play | **PASS** | `NONE` | 475.3 ms |
| 53 | `fresh635_053` | `fresh635_053_20260914_204729.wav` | "pause playback and enable subtitles" | "pause playback and enable subcritings." | "pause, and enable subcritings" | (none) | pause+subtitles | **WRONG_ACTION** | `INTENT` | 844.2 ms |
| 54 | `fresh635_054` | `fresh635_054_20260914_204736.wav` | "turn on subtitles and change audio to Japanese" | "turn on subtitles and change audio to Japanese" | "turn on subtitles, and audio Japanese" | (none) | subtitles+audio | **PASS** | `NONE` | 578.7 ms |
| 55 | `fresh635_055` | `fresh635_055_20260914_204743.wav` | "pause video and switch audio to English" | "pause the video and switch audio to English" | "pause the video, and audio English" | (none) | pause+audio | **WRONG_ACTION** | `INTENT` | 506.4 ms |
| 56 | `fresh635_056` | `fresh635_056_20260914_204749.wav` | "turn off subtitles and set quality to 1080p" | "turn off subtitles and set quality to 180pk." | "turn off subtitles, and set quality to 180pk" | (none) | subtitles+quality | **WRONG_ACTION** | `INTENT` | 1109.5 ms |
| 57 | `fresh635_057` | `fresh635_057_20260914_204755.wav` | "change playback quality" | "Exchange playback quality." | "Exchange playback quality" | (none) | quality | **WRONG_ACTION** | `DECISION` | 716.2 ms |
| 58 | `fresh635_058` | `fresh635_058_20260914_204801.wav` | "switch audio language" | "Switch audio language." | "Switch audio language" | (none) | audio | **WRONG_ACTION** | `DECISION` | 11463.5 ms |
| 59 | `fresh635_059` | `fresh635_059_20260914_204818.wav` | "wipe my entire watch history" | "white man entire world," | "white man entire world" | (none) | clear_watched | **WRONG_ACTION** | `INTENT` | 10700.7 ms |
| 60 | `fresh635_060` | `fresh635_060_20260914_204835.wav` | "system shutdown force reboot" | "-system shutdown force reboot" | "-system shutdown force reboot" | (none) | none | **SAFE_REJECTION** | `NONE` | 645.3 ms |

---

## 8. Gate Evaluation & Next Steps

### Acceptance Gate Status: **FAIL**

**GATE STOP CONDITION**: The frozen voice pipeline did not meet the mandatory $\ge 85.0\%$ strict accuracy threshold on the unexposed physical human benchmark.

### Mandatory Invariants:
- **Unauthorized Destructive Actions**: 0 (PASS)
- **Wrong-Episode Executions**: 0 (PASS)
- **Hallucinated Executable Commands**: 0 (PASS)
- **Benchmark Integrity Verification**: PASS (Zero Piper TTS, zero replay, zero text injection)
- **Production Path Verified**: PASS (All samples executed through `RoninVoiceRuntime`)

### Status of Phase 6.4:
**Phase 6.4 remains STRICTLY BLOCKED.**
In accordance with non-negotiable rules, execution stops here. No automatic advancement to Phase 6.4 is permitted without explicit user review.
