# RONIN CORE Architectural Specification

**Subsystem**: RONIN CORE  
**Version**: 1.2.0 (Search Intelligence, Search History, Performance Remediation & PiP Eradication)  
**Host Application**: RoninPLEX v2.1.1  
**Target Platform**: Desktop (Tauri 2 + React 19 + TypeScript + Vite)

---

## 1. Executive Summary & Philosophy

RONIN CORE is the local-first intelligence and orchestration subsystem for RoninPLEX. Designed as a non-invasive, high-precision layer, Ronin Core coordinates between the application's existing media providers (TMDB, AniList), persistent storage, recommendation heuristics, and player controls without altering or duplicating them.

### Guiding Principles

1. **Local-First & Private**: Ronin Core runs entirely within the client runtime. It does not send telemetry, user watch habits, or library metadata to any third-party AI cloud service.
2. **Orchestration, Not Duplication**: Ronin Core sits strictly *above* existing domain services (`storage.ts`, `recommendation.ts`, `tmdb.ts`, `AnimeService.ts`). It does not replace them or introduce redundant state.
3. **Deterministic Foundation**: Before introducing nondeterministic local model weights (GGUF, ONNX, or WebLLM), Ronin Core establishes strict type contracts, allowlisted tool execution, intent classification, and unified media identification.
4. **Security by Isolation**: The tool runtime is explicitly constrained to allowlisted UI navigation, storage queries, and player events. Shell commands, arbitrary network calls, and OS filesystem access are categorically forbidden.

---

## 2. Architectural Position in RoninPLEX

```
┌────────────────────────────────────────────────────────┐
│               RoninPLEX UI Presentation Layer          │
│    (Pages: Home, Movies, TV, Anime, Watch, Library)    │
│    (Components: RoninAvatar, PlayerHost, Search)       │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│                   RONIN CORE SUBSYSTEM                 │
│              (src/services/ronin/RoninCore.ts)         │
│  ┌─────────────────┬──────────────────┬─────────────┐  │
│  │   RoninIntent   │   RoninMemory    │ RoninTools  │  │
│  │   (6 Modes)     │  (Storage Sync)  │(Allowlist)  │  │
│  ├─────────────────┼──────────────────┼─────────────┤  │
│  │   RoninSearch   │ RoninRecommend   │ RoninVoice  │  │
│  │(Intelligent Q)  │ (Scoring Engine) │ (Stub/Meta) │  │
│  └─────────────────┴──────────────────┴─────────────┘  │
└───────────────────────────┬────────────────────────────┘
                            │ (Calls Existing Services)
                            ▼
┌────────────────────────────────────────────────────────┐
│                 Existing Domain Services               │
│  ┌──────────────┬──────────────────┬────────────────┐  │
│  │  storage.ts  │recommendation.ts │    tmdb.ts     │  │
│  ├──────────────┼──────────────────┼────────────────┤  │
│  │AnimeService  │  credentials.ts  │ diagnostics.ts │  │
│  └──────────────┴──────────────────┴────────────────┘  │
└────────────────────────────────────────────────────────┘
```

---

## 3. Media Identity & Namespacing Architecture

A critical challenge in cross-provider media applications is ID collisions between TMDB (which uses numeric IDs for movies and TV series) and AniList (which uses numeric string IDs for anime). 

To ensure complete uniqueness across the intelligence layer, Ronin Core introduces **namespaced media identifiers**:

### Identifier Schema

$$\text{RoninMediaId} = \langle \text{namespace} \rangle : \langle \text{rawId} \rangle$$

Where:
- $\text{namespace} \in \{\text{'movie'}, \text{'tv'}, \text{'anime'}\}$
- $\text{rawId}$ is the provider's original identifier as a string.

### Examples
- `movie:550` $\rightarrow$ TMDB Movie *Fight Club*
- `tv:1396` $\rightarrow$ TMDB TV Series *Breaking Bad*
- `anime:1429` $\rightarrow$ AniList Anime *Attack on Titan*

### Type Contracts (`RoninTypes.ts`)

