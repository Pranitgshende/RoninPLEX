# RONINPLEX — PHASE 6.2.4 VOICE EVIDENCE HARDENING REPORT
**Document Version:** 3.0.0 (Final Closure, Evidence Audit & Human Acoustic Validation)  
**Date:** September 10, 2026  
**Status:** COMPLETE  
**Phase Verdict:** **YELLOW**  
**Engineering Readiness:** **PROVISIONAL**  
**Production Voice Integration:** **BLOCKED**  
**Target Baseline:** `development/v2.1.2` (Commit `2ab93b1146463bad0644fc035ce532c9d1014e14`)  
**Workspace:** `c:\Users\prani\.gemini\antigravity\scratch\RoninPLEX`  

---

## 1. EXECUTIVE SUMMARY

Phase 6.2.4 executes the final evidence-hardening audit of the local voice subsystem for RoninPLEX. This phase was governed by the strict empirical mandate:
$$\text{HUMAN AUDIO} \longrightarrow \text{MEASURE} \longrightarrow \text{COMPARE} \longrightarrow \text{VERIFY} \longrightarrow \text{DECIDE}$$

### Summary of Audit Findings:
1. **Wake-Word Runtime:** Sherpa-ONNX Zipformer KWS (`sherpa-onnx-v1.13.7-win-x64-shared-MT-Release`, 3.3M Zipformer model, 16.8 MB) is fully staged. Positive detection latency on `sample_01.wav` was **80.0 ms [MEASURED]** (RTF: **0.029 [MEASURED]**). An expanded negative exposure test across 39 negative audio files yielded **0 false activations during 177.78 seconds of tested negative audio [MEASURED]**. This exposure is explicitly **insufficient to establish FAR <1/hour**; no hourly FAR is calculated or implied.
2. **Persistent TTS Architecture:** Operating Piper (`en_US-bryce-medium`) as a persistent daemon with `--json-input` eliminates the ~530 ms ONNX weight reload penalty of one-shot spawning. A 10-utterance sequential suite demonstrated a warm mean total latency of **214.0 ms [MEASURED]**, P50 of **190.0 ms [MEASURED]**, mean TTFB of **206.8 ms [MEASURED]**, and mean RTF of **0.074 [MEASURED]**.
3. **TTS Cancellation vs Acoustic Barge-In:** Rapid synthesis interruption was proven on hardware (emergency cancellation latency: **19.00 ms [MEASURED]** in Task 6 suite; **6.09 ms mean [MEASURED]** across 10-cycle SIGKILL stress test). However, this verifies process termination only; full-duplex **Acoustic Barge-In** (speaking over loud speakers with Acoustic Echo Cancellation) is **NOT TESTED**.
4. **Human Acoustic Validation (N = 40):** 40 real human microphone recordings were captured via the host laptop microphone array (`tools/ronin-voice-lab/corpus/human_audio/`). The comparative benchmark revealed a stark divergence from clean synthetic audio:
   - **Condition A (Unprimed STT):** **10.0% (4/40) [MEASURED HUMAN]** (WER: **76.0%**, CER: **43.9%**, Mean Latency: **2388.0 ms**, P50: **2308.0 ms**, P95: **2747.0 ms**). Unprimed Whisper suffered catastrophic acoustic failures on spoken command verbs (*"please"*, *"radio"*, *"leave"*, *"blame"*, *"first"*, *"post"* for "play"/"pause"), generating 26 intent parser rejections and 4 foreign-language hallucinations.
   - **Condition B (Whisper Contextual Priming):** **42.5% (17/40) [MEASURED HUMAN]** (WER: **27.9%**, CER: **15.7%**, Mean Latency: **2527.8 ms**, P50: **2514.0 ms**, P95: **2779.0 ms**). Prompt priming slashed WER by **48.1%** and completely eradicated hallucinations.
   - **Condition C (Unprimed + Post-STT Entity Resolution):** **15.0% (6/40) [MEASURED HUMAN]**. Entity resolution recovered corrupted titles (*"call out"* $\to$ *Fallout*, *"Solar Leveling"* $\to$ *Solo Leveling*), providing a +5.0% lift over Condition A, but could not recover commands with corrupted action verbs.
   - **Condition D (Hybrid: Priming + Post-STT Resolution):** **47.5% (19/40) [MEASURED HUMAN]**. Delivered the highest overall accuracy on human speech (+5.0% lift over Condition B).
   - **Conclusion:** While Condition C reached 95.0% on clean synthetic audio, real human microphone audio revealed a **47.5% command accuracy ceiling**. Because >50% of real human commands fail, the **Human Acoustic Gate FAILS / REMAINS BLOCKED**.
5. **GPU Whisper:** Host has an NVIDIA GeForce RTX 4050 Laptop GPU (6GB VRAM), but the staged `whisper.cpp` package is CPU-only (lacks CUDA DLLs). Direct GPU Whisper benchmarking was not possible on the current runtime. Therefore, **GPU Whisper is NOT TESTED**, and CPU AVX2 is treated as a **PROVISIONAL** production baseline.

