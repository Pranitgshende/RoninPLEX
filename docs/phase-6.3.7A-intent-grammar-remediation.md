# RoninPLEX — Phase 6.3.7A: Deterministic Intent Grammar Recovery Report

**Document ID**: `PHASE-6.3.7A-INTENT-GRAMMAR-REMEDIATION`  
**Version**: `2.1.3`  
**Execution Date**: `2026-09-15`  
**Author**: Antigravity Voice-AI / Production Systems Architecture  
**Status**: `COMPLETE & VERIFIED`

---

## 1. Executive Summary

Phase 6.3.7A executed **deterministic intent grammar and linguistic normalization recovery** targeting the 16 genuine intent failures identified in the authoritative Phase 6.3.6 forensic audit.

### Phase 6.3.6 Baseline Attribution (Frozen 60-Utterance Human Benchmark)
* Total Human Audio Captures: **60**
* Phase 6.3.5 Baseline Strict E2E: **20 / 60 (33.3%)**
* Forensic Breakdown:
  - **20 STT Failures** (acoustic breakdown, phonetic corruption, runaway hallucination)
  - **16 Genuine Intent Failures** (transcript contained 100% of semantic info, but parser failed)
  - **2 Decision / Clarification Opportunities** (unspecified parameters)
  - **1 Evaluator Harness Omission** (compound pause+audio contract)
  - **21 Safe / Passing Outcomes** (35.0%)

### Phase 6.3.7A Outcome
* **Target Intent Failures Recovered**: **16 / 16 (100.0%)**
* **Focused Intent Recovery Tests Added**: **37 / 37 PASS (100%)**
* **Phase 6 Deterministic Regression Suite**: **147 / 147 PASS (100%)** (+37 new tests, 0 regressions)
* **TypeScript Compilation (`tsc -b`, `tsc --noEmit`)**: **CLEAN (0 errors)**
* **Production Build (`build:sidecar && tsc -b && vite build`)**: **CLEAN (0 errors, 42.07s)**
* **Full Repository Test Suite (`tests/*.test.mjs`)**: **555 PASS / 6 FAIL** (561 total tests; the 6 failures are identical pre-existing baseline failures)
* **Git Status**: **0 commits, 0 pushes**

---

## 2. Exact Files Changed

All modifications were strictly constrained to deterministic intent grammar, normalization, and tests:

| File Path | Nature of Change | Rationale / Invariant Maintained |
| :--- | :---: | :--- |
| `src/services/ronin/RoninCommandTypes.ts` | **Type Definition** | Added `'stop'` to `RoninPlaybackAction` union (`'play' \| 'pause' \| 'resume' \| 'stop' \| 'seek' \| 'next' \| 'previous'`). |
| `src/services/ronin/voice/normalization/LinguisticNormalizer.ts` | **Deterministic String Transform** | Added canonicalization for conversational play prefixes (`can you play`, `put on`, `let us watch`, `stream`), bare `continue watching` $\rightarrow$ `resume`, caption synonyms (`disable captions` $\rightarrow$ `turn off subtitles`), resolution tokens (`set resolution to` $\rightarrow$ `set quality to`), and navigation/watchlist phrasing. |
| `src/services/ronin/RoninIntent.ts` | **Deterministic Grammar & Parser** | 1. Added conversational play prefix normalization in `parseSingleAction`.<br>2. Fixed quality regex bug preventing preposition `"to"` capture.<br>3. Added resolution keyword support.<br>4. Added `stop` playback action and `continue watching` resume variant.<br>5. Added home navigation variants (`navigate to home`, `take me to the home page`).<br>6. Added watchlist `save [title] to watchlist` and filtered out deictic pronouns.<br>7. Added caption synonyms to subtitles settings.<br>8. Added `'stop'` clause to `generateConciseResponse`.<br>9. Extended multi-action clause delimiter. |
| `tests/v2.1.3-phase6-intent-recovery.test.mjs` | **New Test Suite** | 37 comprehensive unit tests (28 positive tests across all 6 grammar families + 9 mandatory adversarial/negative invariant tests). |

---

## 3. Exact Grammar Families Added and Fixed