```typescript
export type RoninMediaNamespace = 'movie' | 'tv' | 'anime';
export type RoninMediaId = `${RoninMediaNamespace}:${string}`;

export function toRoninMediaId(namespace: RoninMediaNamespace, rawId: string | number): RoninMediaId;
export function parseRoninMediaId(id: string): { namespace: RoninMediaNamespace; rawId: string } | null;
```

---

## 4. Subsystem Breakdown

### 4.1. `RoninMemory.ts` (Non-Duplicating Reactive Projection)
- **Source of Truth**: Reads exclusively from `storage.ts`. Does not instantiate SQLite, IndexedDB, or duplicate memory stores.
- **Event Synchronization**: Listens to custom DOM events:
  - `roninplex_storage_change`
  - `roninplex_preferences_change`
  - `roninplex_home_layout_change`
- **Cached Snapshots**: Provides `getSnapshot(): RoninUserMemory` with cached access to watchlist, watch history, playback progress, liked/disliked items, and favorite genres.
- **Predicates**: Exposes fast boolean lookup helpers (`isInWatchlist`, `isWatched`, `isLiked`, `isDisliked`).

### 4.2. `RoninSearch.ts` (Cross-Provider Search Orchestrator)
- **Providers Aggregated**:
  - TMDB Movies (`tmdb.searchMovies` / `tmdb.getPopularMovies`)
  - TMDB TV Series (`tmdb.searchTV` / `tmdb.getPopularTV`)
  - AniList Anime (`animeService.search` / `animeService.getTrending`)
- **Parallel Execution**: Uses `Promise.allSettled` with isolated error boundaries. If TMDB is unavailable or rate-limited, anime results are preserved without failure.
- **Deduplication**: Strict namespaced deduplication ensuring distinct provider items never collide.
- **Raw Object Preservation**: Attaches `rawItem` for seamless rendering in UI card components.

### 4.3. `RoninRecommendations.ts` (Personalized Intelligence)
- **Integration**: Wraps existing `src/services/recommendation.ts` without rewriting its scoring algorithm.
- **Memory Ingestion**: Passes real-time user preferences, watchlist, and watched history into `rankMedia` and `scoreItem`.
- **"Pick Tonight" Integration**: Supports mood-driven selection (`mind-bending`, `adrenaline`, `feel-good`, `dark-gritty`, `binge-worthy`, `chill-comedy`, `heartfelt`, `edge-of-seat`) with runtime filtering.

### 4.4. `RoninTools.ts` (Allowlisted Runtime)
- **Security Guarantee**: Zero shell execution, zero operating system interaction, zero filesystem operations.
- **Allowlisted Registry (13 Tools)**:
  1. `search_media`: Query TMDB and AniList.
  2. `open_media`: Generate routing details for media items.
  3. `play`: Cue video playback for movies, anime, or TV episodes.
  4. `pause`: Dispatch pause signal to video player.
  5. `resume`: Dispatch resume signal to video player.
  6. `change_audio`: Toggle audio streams (SUB vs DUB for anime).
  7. `change_subtitles`: Toggle subtitle tracks.
  8. `change_quality`: Switch playback resolution.
  9. `manage_watchlist`: Add, remove, check, or list saved media.
  10. `manage_library`: Inspect watched history and playback progress.
  11. `navigate_app`: Route safely across allowed application views.
  12. `manage_roninplex_settings`: Read or update preferences.
  13. `create_journeys`: Assemble structured watch sequences or marathons.

### 4.5. `RoninIntent.ts` (Deterministic Mode & Entity Classifier)
Classifies natural language input into one of the six conceptual Ronin modes:
1. **Discover**: Recommendations, mood filtering, "what should I watch tonight".
2. **Explore**: Deep-dives into franchises, directors, actors, cyberpunk, noir.
3. **Journey**: Chronological viewing orders, sagas, marathons.
4. **Control**: Direct player commands, audio/subtitle toggling, watchlist mutations.
5. **Companion**: Cinema reflection, discussion, and lore grounded in watched history.
6. **Help**: Operational guidance and feature discovery.