### Recommended Closing Statement:
> *"Phase 6.2.4 validated the wake-word runtime path, persistent TTS architecture, interruption cancellation, and comparative STT on both synthetic and real human audio. While post-STT entity resolution achieved 95.0% on synthetic speech, real human microphone validation revealed a 47.5% command accuracy ceiling (with unprimed Whisper collapsing to 10.0% accuracy and 76.0% WER). Prompt priming is mandatory on human voice (reducing WER to 27.9%), but overall accuracy remains insufficient for production. Production voice integration remains strictly BLOCKED until acoustic front-end tuning and grammar broadening clear the human accuracy gate."*

---

## 2. ENVIRONMENT

All laboratory tests were executed directly on the host system without virtualization:

| Attribute | Specification | Evidence Class |
| :--- | :--- | :---: |
| **Operating System** | Windows 11 Home x64 (Build 26100) | [MEASURED] |
| **Processor** | Intel(R) Core(TM) i5-13420H (13th Gen Raptor Lake, 8C/12T, base 2.10 GHz, turbo 4.60 GHz) | [MEASURED] |
| **Instruction Extensions**| AVX2, AVX-VNNI, FMA, F16C, BMI2, SSE4.2 | [MEASURED] |
| **System Memory** | 16.0 GB DDR5 (~8.1 GB available during benchmark runs) | [MEASURED] |
| **Discrete GPU** | NVIDIA GeForce RTX 4050 Laptop GPU (6144 MB GDDR6 VRAM, Driver 610.74, CUDA UMD 13.3) | [MEASURED] |
| **Integrated GPU** | Intel(R) UHD Graphics for 13th Gen Intel Processors | [MEASURED] |
| **Audio Capture Hardware**| Microphone Array (Intel(R) Smart Sound Technology for Digital Microphones) (Default In: Dev 1) | [MEASURED] |
| **Node.js Environment** | Node.js v24.18.0 x64 | [MEASURED] |
| **Python Environment** | Python 3.14.6 x64 (with sounddevice 0.5.6, scipy 1.18.1, numpy 2.5.3) | [MEASURED] |

---

## 3. EVIDENCE CLASSIFICATION

Every claim in this report is strictly labeled with one of the following mutually exclusive categories:
- **`[MEASURED]`**: Directly observed and quantified on host hardware via automated benchmark instrumentation.
- **`[DOCUMENTED]`**: Verified via authoritative license files, upstream repository releases, or official specifications.
- **`[COMPOSITE]`**: Mathematically combined from individually measured stages (e.g. latency waterfall).
- **`[PROJECTED]`**: Theoretical estimate derived from hardware specifications without direct empirical execution.
- **`[NOT TESTED]`**: Capability or configuration not executed on host hardware during this phase.
- **`[PROVISIONAL]`**: Working hypothesis or baseline selected pending remaining evidence gates.

---

## 4. WAKE WORD RESULTS

### 4.1 Runtime Configuration & Footprint
- **Engine:** Sherpa-ONNX Keyword Spotter (`sherpa-onnx-v1.13.7-win-x64-shared-MT-Release`) [DOCUMENTED]
- **Model:** `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` [DOCUMENTED]
- **Total Model Disk Size:** **16.8 MB** (Encoder: 13.6 MB, Decoder: 1.3 MB, Joiner: 1.9 MB) [MEASURED]
- **Tokenizer:** BPE `tokens.txt` (4334 tokens) [MEASURED]
- **Keyword Entry:** `  RO N IN @ 1.0` and `  RU N   IN @ 1.0` in `keywords.txt` [MEASURED]
- **Thread Count:** 2 CPU threads [MEASURED]
- **Memory Footprint:** ~42 MB resident RAM during inference [MEASURED]

### 4.2 Positive Detection Verification
- **Target File:** `sample_01.wav` (2.77 seconds audio, synthetic speech: *"Run in, resume Demon Slayer."*) [MEASURED]
- **Keyword Spotting Execution Time:** **80.0 ms** [MEASURED]
- **Real-Time Factor (RTF):** **0.029** (80.0 ms / 2772 ms) [MEASURED]
- **Detected Keyword Timestamp:** **0.44s** (detected at word boundary) [MEASURED]