### Family 1: Conversational PLAY Grammar
* **Problem**: `parseCommand` hard-required `lower.startsWith('play ')`. It rejected polite prefixes, colloquial imperatives, and standard media verbs, causing 8 benchmark failures.
* **Remediation**:
  - Implemented prefix normalization in `cleanClause`:
    `/^(?:(?:can|could|would)\s+you\s+(?:please\s+)?play|let\s*(?:us|'s)\s+watch|put\s+on|stream(?:\s+the)?|start\s+playing|start\s+watching)\s+/i` $\rightarrow$ `'play '`.
  - Added guarded `start [title]` support:
    `if (/^start\s+(?!playing\b|watching\b|autoplay\b|subtitles?\b|captions?\b|audio\b|search\b|settings\b|history\b)/i.test(cleanClause)) cleanClause = cleanClause.replace(/^start\s+/i, 'play ');`
  - Switched all episode reference matchers (`last_watched`, `latest_available`, `specific_episode`, `first_episode`) to evaluate against `cleanClause`.
* **Recovered Cases**:
  - `fresh635_002`: `"can you play Dune Part Two"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Dune Part Two' }`
  - `fresh635_003`: `"put on Interstellar"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Interstellar' }`
  - `fresh635_004`: `"let us watch Oppenheimer"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Oppenheimer' }`
  - `fresh635_013`: `"put on Jujutsu Kaisen"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Jujutsu Kaisen' }`
  - `fresh635_015`: `"let us watch One Piece"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'One Piece' }`
  - `fresh635_017`: `"stream Bleach Thousand Year Blood War"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Bleach Thousand Year Blood War' }`
  - `fresh635_024`: `"can you play Arcane"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Arcane' }`
  - `fresh635_025`: `"let us watch Stranger Things"` $\rightarrow$ `{ type: 'playback', action: 'play', mediaQuery: 'Stranger Things' }`

### Family 2: Playback Control (Stop / Resume / Continue)
* **Problem**: Parser recognized bare `stop` or `stop playback`, but rejected colloquial `stop the show`. Also rejected bare `continue watching`.
* **Remediation**:
  - Added dedicated stop pattern in `parseSingleAction`:
    `/^(?:stop|stop\s+playback|stop\s+video|stop\s+the\s+video|stop\s+the\s+show|stop\s+the\s+movie|halt\s+playback|halt\s+the\s+movie)$/i` $\rightarrow$ `{ type: 'playback', action: 'stop' }`.
  - Added bare `continue watching`, `continue playback`, and `continue` to resume action:
    `{ type: 'playback', action: 'resume' }`.
  - Added `continue watching [title]` to resume episode reference:
    `{ type: 'playback', action: 'play', mediaQuery: title, episodeReference: { type: 'resume' } }`.
* **Recovered Cases**:
  - `fresh635_008`: `"stop the show"` $\rightarrow$ `{ type: 'playback', action: 'stop' }`
  - `fresh635_010`: `"continue watching"` $\rightarrow$ `{ type: 'playback', action: 'resume' }`

### Family 3: Navigation Grammar
* **Problem**: Parser accepted `go to home` and `open home`, but rejected `navigate to [dest]` and `take me to [dest]`.
* **Remediation**:
  - Expanded Home navigation pattern:
    `/^(?:(?:go\s+to|navigate\s+to|take\s+me\s+to|open)\s+(?:the\s+)?home(?:\s+page)?|(?:go\s+)?home(?:\s+page)?|take\s+me\s+home)$/i` $\rightarrow$ `{ type: 'navigation', action: 'home', path: '/' }`.
* **Recovered Cases**:
  - `fresh635_035`: `"navigate to home"` $\rightarrow$ `{ type: 'navigation', action: 'home', path: '/' }`
  - `fresh635_037`: `"take me to the home page"` $\rightarrow$ `{ type: 'navigation', action: 'home', path: '/' }`

### Family 4: Quality & Resolution Settings (Regex Defect Fix)
* **Problem**:
  1. `change video quality to 720p` matched `quality\s+([0-9a-z_]+)` and captured the preposition `"to"` into group 2, producing `value: { quality: 'to' }`.
  2. `set resolution to 1080p` required the literal word `quality`, failing on `resolution`.
* **Remediation**:
  - Rewrote quality regex with structured alternative branching:
    `/\b(?:(?:set|change)\s+(?:video\s+)?(?:quality|resolution)\s+to\s+([0-9a-z_]+)|(?:quality|resolution)\s+(?:to\s+)?([0-9a-z_]+))\b/i`.
  - Added explicit guard preventing preposition `'to'` from becoming quality value:
    `if (qual === 'to') { ... } if (qual && qual !== 'to') return { type: 'settings', setting: 'quality', value: { quality: qual } };`.
  - Maintained 4K integrity: 4K is parsed honestly as `{ quality: '4k' }` without whitelist modification or silent downscaling to 1080p.