### 4.6. `RoninCore.ts` (Unified Facade)
- Singleton facade `roninCore`.
- Exposes:
  - `chat(req: RoninChatRequest): Promise<RoninChatResponse>`
  - `search(req: RoninSearchRequest): Promise<RoninSearchResponse>`
  - `recommend(req: RoninRecommendRequest): Promise<RoninRecommendResponse>`
  - `getMemory(): RoninUserMemory`
  - `execute(toolCall: RoninToolCall): Promise<RoninToolResult>`
  - `registerModelAdapter(adapter: IRoninModelAdapter): void`
- Ships with `DeterministicModelAdapter` for zero-overhead, offline-ready operation.

---

## 5. Security & Isolation Boundaries

| Boundary | Enforcement |
| :--- | :--- |
| **Operating System** | Absolutely no shell, child process, or Tauri CLI invocation from Ronin Core. |
| **Local Filesystem** | No direct disk I/O. All state operations route through `storage.ts` (browser `localStorage`). |
| **Network & Privacy** | Zero telemetry. TMDB and AniList calls use user-configured or standard application endpoints. |
| **Tool Execution** | Rejects any tool not present in `RONIN_TOOL_DEFINITIONS`. |
| **Navigation** | Route parameters validated against known root routes (`/`, `/movies`, `/tv`, `/anime`, `/library`, `/settings`, `/search`, `/watch`). |

---

## 6. Phase 2: Core Integration, Intelligent Search & Voice Foundation

In Phase 2, RONIN CORE is connected to the real RoninPLEX application, introducing intelligent natural-language query analysis, multi-signal ranking, backward-compatible AI service delegation, and a pluggable voice architecture.

### 6.1. Natural-Language Query Model (`RoninSearchQuery`)

Freeform queries are parsed into structured constraints:
```typescript
export interface RoninSearchQuery {
  rawQuery: string;
  text?: string;
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
  genres?: string[];
  excludedGenres?: string[];
  year?: string;
  minimumRating?: number;
  maximumRating?: number;
  similarTo?: string;
  language?: string;
}
```

#### Composable Parsers
- **Media Types**: Detects explicit categories (`anime`, `movie`, `tv show`, `series`).
- **Genres & Exclusions**: Maps natural expressions (e.g. `"action movies without romance"`) into positive (`action`) and excluded (`romance`) genres.
- **Year Bounds**: Detects prefixes such as `"from 2024"`, `"released in 2024"`, `"in 1999"`.
- **Rating Thresholds**: Extracts minimum/maximum ratings (e.g. `"rated above 8"`, `"score over 7.5"`).
- **Similarity Extraction**: Strips prefix phrases to identify target titles (e.g. `"like Interstellar"` $\rightarrow$ `similarTo = 'Interstellar'`).
- **Filler Cleanup**: Removes conversational filler (`"show me"`, `"recommend me a"`, `"i want to watch"`) to isolate the true subject.

### 6.2. Explainable Deterministic Ranking Layer

Candidate items from TMDB and AniList are evaluated against an explainable scoring matrix:

| Signal | Weight | Reason Logged |
| :--- | :--- | :--- |
| **Exact Title Match** | `+60` | `"Exact title match"` |
| **Starts-With Title** | `+35` | `"Starts with search term"` |
| **Contains Title** | `+20` | `"Title contains search term"` |
| **Media Type Alignment** | `+20` | `"Matches requested media type"` |
| **Positive Genre Hit** | `+15` per genre | `"Matches N requested genre(s)"` |
| **Excluded Genre Hit** | `-60` | `"Penalized for excluded genre: [name]"` |
| **Release Year Match** | `+15` | `"Released in [year]"` |
| **Rating Threshold** | `+15` / `-40` | `"Rating meets minimum" / "Rating below requested"` |
| **Base Quality Rating** | Up to `+10` | `"Critically acclaimed (score/10)"` |
| **Memory Affinity** | `+10` / `+5` | `"Matches your favorite genres" / "Aligned with habits"` |
| **Disliked Penalty** | `-50` | `"Previously marked as not interested"` |
| **Watched Adjustment** | `-10` | `"Already in your watched history"` |