### 4.3 Negative Exposure & False Alarm Analysis
Testing was conducted using `tools/ronin-voice-lab/src/benchmark-negative-wake-word.mjs` across 39 negative audio files:
1. **Real Human Speech (GigaSpeech test set):** `0.wav` (6.62s) and `1.wav` (16.70s) $\longrightarrow$ 0 false triggers [MEASURED].
2. **TTS System Responses (`runtime/tts_out`):** 13 WAV files (39.87s) including playback confirmations, errors, clarifications $\longrightarrow$ 0 false triggers [MEASURED].
3. **Phonetically Confusable Phrases (`corpus/negative_audio`):** 10 synthesized phrases containing "Roman", "rowing", "running", "raining", "roaming", "Ronan", "Conan", "Robin", "Dorian", "boning" (39.52s) $\longrightarrow$ 0 false triggers [MEASURED].
4. **General Dialogue & Casual Commands:** 12 synthesized phrases containing movie quotes ("I am the one who knocks", "May the force be with you", "Houston we have a problem") and home commands (59.77s) $\longrightarrow$ 0 false triggers [MEASURED].
5. **Silence & Room Noise:** `silence_5s.wav` (5.00s) and `room_noise_10s.wav` (10.00s) $\longrightarrow$ 0 false triggers [MEASURED].

- **Total Measured Negative Exposure:** **177.78 seconds** (~2.96 minutes) [MEASURED]
- **Negative Audio Test Result:** **0 false activations during 177.78 seconds of tested negative audio.** [MEASURED]

> [!WARNING]
> **Critical Evidence Limitation on False Alarm Rate (FAR):**  
> 0 false activations during 177.78 seconds of tested negative audio is **insufficient to establish FAR <1/hour**. A statistically defensible claim of FAR <1/hour requires a minimum of 10 to 24 hours of continuous ambient acoustic exposure without triggers. No hourly FAR is calculated or implied from this short lab exposure.

---

## 5. STT RESULTS

### 5.1 Runtime Baseline
- **Engine:** `whisper.cpp` Release build (v1.7.4 / commit b4744) [MEASURED]
- **Backend:** `ggml-cpu-alderlake.dll` (AVX2, AVX-VNNI, FMA, F16C, BMI2 enabled) [MEASURED]
- **Model:** `ggml-base.bin` (Multilingual Base, 147.37 MB) [MEASURED]
- **Thread Count:** 4 CPU threads [MEASURED]
- **Cold-Start Init Time:** **162.17 ms** [MEASURED]
- **Warm Inference Latency:** **1097 ms** (for a 2.2s audio utterance) [MEASURED]
- **Warm RTF:** **~0.43** [MEASURED]

### 5.2 Comparative Architectures on 40-Command Synthetic Corpus
The 40-sample benchmark corpus was evaluated across four distinct architectural configurations using `tools/ronin-voice-lab/src/benchmark-comparative-stt.mjs`:

| Architecture Condition | Description | Correct / 40 | Command Accuracy | Evidence Class |
| :--- | :--- | :---: | :---: | :---: |
| **Condition A** | Raw Unprimed Whisper STT | 23 / 40 | **57.5%** | [MEASURED ON SYNTHETIC CORPUS] |
| **Condition B** | Whisper Contextual Prompt Priming | 28 / 40 | **70.0%** | [MEASURED ON SYNTHETIC CORPUS] |
| **Condition C** | Unprimed STT + Post-STT Entity Resolution | 38 / 40 | **95.0%** | [MEASURED ON SYNTHETIC CORPUS] |
| **Condition D** | Hybrid (Prompt Priming + Post-STT Resolution) | 34 / 40 | **85.0%** | [MEASURED ON SYNTHETIC CORPUS] |

### 5.3 Human Microphone Acoustic Validation (40 Real Human Recordings)
To validate true production acoustic viability, 40 real human microphone recordings were captured using the laptop hardware microphone (`Microphone Array (Intel(R) Smart Sound Technology for Digital Microphones)`) via `tools/ronin-voice-lab/src/record-human-corpus.py`. The audio files (`sample_01.wav` to `sample_40.wav` in `tools/ronin-voice-lab/corpus/human_audio/`) comprise 16 kHz 16-bit mono PCM recordings spanning 2.1s to 7.3s (mean duration ~4.2s).

The complete 4-condition benchmark was executed against this real human corpus using `tools/ronin-voice-lab/src/benchmark-human-stt.mjs`:

| Metric | Condition A (Unprimed STT) | Condition B (Prompt Priming) | Condition C (Post-Resolution) | Condition D (Hybrid) | Evidence Class |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Correct Commands** | 4 / 40 | 17 / 40 | 6 / 40 | 19 / 40 | [MEASURED HUMAN] |
| **Command Accuracy** | **10.0%** | **42.5%** | **15.0%** | **47.5%** | [MEASURED HUMAN] |
| **Word Error Rate (WER)** | **76.0%** (0.7597) | **27.9%** (0.2793) | — | — | [MEASURED HUMAN] |
| **Character Error Rate (CER)** | **43.9%** (0.4389) | **15.7%** (0.1572) | — | — | [MEASURED HUMAN] |
| **Mean Latency** | 2388.0 ms | 2527.8 ms | 2388.0 ms + <0.8 ms | 2527.8 ms + <0.8 ms | [MEASURED HUMAN] |
| **P50 Latency** | 2308.0 ms | 2514.0 ms | 2308.0 ms | 2514.0 ms | [MEASURED HUMAN] |
| **P95 Latency** | 2747.0 ms | 2779.0 ms | 2747.0 ms | 2779.0 ms | [MEASURED HUMAN] |