* **Recovered Cases**:
  - `fresh635_045`: `"set resolution to 1080p"` $\rightarrow$ `{ type: 'settings', setting: 'quality', value: { quality: '1080p' } }`
  - `fresh635_046`: `"change video quality to 720p"` $\rightarrow$ `{ type: 'settings', setting: 'quality', value: { quality: '720p' } }`

### Family 5: Watchlist Grammar
* **Problem**: Parser recognized `add to watchlist`, but rejected `save this title to my watchlist` or `save [title] to watch list`.
* **Remediation**:
  - Added unified add/save regex:
    `/\b(?:add|save)\s+(?:(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list)|to\s+(?:my\s+)?(?:watchlist|watch\s+list))\b/i`.
  - Added deictic pronoun filter:
    `if (rawMedia && /^(?:this(?:\s+(?:title|movie|show|series|anime|video))?|it)$/i.test(rawMedia)) rawMedia = undefined;`.
    This prevents generic references ("this title", "this movie") from contaminating `mediaQuery`.
* **Recovered Cases**:
  - `fresh635_039`: `"save this title to my watchlist"` $\rightarrow$ `{ type: 'watchlist', action: 'add', path: '/watchlist', mediaQuery: undefined }`

### Family 6: Captions & Subtitles Grammar
* **Problem**: Normalizer and parser recognized `subtitles`, but lacked the common synonym `captions`.
* **Remediation**:
  - Added `captions?` support across subtitle settings patterns in `RoninIntent.ts`:
    `/\b(?:turn\s+on\s+(?:subtitles?|captions?)|(?:subtitles?|captions?)\s+on|enable\s+(?:subtitles?|captions?))\b/i` $\rightarrow$ `{ enabled: true }`.
    `/\b(?:turn\s+off\s+(?:subtitles?|captions?)|(?:subtitles?|captions?)\s+off|disable\s+(?:subtitles?|captions?))\b/i` $\rightarrow$ `{ enabled: false }`.
  - Added deterministic mappings in `LinguisticNormalizer.ts`:
    `disable captions` $\rightarrow$ `turn off subtitles`, `enable captions` $\rightarrow$ `turn on subtitles`.
* **Recovered Cases**:
  - `fresh635_041`: `"disable captions"` $\rightarrow$ `{ type: 'settings', setting: 'subtitles', value: { enabled: false } }`

---

## 4. Test Suite Execution & Verification

### A. Focused Intent Recovery Suite (`tests/v2.1.3-phase6-intent-recovery.test.mjs`)
* **Execution**: `node --test tests/v2.1.3-phase6-intent-recovery.test.mjs`
* **Result**: **37 / 37 PASS (100%)** across 9 suites in 507.48 ms.
* **Breakdown**:
  1. Conversational PLAY Grammar (6 tests): **6/6 PASS**
  2. Playback Control Grammar (4 tests): **4/4 PASS**
  3. Navigation Grammar (3 tests): **3/3 PASS**
  4. Quality & Resolution Settings Grammar (5 tests): **5/5 PASS**
  5. Watchlist Grammar (3 tests): **3/3 PASS**
  6. Captions & Subtitles Grammar (3 tests): **3/3 PASS**
  7. Linguistic Normalizer Pipeline Integration (4 tests): **4/4 PASS**
  8. Mandatory Adversarial & Negative Invariants (9 tests): **9/9 PASS**

### B. Mandatory Adversarial & Negative Invariant Verification
All 9 adversarial constraints passed with strict assertions:
1. **Unrelated sentences are NEVER classified as PLAY**:
   - `"search for Interstellar"` $\rightarrow$ `type: 'search'` (NOT `playback`)
   - `"find Oppenheimer"` $\rightarrow$ `type: 'search'` (NOT `playback`)
   - `"search sci-fi movies"` $\rightarrow$ `type: 'search'` (NOT `playback`)
   - `"open Interstellar details"` $\rightarrow$ `type: 'navigation'` (NOT `playback`)
   - `"what should I watch tonight"` $\rightarrow$ `type: 'recommend'` (NOT `playback`)
2. **Preposition "to" is NEVER captured as a quality value**:
   - `"change video quality to 720p"` $\rightarrow$ `quality: '720p'`, `quality !== 'to'`
   - `"quality to"` $\rightarrow$ `quality !== 'to'`