Every result carries:
```typescript
rankingDetails: {
  score: number;
  reasons: string[];
}
```

### 6.3. AIService Backward-Compatibility Adapter

To prevent duplicate intelligence implementations, `AIService.ts` was refactored into a compatibility adapter:
- `getRoninResponse(rawQuery)` delegates to `roninCore.chat({ message: rawQuery })`.
- Media references are mapped back to `recommendations: (Movie | TVShow | any)[]`.
- Multi-turn session tracking (`recommendedIds`) and signature responses (Marvel, Anime) are preserved.
- `DecisionHelper.tsx` continues to work with zero visual or functional regressions.

### 6.4. Universal Search Integration (`Search.tsx`)

`src/pages/Search.tsx` now routes data fetching through `roninSearch.search()`:
- Maintains identical visual rendering with `MovieCard`, skeleton loaders, and filter tabs (`All Media`, `Movies`, `TV Shows`, `Anime`).
- Automatically benefits from natural-language query analysis, multi-signal ranking, and parallel provider fault tolerance.

### 6.5. Structured Viewing Journeys

Defines the contract for curated multi-stage watch tracks:
```typescript
export interface RoninJourneyItem {
  media: RoninMediaRef;
  order: number;
  stageName: string; // e.g. "Initiation", "Rising Tension", "Climax"
  reason: string;
}

export interface RoninJourney {
  id: string;
  title: string;
  description: string;
  theme: string;
  mediaType: 'movie' | 'tv' | 'anime' | 'mixed';
  items: RoninJourneyItem[];
  createdAt: string;
}
```
Journeys are constructed strictly from real media returned by TMDB and AniList—never fabricated.

### 6.6. Voice Architecture Foundation (`src/services/ronin/voice/`)

Establishes the architectural boundaries for Ronin's future local voice:
- **Zero Audio Synthesis in Phase 2**: No Web Audio APIs, no SpeechSynthesis, no TTS models, no cloud TTS.
- **States & Personality Profile**: Defines 12 delivery states (`idle`, `greeting`, `thinking`, `talking`, `recommending`, `curious`, `excited`, `serious`, `warning`, `success`, `error`, `farewell`) with delivery tone guidelines.
- **`DevelopmentVoiceAdapter`**: Safe, non-audio stub verifying requests, calculating simulated durations, and providing testable logging.
- **Fault-Tolerant Boundary**: Voice is disabled by default. If voice fails or throws, text chat succeeds unconditionally.

---

## 7. Explicit Exclusions in Phase 2

The following technologies remain intentionally excluded from Phase 2:
- ❌ No local LLMs or quantized weights (GGUF, ONNX).
- ❌ No vector embeddings or vector databases.
- ❌ No model training or fine-tuning.
- ❌ No cloud AI or cloud TTS APIs.
- ❌ No speech-to-text (STT) or text-to-speech (TTS) synthesis engines.
- ❌ No duplicate storage or alternative persistence systems.

---

## 8. Ronin Core v1.2 — Search Intelligence, Personal History, Performance & PiP Eradication

Ronin Core v1.2 delivers production-grade search intelligence, local-first search history, critical rendering performance optimizations, and complete architectural elimination of Picture-in-Picture (PiP).

### 8.1. Complete PiP Removal
The legacy PiP subsystem was identified as fundamentally broken and architecturally unsound. Rather than attempting a brittle fix, the entire subsystem was cleanly excised:
- **Services & Windows**: `src/services/pip.ts` and `src/components/player/PiPWindowApp.tsx` were completely deleted.
- **Context & Types**: Removed `enterPiP` and the `'PIP'` state from `PresentationMode` in `PlaybackContext.tsx`. Presentation modes are strictly `FULL`, `MINIMIZED`, and `CLOSED`.
- **Player Controls**: Removed all PiP toggle buttons, `isPipHost` props, `SnapshotProvider` registrations, and keyboard shortcuts from `VideoPlayer.tsx` and `AnimeVideoPlayer.tsx`.
- **Tauri IPC**: Purged `pip-window` lifecycle checks from `src-tauri/src/lib.rs`. Destroying the main window cleanly terminates sidecars and exits.
- **Playback Integrity**: 100% of standard playback capabilities (play, pause, seek, subtitles, audio tracks, provider switching, and docked mini-controller when navigating away from `/watch`) remain fully functional.