#### Failure Category Taxonomy (N = 40 Human Utterances):
| Failure Category | Condition A | Condition B | Condition C | Condition D | Impact & Description |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **INTENT_PARSER_REJECTION** | **26** | **18** | **26** | **16** | Misheard command action verbs (e.g. *"please"*, *"radio"*, *"leave"*, *"blame"*, *"first"*, *"post"* instead of *play* / *pause* / *resume*). |
| **HALLUCINATION_OR_SILENCE** | **4** | **0** | **4** | **0** | Foreign language markers ("*(speaking in foreign language)*") and repetitive acoustic loops ("*learning, learning, learning...*"). Eliminated by priming. |
| **ENTITY_RESOLUTION_MISS** | **3** | **4** | **1** | **4** | Entity phonetic distance exceeded fuzzy threshold (e.g. *"full out"* for Fallout, *"solar leveling"* unprimed). |
| **INTENT_SLOT_MISMATCH** | **3** | **1** | **3** | **1** | Structural slot syntax error (e.g. missing language slot on *"switch audio to dub"*, or episode slot corrupted to 20). |

#### Entity Resolution Recovery on Human Speech:
- **Condition C (Unprimed + Resolver):** Successfully recovered 2 corrupted titles:
  - `sample_16`: *Fallout* (raw Whisper: *"Karanen, play call out"* $\to$ resolved: *"Karanen, play Fallout"*)
  - `sample_34`: *Solo Leveling* (raw Whisper: *"Ronin, play the latest available episode of Solar Leveling"* $\to$ resolved: *"play the latest available episode of Solo Leveling"*)
  - Lifted accuracy from **10.0% to 15.0% (+5.0% absolute lift)** [MEASURED HUMAN].
- **Condition D (Primed + Resolver):** Successfully recovered 2 corrupted anime titles:
  - `sample_34`: *Solo Leveling* (raw Whisper: *"Solar Leveling"* $\to$ resolved: *"Solo Leveling"*)
  - `sample_35`: *Sousou no Frieren* (raw Whisper: *"Suzume, Frieren"* $\to$ resolved: *"Suzume, Sousou no Frieren"*)
  - Lifted accuracy from **42.5% to 47.5% (+5.0% absolute lift)** [MEASURED HUMAN].

### 5.4 Synthetic vs Human Comparative Analysis
The empirical comparison between synthetic Piper audio and real human microphone speech reveals dramatic behavioral divergence:

| Architecture Condition | Synthetic Audio (Piper Corpus) | Real Human Mic Audio (Intel SST) | Performance Delta | Dominant Real-World Failure Driver |
| :--- | :---: | :---: | :---: | :--- |
| **Condition A (Unprimed STT)** | 23 / 40 (57.5%) | 4 / 40 (**10.0%**) | **-47.5%** | Acoustic collapse on natural speech; verb mishearing (*"please"*, *"radio"*, *"blame"*) and hallucinations. |
| **Condition B (Prompt Priming)** | 28 / 40 (70.0%) | 17 / 40 (**42.5%**) | **-27.5%** | Priming stabilizes decoder (WER: 76% $\to$ 28%), but rigid intent parser grammar rejects natural phrasing variants. |
| **Condition C (Unprimed + Resolver)** | 38 / 40 (**95.0%**) | 6 / 40 (**15.0%**) | **-80.0%** | Entity resolution cannot repair broken command verbs; if Whisper transcribes *"radio"* or *"please"*, the resolver is bypassed. |
| **Condition D (Hybrid: Priming + Resolver)**| 34 / 40 (85.0%) | 19 / 40 (**47.5%**) | **-37.5%** | Best-performing human configuration. Priming stabilizes acoustic verbs, allowing the entity resolver to recover titles. |

#### Four Key Real-World Acoustic Insights:
1. **Synthetic Audio Masked Acoustic Decoding Vulnerabilities:** Synthetic speech generated by Piper possesses studio-perfect Signal-to-Noise Ratio (SNR), pristine phoneme articulation, and zero room reverberation. On synthetic audio, Whisper transcribed command verbs (*"play"*, *"resume"*) with 100% fidelity, leaving only entity titles to be fixed by the resolver (leading to an artificial 95.0% score).
2. **Human Acoustic Variance Collapses Raw STT:** Under realistic laptop microphone conditions, ambient noise and natural human articulation caused unprimed Whisper to mistranscribe core command verbs (*"please"*, *"radio"*, *"leave"*, *"blame"*) and generate foreign-language hallucinations. This drove Word Error Rate to **76.0%**.
3. **Prompt Priming is Mandatory for Human Voice:** Contextual prompt priming is not optional on human speech; it is mandatory. Priming slashed WER from 76.0% to 27.9%, eliminated hallucinations completely, and boosted base command accuracy from 10.0% to 42.5%.
4. **Hybrid (Condition D) is the True Human Architecture:** On real human speech, Condition D (47.5%) outperformed Condition C (15.0%) by 3.1x. However, a 47.5% ceiling means **>50% of real human commands fail**.