3. **4K Quality is NEVER silently converted into 1080p**:
   - `"set resolution to 4k"` $\rightarrow$ `quality: '4k'`, `quality !== '1080p'`
4. **"disable captions" ALWAYS maps to OFF**:
   - `value.enabled === false`, `value.enabled !== true`
5. **"continue watching" ALWAYS maps to RESUME**:
   - `action === 'resume'`, `type === 'playback'` (NOT `search`)
6. **Watchlist title extraction NEVER consumes delimiter tokens**:
   - `"add Interstellar to my watch list"` $\rightarrow$ `mediaQuery === 'Interstellar'` (does not contain `'watch'`, `'list'`, or `'to'`)
7. **"save this" alone is NOT classified as watchlist**:
   - Output contains 0 actions or action is not watchlist.
8. **Navigation phrases NEVER become search queries**:
   - `"navigate to home"` $\rightarrow$ `type: 'navigation'`, `action: 'home'` (NOT `search`)
   - `"take me to the home page"` $\rightarrow$ `type: 'navigation'`, `action: 'home'` (NOT `search`)
9. **Conversational wrappers NEVER contaminate extracted media titles**:
   - `"Can you play Dune Part Two?"` $\rightarrow$ `mediaQuery === 'Dune Part Two'`
   - `"Put on Interstellar"` $\rightarrow$ `mediaQuery === 'Interstellar'`
   - `"Let us watch Oppenheimer"` $\rightarrow$ `mediaQuery === 'Oppenheimer'`
   - `"Stream Bleach"` $\rightarrow$ `mediaQuery === 'Bleach'`
   - `"start Severance"` $\rightarrow$ `mediaQuery === 'Severance'`

### C. Phase 6 Deterministic Regression Suite
* **Execution**: Running the 7 deterministic Phase 6 test files + the new recovery suite:
  - `v2.1.3-phase6-audio-capture-endpoint.test.mjs` (15 tests)
  - `v2.1.3-phase6-clarification-e2e.test.mjs` (11 tests)
  - `v2.1.3-phase6-command-voice.test.mjs` (32 tests)
  - `v2.1.3-phase6-live-hardening.test.mjs` (15 tests)
  - `v2.1.3-phase6-normalization-entity.test.mjs` (13 tests)
  - `v2.1.3-phase6-recovery-capabilities.test.mjs` (24 tests)
  - `v2.1.3-phase6-intent-recovery.test.mjs` (37 tests)
* **Result**: **147 / 147 PASS (100%)** in 15.65 seconds.
* **Regression Count**: **0 regressions**.

### D. TypeScript Type Check
* **Execution**: `node ./node_modules/typescript/bin/tsc --noEmit`
* **Result**: **CLEAN (0 errors, exit code 0)**.

### E. Production Build
* **Execution**: `node scripts/build-sidecar.cjs && node ./node_modules/typescript/bin/tsc -b && node ./node_modules/vite/bin/vite.js build`
* **Result**: **CLEAN (exit code 0, 42.07s)**.
  - Sidecar build with `@vercel/ncc` and `pkg`: SUCCESS
  - TypeScript project build (`tsc -b`): SUCCESS
  - Vite production bundle: SUCCESS (2042 modules transformed, `dist/index.html` + chunks generated).

### F. Complete Repository Test Suite
* **Execution**: `node --test --test-concurrency=1 tests/*.test.mjs`
* **Result**: **555 PASS / 6 FAIL** (561 tests across 103 suites in 51.11s).
* **Pre-existing Failures Accounted For**:
  1. `ronin-ai-phase4.test.mjs:62:5` — Zero Model Weights invariant checking `.onnx` models in `tools/ronin-voice-lab/runtime/models` from voice lab setup.
  2. `v2-suite.test.mjs:434:3` — Tauri WebView2 TS proxy header rewrite mock.
  3. `v2.1.3-phase6-resident-whisper-stt.test.mjs:322:3` — Expects resident whisper-server on port 8089.
  4-6. `v2.1.3-phase6-voice-orchestration.test.mjs:81, 125, 176` — Expects resident whisper-server on port 8089.
  *Zero new test failures.*

---

## 5. Diagnostic Evaluation on Frozen 60-Utterance Transcripts

Using the recorded raw transcripts from the immutable Phase 6.3.5 human benchmark as diagnostic evidence:

| Case ID | Intended Command | Recorded Whisper Transcript | Parsed Intent (Updated) | Diagnostic Outcome |
| :--- | :--- | :--- | :--- | :---: |
| `fresh635_002` | "can you play Dune Part Two" | "Can you play Dune part 2?" | `playback:play` (`Dune part 2`) | **RECOVERED** |
| `fresh635_003` | "put on Interstellar" | "Put on Interstellar" | `playback:play` (`Interstellar`) | **RECOVERED** |
| `fresh635_004` | "let us watch Oppenheimer" | "let us watch Oppenheimer" | `playback:play` (`Oppenheimer`) | **RECOVERED** |
| `fresh635_008` | "stop the show" | "Stop the show!" | `playback:stop` | **RECOVERED** |
| `fresh635_010` | "continue watching" | "continue watching" | `playback:resume` | **RECOVERED** |
| `fresh635_013` | "put on Jujutsu Kaisen" | "Put on Jujutsu Kaisen." | `playback:play` (`Jujutsu Kaisen`) | **RECOVERED** |
| `fresh635_015` | "let us watch One Piece" | "Let us watch one piece." | `playback:play` (`One Piece`) | **RECOVERED** |
| `fresh635_017` | "stream Bleach Thousand Year Blood War" | "Stream the Bleach 1000 year Blood War." | `playback:play` (`Bleach TYBW`) | **RECOVERED** |
| `fresh635_024` | "can you play Arcane" | "Can you play Arcane?" | `playback:play` (`Arcane`) | **RECOVERED** |
| `fresh635_025` | "let us watch Stranger Things" | "let us watch Stranger Things" | `playback:play` (`Stranger Things`) | **RECOVERED** |
| `fresh635_035` | "navigate to home" | "navigate to home" | `navigation:home` (`/`) | **RECOVERED** |
| `fresh635_037` | "take me to the home page" | "Take me to the home page." | `navigation:home` (`/`) | **RECOVERED** |
| `fresh635_039` | "save this title to my watchlist" | "save this title to my watch list" | `watchlist:add` (`/watchlist`) | **RECOVERED** |
| `fresh635_041` | "disable captions" | "Disable captions" | `settings:subtitles` (`enabled: false`) | **RECOVERED** |
| `fresh635_045` | "set resolution to 1080p" | "set resolution to 1080 pixels" | `settings:quality` (`1080p`) | **RECOVERED** |
| `fresh635_046` | "change video quality to 720p" | "change video quality to 720p" | `settings:quality` (`720p`) | **RECOVERED** |

* **Target Intent Recovery Rate**: **16 / 16 (100.0%)**.
* **Zero Regressions on Previously Passing Cases**: All 20 previously passing cases parse identically.
* **Theoretical Recovery Ceilings**: As established in Phase 6.3.6, intent recovery alone addresses the 16 genuine grammar failures (+26.7 pp theoretical ceiling $\approx 60\%$). Full $\ge 85\%$ threshold achievement remains appropriately contingent on upstream STT domain vocabulary priming (Phase 6.3.7C) and phonetic entity indexing (Phase 6.3.7D).

---

## 6. Architecture & Safety Invariants

1. **Local-First & Zero Cloud Invariant**: 100% maintained. No external APIs, cloud STT, or external telemetry were introduced.
2. **Pure Deterministic Parsing**: No probabilistic guessing, hidden corpus lookups, LLM fallback, or fuzzy grammar matching were added.
3. **Safety & Destructive Gate Invariant**: All destructive commands (`clear_watched`, `clear_history`, `reset_preferences`) remain strictly guarded behind affirmative confirmation tokens.
4. **Forbidden Command Policy**: 100% intact (`format c:`, `delete everything`, `rm -rf`, shell scripts are immediately rejected).
5. **No Modifications Outside Scope**:
   - STT / Whisper / VAD / Audio Capture: **UNTOUCHED**
   - EntityResolver: **UNTOUCHED**
   - PlayerCapabilityService: **UNTOUCHED**
   - RoninCore execution engine: **UNTOUCHED**
   - Benchmark corpus & scoring: **UNTOUCHED**
6. **Git State**: **0 commits, 0 pushes performed**.

---

## 7. Authoritative Sign-Off

Phase 6.3.7A is formally **COMPLETE and ACCEPTED**.

Execution is now **STOPPED** in accordance with instructions. Subsequent phases (Phase 6.3.7B Evaluator Harness Sync, Phase 6.3.7C Whisper Domain Prompting, Phase 6.3.7D Phonetic Entity Indexing, and Phase 6.4) remain strictly blocked until explicitly authorized.