### 8.2. Three.js Elimination
An extensive performance audit confirmed that Three.js was never utilized at runtime (0 canvas elements, 0 WebGL contexts).
- Completely removed `three` and `@types/three` from `package.json`.
- Removed orphan scene files in `src/graphics/three/`.
- Saved bundle weight and eliminated WebGL initialization overhead.

### 8.3. Performance Remediation
1. **Unbounded Scroll Listeners (`MovieCard.tsx`)**:
   - Previously, every rendered card attached an unconditional `window.addEventListener('scroll', ...)` listener.
   - Now, scroll listeners are attached **only** when `isPlayingTrailer` is true, dropping scroll overhead during library browsing from $O(N)$ to $0$.
2. **Context Provider Memoization (`UserContext.tsx`)**:
   - Wrapped the entire `UserContext` provider value in `useMemo` with stable callbacks (`useCallback`), eliminating unnecessary re-renders across all consuming components.
3. **Offscreen Trailer Pausing (`HeroBanner.tsx`)**:
   - Installed an `IntersectionObserver` on the hero section. When scrolled out of the viewport, a `pauseVideo` command is posted to the YouTube iframe, releasing hardware video decoding resources. Playback resumes automatically on scroll return.

### 8.4. Personal Search History
- **Storage Model**: Persisted in `localStorage` under `roninplex_search_history`.
- **Data Contract**:
  ```typescript
  export interface SearchHistoryItem {
    id: string;
    query: string;
    normalizedQuery: string;
    timestamp: number;
  }
  ```
- **Strict Submission Gate**: History items are recorded **only** upon explicit user submission (`Enter` keypress, search button click, or selecting an existing history query). Keystrokes and debounced typing **never** write to storage.
- **Deduplication & Capping**: Deduplicated deterministically by `normalizedQuery`. When re-searched, existing items are bumped to the top (newest first). History is capped at 20 items.
- **Reactive Synchronization**: Dispatches `roninplex_search_history_change` events, projecting directly into `RoninUserMemory`.

### 8.5. Canonical Query Normalization & Typo Tolerance
- Centralized `normalizeQuery()` in `RoninIntent.ts`:
  - Trims, lowercases, and collapses multi-space whitespace.
  - Deterministically corrects common typos via `CONTROLLED_TYPO_MAP`:
    - `scifi` $\rightarrow$ `sci-fi`
    - `interstelar` $\rightarrow$ `interstellar`
    - `solo levling` $\rightarrow$ `solo leveling`
    - `actoin` $\rightarrow$ `action`
    - `comdy` $\rightarrow$ `comedy`
    - `openeheimer` / `oppenhiemer` $\rightarrow$ `oppenheimer`
- Enriches `RoninSearchQuery` with `originalQuery` and `normalizedQuery`.

### 8.6. Deterministic Fuzzy Title Matching in Ranking
- Implemented `calculateTitleSimilarity()` in `RoninSearch.ts` using a hybrid Levenshtein distance ratio and token overlap coefficient.
- Multi-Signal Scoring Hierarchy:
  - **Exact Title Match**: $+60$ (strictly dominant).
  - **Starts-With Match**: $+35$.
  - **Contains Substring Match**: $+20$.
  - **High Fuzzy Match ($\ge 0.85$)**: $+25$ with explainable reasoning (`High fuzzy title match (X%)`).
  - **Medium Fuzzy Match ($\ge 0.70$)**: $+15$ with explainable reasoning (`Fuzzy title match (X%)`).

### 8.7. Search History UI Tray (`Search.tsx`)
- Appears when the search bar is focused and the input is empty.
- Provides a clean glass dropdown displaying recent searches with timestamps, quick-search click handlers, single-item deletion, and a "Clear All" action.