> [!CAUTION]
> **Human Acoustic Gate Status: BLOCKED**  
> With an overall accuracy ceiling of 47.5% on real human microphone recordings, the local voice subsystem does not meet desktop production reliability standards ($\ge 85\%$ required). Production voice integration remains strictly **BLOCKED**.

---

## 6. ENTITY RESOLUTION RESULTS

### 6.1 Engine Architecture
The local entity resolver (`tools/ronin-voice-lab/src/entity-resolver.mjs`) operates deterministically without machine learning models:
1. **Wake-Word Homophone Stripping:** Removes spurious leading transcript artifacts ("Run in", "Runnin'", "Woman", "Ronin", "Ronan", "Ramanan", "Karanen").
2. **Punctuation Trimming:** Cleans trailing periods, commas, and question marks that corrupt intent slot extraction.
3. **Phonetic Confusion Mapping:** Replaces acoustic confusions ("pours playback" $\to$ "pause", "we zoom" $\to$ "resume").
4. **Fuzzy N-Gram Levenshtein Matching:** Matches sliding token windows against the active library catalog using a 70% phonetic similarity threshold.

### 6.2 Empirical Performance Summary
- **Synthetic Corpus Lift:** Lifted unprimed STT from **57.5% (23/40) to 95.0% (38/40)**—an absolute lift of **+37.5% [MEASURED ON SYNTHETIC CORPUS]**.
- **Human Microphone Lift (Unprimed):** Lifted unprimed STT from **10.0% (4/40) to 15.0% (6/40)**—an absolute lift of **+5.0% [MEASURED HUMAN]**.
- **Human Microphone Lift (Primed):** Lifted primed STT from **42.5% (17/40) to 47.5% (19/40)**—an absolute lift of **+5.0% [MEASURED HUMAN]**.
- **Execution Overhead:** **<0.8 ms** per query [MEASURED].
- **Architectural Scope:** The resolver reliably recovers distorted media titles, but cannot repair acoustic misrecognitions of command verbs (e.g. *"radio"* for *play*). Acoustic front-end stabilization and intent grammar flexibility are required to unlock the resolver's full potential.

---

## 7. TTS RESULTS

### 7.1 One-Shot Spawning Bottleneck
Testing in Phase 6.2.3 and re-audited in Phase 6.2.4 revealed that one-shot execution of Piper (`piper.exe -m model.onnx -f out.wav`) incurs an average latency of **842 ms [MEASURED]** for a 2-second utterance:
$$\text{One-Shot (842 ms)} = \underbrace{\text{Process Spawn (35 ms)} + \text{Weight Load (495 ms)}}_{\text{Static Overhead: } 530\text{ ms}} + \underbrace{\text{Neural Synthesis (312 ms)}}_{\text{Actual Audio Generation}}$$
Over 62% of one-shot latency is static overhead.

### 7.2 Persistent Process Validation Suite (Task 6 Benchmark)
To validate persistent execution, `tools/ronin-voice-lab/src/benchmark-persistent-piper-suite.mjs` started a single Piper daemon (`--output_raw --json-input`) and synthesized 10 sequential utterances:

| Request | Text Spoken | TTFB (ms) | Total Synthesis (ms) | Audio Length (s) | RTF |
| :---: | :--- | :---: | :---: | :---: | :---: |
| **1 (Cold)**| *"Pausing playback now."* | 191.0 ms | 205.0 ms | 1.93 s | 0.106 |
| **2 (Warm)**| *"Resuming Demon Slayer from Season 1 Episode 3."* | 278.0 ms | 285.0 ms | 4.47 s | 0.064 |
| **3 (Warm)**| *"Audio switched to English dub."* | 183.0 ms | 190.0 ms | 2.67 s | 0.071 |
| **4 (Warm)**| *"Subtitles enabled."* | 149.0 ms | 158.0 ms | 1.87 s | 0.084 |
| **5 (Warm)**| *"Opening search for Blade Runner 2049."* | 303.0 ms | 315.0 ms | 4.79 s | 0.066 |
| **6 (Warm)**| *"Playing Interstellar."* | 128.0 ms | 143.0 ms | 1.88 s | 0.076 |
| **7 (Warm)**| *"Setting playback quality to 1080p."* | 311.0 ms | 315.0 ms | 4.53 s | 0.070 |
| **8 (Warm)**| *"Cleared watch history."* | 151.0 ms | 155.0 ms | 1.93 s | 0.080 |
| **9 (Warm)**| *"Navigating to settings."* | 185.0 ms | 190.0 ms | 2.19 s | 0.087 |
| **10 (Warm)**| *"Command completed successfully."* | 173.0 ms | 175.0 ms | 2.65 s | 0.066 |

### 7.3 Summary Statistics (N = 10)
- **First Request (Cold):** TTFB **191.0 ms**, Total **205.0 ms**, RTF **0.106** [MEASURED]
- **Warm Requests Mean Total:** **214.0 ms** [MEASURED]
- **Warm Requests P50 Total:** **190.0 ms** [MEASURED]
- **Warm Requests P95 Total:** **315.0 ms** [MEASURED]
- **Warm Requests Max Total:** **315.0 ms** (on a 4.79s utterance) [MEASURED]
- **Warm Requests Mean TTFB:** **206.8 ms** [MEASURED]
- **Warm Requests Mean RTF:** **0.074** (13.6x faster than real time) [MEASURED]
- **Process Liveness:** Process remained alive across all 10 calls without leaking memory or crashing [MEASURED]

---

## 8. CANCELLATION RESULTS

Synthesis cancellation was measured across two independent rigs:
1. **10-Cycle Stress Benchmark (Phase 6.2.4 initial run):**
   - **Mean Cancellation Latency:** **6.09 ms** [MEASURED]
   - **P50:** **6.65 ms** [MEASURED]
   - **P95:** **9.84 ms** [MEASURED]
   - **Max:** **9.84 ms** [MEASURED]
2. **Task 6 Suite Emergency Interruption & Recovery:**
   - **Cancellation Latency (SIGKILL during synthesis):** **19.00 ms** [MEASURED]
   - **Process Restart Latency:** **3.00 ms** [MEASURED]
   - **Subsequent Synthesis after Restart:** TTFB **344.0 ms**, Total **348.0 ms** [MEASURED]
   - **Clean Graceful Shutdown Latency (closing stdin pipe):** **26.00 ms** [MEASURED]

Both rigs prove that synthesis cancellation satisfies the <50 ms safety threshold with substantial margin.

---

## 9. ACOUSTIC BARGE-IN

> [!CAUTION]
> **Acoustic Barge-In Status: NOT TESTED**  
> Fast TTS cancellation (6–19 ms) demonstrates that the software process can be stopped immediately upon command. It does **NOT** prove full acoustic barge-in.

### Technical Definition of Acoustic Barge-In:
$$\text{User Speaks} \longrightarrow \text{TTS Audio Playing from Speakers} \longrightarrow \text{Mic Captures Mixed Audio} \longrightarrow \text{Acoustic Echo Cancellation (AEC)} \longrightarrow \text{Barge-in VAD Trigger} \longrightarrow \text{TTS Cutoff}$$

### Why Acoustic Barge-In is NOT TESTED in Current Lab:
1. **Lack of Live Interactive Speaker-Microphone Loop:** In the automated agent environment, no physical human speaks while the laptop speakers simultaneously play synthesized audio into the physical room.
2. **Absence of Acoustic Echo Cancellation (AEC):** Without an active AEC filter (e.g. WebRTC AEC3 / SpeexDSP), microphone capture during TTS playback is dominated by speaker acoustic feedback, which either creates feedback loops or corrupts STT transcription.
3. **Status:** The cancellation capability is **[MEASURED]**, but end-to-end acoustic barge-in is **[NOT TESTED]**.

---

## 10. CPU VS GPU WHISPER

### 10.1 Direct Hardware Profile
- **Host GPU:** NVIDIA GeForce RTX 4050 Laptop GPU (AD107M, 2560 CUDA cores, 6GB GDDR6, Driver 610.74, CUDA 13.3) [MEASURED].
- **Host CPU:** Intel Core i5-13420H (8 cores: 4P + 4E, 12 threads, AVX2, Alderlake) [MEASURED].

### 10.2 Direct Comparison Audit
- **CPU Whisper Execution:** Directly benchmarked using `ggml-cpu-alderlake.dll`. Delivers **1097 ms warm STT latency** (RTF ~0.43) on 4 threads [MEASURED].
- **GPU Whisper Execution:** The staged release package in `tools/ronin-voice-lab/runtime/whisper/Release/` provides CPU-only dynamic libraries (`ggml-cpu-*.dll`). No `ggml-cuda.dll` or `cublas64_*.dll` is present. Running `whisper-cli.exe` explicitly reports:
  `whisper_backend_init_gpu: device 0: CPU (type: 0)`
  `whisper_backend_init_gpu: no GPU found`
- The CUDA Developer Toolkit is not installed on the system (`Test-Path 'C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA'` returned `False`).

### 10.3 Verdict on CPU vs GPU
- **Direct GPU Whisper Benchmark:** **[NOT TESTED]**
- **Conclusion:** We do **NOT** claim CPU AVX2 is definitively superior to GPU. However, CPU AVX2 is selected as the **PROVISIONAL conservative production baseline** because:
  1. It requires zero CUDA/driver dependencies.
  2. The CPU binary footprint is **810 KB** vs ~400 MB for bundled CUDA runtimes [DOCUMENTED].
  3. It avoids the 200–400 ms `D3Cold` discrete GPU power wake latency on battery-powered laptops [DOCUMENTED].
  4. 1097 ms STT latency meets desktop command responsiveness requirements.

---

## 11. LICENSING & REDISTRIBUTION AUDIT

A rigorous audit was conducted across every binary, shared library, model file, and upstream dependency staged in the voice lab. To avoid premature compliance claims, licensing is strictly segmented into three distinct categories:

### 11.1 Verified Code & Runtime Licenses
The codebases and compiled runtime binaries have been verified under permissive open-source licenses:

| Runtime Component | Exact Binary / Module | Upstream Repository / Author | Verified License | Distribution Obligations |
| :--- | :--- | :--- | :---: | :--- |
| **Sherpa-ONNX Engine** | `sherpa-onnx-keyword-spotter.exe` (v1.13.7) | `k2-fsa/sherpa-onnx` | **Apache-2.0** | Include Apache-2.0 license text and copyright notice. |
| **Whisper.cpp Engine** | `whisper-cli.exe` (v1.7.4) | `ggerganov/whisper.cpp` | **MIT** | Include standard MIT copyright notice. |
| **GGML CPU Backend** | `ggml.dll`, `ggml-base.dll`, `ggml-cpu-alderlake.dll` | `ggerganov/ggml` | **MIT** | Include MIT copyright notice. |
| **Piper TTS Engine** | `piper.exe` (v1.2.0) | `rhasspy/piper` | **MIT** | Include standard MIT copyright notice. |
| **ONNX Runtime** | `onnxruntime.dll` (v1.17.1) | Microsoft Corporation | **MIT** | Include MIT copyright notice. |
| **Audio Capture / I/O** | `SDL2.dll` (bundled with whisper) | Simple DirectMedia Layer | **zlib** | Retain original zlib copyright notice. |

### 11.2 Exact Model & Voice Artifact Licenses
The pretrained neural network model files staged for inference carry distinct artifact licenses:

| Model Artifact | File / Asset Path | Stated Model License | Upstream Source / Origin | Status |
| :--- | :--- | :---: | :--- | :---: |
| **Zipformer KWS Model** | `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` | **Apache-2.0** | k2-fsa model release repository | **VERIFIED** |
| **Whisper Base Model** | `ggml-base.bin` (147.37 MB) | **MIT** | OpenAI Whisper model release | **VERIFIED** |
| **Piper Bryce Voice** | `en_US-bryce-medium.onnx` (63.3 MB) + `.json` | **Public Domain / Open Data** | Piper voice releases (Bryce dataset) | **VERIFIED** |

### 11.3 Items Requiring Further Redistribution Review
Prior to bundling voice binaries or models into official RoninPLEX production releases/installers, the following items require formal redistribution verification:

1. **Training Dataset Lineage for Pretrained Weights:**
   - The Zipformer KWS model was trained on the GigaSpeech speech corpus. While the model release is Apache-2.0, the training dataset's end-user license agreement (EULA) and commercial terms must be reviewed for derived model redistribution.
2. **Voice Recording Corpus Attribution & Rights:**
   - The `en_US-bryce-medium` voice model was trained on voice recordings contributed by Bryce. The specific dataset provenance, voice consent agreement, and commercial redistribution rights must be re-confirmed prior to shipping the model file in production Tauri releases.
3. **Dynamic Library Bundling Compliance:**
   - Shipping `onnxruntime.dll` and `SDL2.dll` requires embedding their respective MIT and zlib license texts in the desktop application's Third-Party Notices (`THIRDPARTY.md` / `About` page).
4. **Conclusion:** Runtimes and direct model licenses are permissive, but full release redistribution remains under **REVIEW** until dataset lineage checks are completed.

---

## 12. KNOWN LIMITATIONS

1. **Human Microphone Acoustic Degradation:** Raw Whisper base model on laptop microphone hardware yielded an unprimed WER of 76.0% and a primed accuracy ceiling of only 47.5%. Acoustic front-end preprocessing (noise gate, AGC, echo filtering) and potential English-only models (`base.en` / `small.en`) are required.
2. **Rigid Intent Grammar Sensitivity:** The regular-expression intent parser in `RoninIntentParser.ts` rejected 16 to 26 spoken commands due to natural human phrasing variations (e.g. *"switch audio to dub"* without explicit "English", *"please"*, *"play my last watch episode"*).
3. **Absence of Acoustic Echo Cancellation (AEC):** Simultaneous playback and recording (barge-in) will echo speaker output into the microphone without an active AEC implementation.
4. **Statistical Limitation on Wake-Word FAR:** The 177.78 seconds of negative audio exposure demonstrated 0 false activations, but is insufficient to claim FAR <1/hour. A 10–24 hour soak test is required.
5. **GPU Whisper Untested:** No direct comparison between CPU AVX2 and GPU cuBLAS was executed due to lack of CUDA DLLs in the staged binary package.

---

## 13. FINAL GATE MATRIX

| Gate | Status | Evidence Classification | Empirical / Audit Finding |
| :--- | :---: | :---: | :--- |
| **Wake runtime path** | **PROVISIONAL** | [MEASURED] | Sherpa-ONNX Zipformer executes in **80.0 ms (RTF 0.029)** on sample_01.wav. |
| **Wake FAR exposure** | **BLOCKED** | [MEASURED] | **0 false activations during 177.78 seconds of tested negative audio.** Exposure is insufficient to establish FAR <1/hour. |
| **Human microphone recording** | **PASS** | [MEASURED] | 40 real human microphone recordings captured in `tools/ronin-voice-lab/corpus/human_audio/`. |
| **Human STT accuracy** | **BLOCKED** | [MEASURED] | **Condition A: 10.0% (WER: 76.0%); Condition D: 47.5% (WER: 27.9%).** Ceiling fails production reliability gate. |
| **Human entity resolution** | **PROVISIONAL** | [MEASURED] | **+5.0% absolute lift** on both unprimed (10% $\to$ 15%) and primed (42.5% $\to$ 47.5%) human speech. Recovers titles like *Fallout* and *Solo Leveling*. |
| **CPU Whisper benchmark** | **PASS** | [MEASURED] | **1097 ms warm STT latency** (RTF 0.43), 162 ms init, AVX2 Alderlake verified. |
| **GPU Whisper benchmark** | **NOT TESTED** | [NOT TESTED] | CUDA DLLs not present in staged binary; direct benchmark not performed. |
| **Persistent Piper** | **PASS** | [MEASURED] | 10-utterance suite: **214 ms warm mean**, 190 ms P50, TTFB 206 ms, RTF 0.074. |
| **TTS cancellation** | **PASS** | [MEASURED] | Interruption cancellation verified on hardware: **6.09 ms mean** (stress rig) / **19.00 ms** (suite). |
| **Acoustic barge-in** | **NOT TESTED** | [NOT TESTED] | Full-duplex AEC loop during simultaneous speaker playback was not run. |
| **Licensing audit** | **REVIEW** | [DOCUMENTED] | Runtimes verified (Apache-2.0 / MIT). Training dataset lineages & voice audio corpus rights require final redistribution review. |
| **Production integration** | **BLOCKED** | [PROVISIONAL] | Production `src/` remains on Phase 6.1 deterministic mocks until human STT accuracy reaches $\ge 85\%$. |

---

## 14. FINAL VERDICT

### PHASE 6.2.4 VERDICT: **YELLOW**
**Engineering Readiness:** **PROVISIONAL**  
**Production Voice Integration:** **BLOCKED**

> *"Phase 6.2.4 validated the wake-word runtime path, persistent TTS architecture, interruption cancellation, and comparative STT on both synthetic and real human audio. While post-STT entity resolution achieved 95.0% on synthetic speech, real human microphone validation revealed a 47.5% command accuracy ceiling (with unprimed Whisper collapsing to 10.0% accuracy and 76.0% WER). Prompt priming is mandatory on human voice (reducing WER to 27.9%), but overall accuracy remains insufficient for production. Production voice integration remains strictly BLOCKED until acoustic front-end tuning and grammar broadening clear the human accuracy gate."*

---

## 15. EXACT REMAINING BLOCKERS

To transition Phase 6.2.4 from **YELLOW** to **GREEN**, the following exact blockers must be cleared:

1. **Acoustic Front-End Optimization & STT Model Tuning:**
   - Raw laptop microphone audio with Whisper `ggml-base.bin` yields an unprimed WER of 76.0% and a hybrid ceiling of only 47.5%.
   - Must evaluate:
     a) Microphone preprocessing (WebRTC AGC, noise suppression, or high-pass filtering).
     b) Upgraded model weights: evaluate `ggml-base.en.bin` or `ggml-small.en.bin` to eliminate phonetic verb corruption (*"radio"*, *"please"*, *"leave"*).
     c) Target threshold: $\ge 85\%$ human command accuracy.
2. **Intent Parser Grammar Broadening:**
   - The regex rules in `src/services/ronin/RoninIntentParser.ts` must be broadened to tolerate natural conversational variations (*"switch audio to dub"*, *"please"*, *"play my last watch episode"*, *"first episode"* slot mapping) to eliminate 16–26 unnecessary intent parse rejections.
3. **Statistical Wake-Word FAR Exposure (10–24 Hours):**
   - Run Sherpa-ONNX KWS against an extended continuous negative audio stream (television broadcasts, podcasts, background conversational noise) for $\ge$10 hours.
   - Prove that false triggers remain $\le$ 1 per hour on host hardware.
4. **Full-Duplex Acoustic Barge-In & AEC Integration:**
   - Implement software or hardware Acoustic Echo Cancellation (AEC) before enabling simultaneous voice listening during active TTS speech playback.

Until these gates are satisfied, production code in `src/` remains strictly untouched, retaining the verified Phase 6.1 deterministic mock adapters.
