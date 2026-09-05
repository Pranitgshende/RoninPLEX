# RoninPLEX Architectural Analysis for RONIN CORE Subsystem

> **Document Classification**: Authoritative Engineering Architecture Analysis  
> **Target Subsystem**: RONIN CORE (Local-First AI & Intelligence Subsystem)  
> **Source Project**: RoninPLEX v2.1.1  
> **Analysis Timestamp**: 2026-09-05  
> **Scope**: 100% Codebase-Grounded Inspection. No assumptions. Unknowns marked explicitly.

---

## 1. PROJECT OVERVIEW

### 1.1 Platform & Runtime Environment
- **Host Application Framework**: **Tauri 2** (`@tauri-apps/api: ^2.11.1`, `@tauri-apps/cli: ^2.11.4`, Rust `tauri = 2`).
- **Operating System / Target**: Windows 10 & 11 (`x86_64-pc-windows-msvc`).
- **Webview Engine**: Microsoft Edge WebView2 (Chromium-based embedded runtime).
- **Frontend Framework**: **React 19.0.0** with **TypeScript 5.7.3** and **Vite 6.2.1**.
- **Styling & Presentation**: **Tailwind CSS 3.4.17**, **GSAP 3.15.0** (`@gsap/react: ^2.1.2`), **Three.js 0.185.1**, **Lucide React 1.16.0**, and custom CSS glassmorphism surfaces.
- **Media Streaming Core**: **Hls.js 1.7.1** for direct HTTP Live Streaming (HLS) playback; sandboxed `<iframe>` embeds for third-party embed providers.
- **Local Proxy / Sidecar Server**: Standalone bundled Node.js 18 binary (`anime-server-x86_64-pc-windows-msvc.exe`) running an Express/HTTP proxy on `http://127.0.0.1:4173` powered by `anime-sdk 1.1.0`.
- **Packaging / Distribution**: Tauri NSIS installer (`currentUser` mode) and portable executables.

### 1.2 Architecture Pattern
RoninPLEX is structured as a **hybrid multi-tier local desktop application**:
1. **Presentation Layer (React 19 / WebView2)**: Client-side single-page application (SPA) running in Edge WebView2, organized by pages, reusable components, and React Context providers.
2. **Native Host Layer (Rust / Tauri 2)**: Handles window management (main window and Picture-in-Picture window), OS-level navigation security guards, native background downloads via `tokio` and `reqwest`, and credential storage via Windows Keyring (`keyring` crate).
3. **Local Sidecar Layer (Node.js)**: Spawned by Tauri on startup via `tauri-plugin-shell`, manages anime video segment proxying and scraper provider bridging on port `4173`.
4. **Decoupled Service Layer (TypeScript)**: Abstracted services handling metadata caching, multi-provider stream resolution with cascading fallback, local persistence, diagnostic telemetry, and heuristic recommendations.

### 1.3 Major Packages & Dependencies

| Layer | Dependency | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend** | `react`, `react-dom` | `^19.0.0` | UI component tree |
| **Frontend** | `react-router-dom` | `^7.3.0` | Client-side routing (`HashRouter`) |
| **Frontend** | `@tauri-apps/api` | `^2.11.1` | Native IPC (`invoke`, `listen`, window control) |
| **Frontend** | `hls.js` | `^1.7.1` | Client-side HLS video stream parsing and playback |
| **Frontend** | `gsap`, `@gsap/react` | `^3.15.0` / `^2.1.2` | High-performance UI and intro timeline animations |
| **Frontend** | `three` | `^0.185.1` | 3D graphics rendering (intro canvas effects) |
| **Frontend** | `lucide-react` | `^1.16.0` | Vector UI iconography |
| **Frontend** | `anime-sdk` | `^1.1.0` | Multi-provider anime scrapers and metadata connectors |
| **Frontend** | `clsx`, `tailwind-merge` | `^2.1.1` / `^3.0.2` | Dynamic styling utility functions |
| **Rust Backend** | `tauri` | `2` | Desktop shell runtime and IPC bridge |
| **Rust Backend** | `tauri-plugin-shell` | `2.3.5` | Sidecar execution and browser launch |
| **Rust Backend** | `keyring` | `4.2.0` | Native Windows Credential Manager integration |
| **Rust Backend** | `reqwest` | `0.12` | Native asynchronous HTTP client with Rustls TLS |
| **Rust Backend** | `tokio` | `1` (full) | Multi-threaded async runtime for downloads |
| **Rust Backend** | `serde`, `serde_json`| `1` | Fast JSON serialization for state and IPC |
| **Build Tools** | `@vercel/ncc`, `pkg` | `^0.45.0` / `^5.8.1` | Sidecar compilation and single-binary packaging |
| **Build Tools** | `vite`, `typescript` | `^6.2.1` / `^5.7.3` | Bundler and type checker |

### 1.4 System Entry Points
1. **Frontend Main Entry (`src/main.tsx`)**:
   - Imports polyfills/shims (`src/shims.ts` setting up `window.Buffer`).
   - Determines window role based on URL hash: `window.location.hash.startsWith('#/pip')`.
   - If PiP window: renders `<GlobalErrorBoundary><HashRouter><UserProvider><PiPWindowApp /></UserProvider></HashRouter></GlobalErrorBoundary>`.
   - If Main window: wraps the component tree in `<GlobalErrorBoundary>`, `<HashRouter>`, `<ApiKeyProvider>`, `<UserProvider>`, `<AppLifecycleProvider>`, `<PlaybackProvider>`, and `<App />`.
2. **Native Rust Entry (`src-tauri/src/main.rs`)**:
   - Disables Windows console subsystem in release (`#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]`).
   - Delegates execution to `roninplex_lib::run()` in `src-tauri/src/lib.rs`.
3. **Sidecar Entry (`backend/server.js`)**:
   - Starts HTTP proxy server on port `4173` with providers (`GogoanimeProvider`, `AllmangaProvider`, `AnimeParadiseProvider`) and meta providers (`AnilistMeta`).
   - Intercepts and rewrites `.ts` video chunk HTTP response headers to `video/MP2T` for browser media pipeline compatibility.

### 1.5 Important Services, Managers, and Controllers
- **`StreamingManager` (`src/services/streaming/StreamingManager.ts`)**: Central hub managing 9 streaming providers, cascading fallback chains, provider health records, transient failure timeouts, and stream caching.
- **`TMDBService` (`src/services/tmdb.ts`)**: API client for TMDB metadata with in-memory TTL caching, in-flight request deduplication, and mock data fallbacks.
- **`AnimeService` (`src/services/anime/AnimeService.ts`)**: Domain facade for anime operations, backed by `AnimeRepository` (AniList GraphQL) and `AnimeStreamService`.
- **`StorageService` (`src/services/storage.ts`)**: Local storage wrapper handling watchlists, watch history, preferences, continue-watching records, home page layout, and legacy data migration.
- **`RecommendationEngine` (`src/services/recommendation.ts`)**: Heuristic scoring engine computing personalized recommendation scores and tonight's picks.
- **`AIService` (`src/services/ai/AIService.ts`)**: Conversational turn generator and rule-based search router backing the "Ronin" assistant on the Decision Helper page.
- **`PiPService` (`src/services/pip.ts`)**: Coordinates Picture-in-Picture window lifecycle and synchronizes playback snapshots across windows via `BroadcastChannel`.
- **`DownloadService` / `download.rs` (`src/services/download/downloadService.ts` & `src-tauri/src/download.rs`)**: Full native chunked downloading system with pause, resume, progress events, and range requests.
- **`Credentials` (`src/services/credentials.ts`)**: Manages secure storage and retrieval of TMDB API keys via the native Windows Credential Manager.

### 1.6 State-Management Approach
RoninPLEX relies on a **lightweight, decentralized React Context + LocalStorage architecture**:
- **No Global Flux/Redux Store**: There is no Redux, Zustand, MobX, Recoil, or Jotai.
- **React Context Providers**:
  - `ApiKeyContext`: Holds API key validation status, fallback state, and modal visibility.
  - `UserContext`: Exposes `watchlist`, `watched`, `continueWatching`, `preferences`, and `homeLayout` with action dispatchers.
  - `PlaybackContext`: Manages the active media item, stream URLs, presentation mode (`FULL`, `PIP`, `MINIMIZED`, `CLOSED`), drawer states, and fallback triggers.
  - `AppLifecycleContext`: Controls splash intro progress and app initialization state.
- **Event-Driven Synchronization**: Window-level custom events (`roninplex_storage_change`, `roninplex_preferences_change`, `roninplex_api_key_change`, `roninplex_home_layout_change`, `roninplex_provider_change`) propagate mutations across components.
- **Inter-Window Sync**: `BroadcastChannel('roninplex_pip_channel')` coordinates playback state between the primary application window and the secondary PiP window.
- **Native Event Streams**: Tauri native listeners (`listen('download-progress')`, `listen('download-status-changed')`) stream Rust backend state directly into React hooks.

---

## 2. DIRECTORY STRUCTURE

```
RoninPLEX/
├── .agent/                               # Development agent tooling & skills
├── .agents/                              # Subagent guidelines & workflows
├── .env.example                          # Environment variable template
├── .env.local                            # Local developer environment overrides (git-ignored)
├── .gitignore                            # Standard git ignore definitions
├── .planning/                            # Project planning and phase documentation
├── backend/                              # Sidecar Node.js server source
│   ├── dist/                             # Compiled sidecar output directory
│   ├── package.json                      # Sidecar package metadata (anime-sdk)
│   └── server.js                         # Sidecar HTTP proxy and provider setup (Port 4173)
├── dist/                                 # Vite compiled frontend distribution
├── docs/                                 # Historical documentation and screenshots
├── index.html                            # HTML5 root template for WebView2
├── package.json                          # Main project npm configuration
├── package-release.ps1                   # Release packaging PowerShell script
├── package-release-portable.ps1          # Portable build packaging script
├── public/                               # Static web assets (favicons, banners)
├── scripts/                              # Build and helper automation scripts
│   ├── build-sidecar.cjs                 # Compiles backend/server.js into standalone Windows binary
│   ├── generate-icons.js                 # App icon generation script
│   └── test-providers.mjs                # Test utility for streaming providers
├── src/                                  # React & TypeScript source code
│   ├── animation/                        # GSAP timelines, text scrambling, motion hooks
│   │   ├── components/ScrambleText.tsx   # Cyberpunk text decryption effect
│   │   ├── hooks/useReducedMotion.ts     # Accessibility & reduced motion preference
│   │   └── timelines/roninIntroTimeline.ts # Startup branded intro sequence
│   ├── assets/                           # Bundled image assets (brand logos)
│   ├── components/                       # Modular UI components
│   │   ├── about/                        # Architecture diagrams and system specs
│   │   ├── anime/                        # Anime-specific loading spinners and badges
│   │   ├── common/                       # Navbar, Footer, MovieCard, MediaRow, Modals, Badges
│   │   ├── decision/                     # TonightPicker modal component
│   │   ├── downloads/                    # DownloadCenterModal UI
│   │   ├── hero/                         # HeroBanner spotlight component
│   │   ├── modals/                       # Preferences, Onboarding, TMDB setup, Diagnostics
│   │   ├── player/                       # Video players, HUD controls, Episode drawers
│   │   │   ├── anime/                    # Dedicated AnimeVideoPlayer, subtitle, & episode controllers
│   │   │   ├── DiagnosticsModal.tsx      # In-player streaming telemetry
│   │   │   ├── EpisodeDrawer.tsx         # Slide-out season/episode browser
│   │   │   ├── MovieTvLoadingScreen.tsx  # Dynamic stream connection spinner
│   │   │   ├── PersistentPlayerHost.tsx  # Global root player container
│   │   │   ├── PiPWindowApp.tsx          # Standalone PiP window entry application
│   │   │   ├── PlayerErrorBoundary.tsx   # Video playback crash protector
│   │   │   ├── ProviderMenu.tsx          # Interactive stream source switcher
│   │   │   ├── VideoPlayer.tsx           # Full-featured HLS/Embed player engine
│   │   │   └── usePlaybackSession.ts     # Playback session lifecycle hook
│   │   ├── ronin/                        # Ronin avatar SVG component & animations
│   │   └── startup/                      # RoninIntro splash overlay
│   ├── context/                          # React context providers
│   │   ├── ApiKeyContext.tsx             # TMDB API key state & validation
│   │   ├── AppLifecycleContext.tsx       # Initialization & intro state
│   │   ├── PlaybackContext.tsx           # Authoritative playback coordinator
│   │   └── UserContext.tsx               # Watchlist, history, & preferences
│   ├── design/                           # Design token utilities & surface configs
│   ├── graphics/                         # Three.js scene definitions for intro
│   ├── hooks/                            # Custom React hooks (debounce, spatial nav, trailer)
│   ├── pages/                            # Top-level view routes
│   │   ├── Anime.tsx                     # Anime Dojo hub
│   │   ├── AnimeDetails.tsx              # Anime details, relations, episodes
│   │   ├── DecisionHelper.tsx            # Ronin companion conversational interface
│   │   ├── Discover.tsx                  # Deep catalog filters & sorting
│   │   ├── Home.tsx                      # Dashboard, continue watching, shelves
│   │   ├── MovieDetails.tsx              # Movie metadata, cast, streaming options
│   │   ├── Movies.tsx                    # Movies catalog
│   │   ├── NotFound.tsx                  # 404 handler
│   │   ├── Search.tsx                    # Universal search page
│   │   ├── Settings.tsx                  # Preferences, keys, layout, data management
│   │   ├── TvDetails.tsx                 # TV metadata, seasons, episode selector
│   │   ├── TvShows.tsx                   # TV series catalog
│   │   ├── Watch.tsx                     # Fullscreen watch route trigger
│   │   └── Watchlist.tsx                 # Cinema Vault (watchlist, history, affinities)
│   ├── services/                         # Business logic & external API clients
│   │   ├── ai/                           # Existing rule-based AI service
│   │   │   └── AIService.ts              # Heuristic chatbot logic & persona responses
│   │   ├── anime/                        # Normalized anime domain & providers
│   │   │   ├── AnimeCache.ts             # TTL cache for anime GraphQL queries
│   │   │   ├── AnimeMapper.ts            # Maps AniList data into AnimeItem
│   │   │   ├── AnimeRepository.ts        # AniList GraphQL queries & offline fallbacks
│   │   │   ├── AnimeSdkAdapter.ts        # Communicates with local sidecar port 4173
│   │   │   ├── AnimeService.ts           # Unified Anime service facade
│   │   │   ├── AnimeStreamService.ts     # Resolves playable HLS/MP4 anime streams
│   │   │   └── AnimeTypes.ts             # Isolated Anime data contracts
│   │   ├── download/                     # Download resolution and IPC
│   │   │   ├── DownloadResolver.ts       # SSRF-guarded media URL inspector
│   │   │   └── downloadService.ts        # Frontend adapter for Rust download manager
│   │   ├── intro/                        # Startup asset preloader
│   │   ├── media/                        # Media preloading & caching
│   │   │   └── MediaImageCache.ts        # In-memory image preloading & LRU cache
│   │   ├── streaming/                    # Decoupled streaming provider engine
│   │   │   ├── providers/                # Individual provider adapters (VidSrc, Rive, VidLink, etc.)
│   │   │   ├── providerConfig.ts         # Provider persistence & priority configuration
│   │   │   ├── StreamingHttpClient.ts    # Bounded HTTP fetcher with timeout & headers
│   │   │   ├── StreamingManager.ts       # Fallback pipeline, health monitor, cache
│   │   │   ├── StreamingProvider.ts      # Abstract provider interface
│   │   │   └── types.ts                  # Provider contracts, stream types, capabilities
│   │   ├── credentials.ts                # Windows Keyring credential resolver
│   │   ├── diagnostics.ts                # In-memory structured telemetry store
│   │   ├── mockData.ts                   # Offline fallback movies, TV shows, and genres
│   │   ├── pip.ts                        # Multi-window PiP coordinator via BroadcastChannel
│   │   ├── recommendation.ts             # Mathematical scoring & recommendation engine
│   │   ├── storage.ts                    # LocalStorage abstraction with schema migration
│   │   ├── tmdb.ts                       # TMDB API client with request deduplication
│   │   └── updater.ts                    # GitHub releases update inspector
│   ├── types/                            # Core TypeScript definitions
│   │   ├── recommendation.ts             # Mood & scoring data types
│   │   ├── tmdb.ts                       # TMDB API entities & response envelopes
│   │   └── user.ts                       # User profile, watchlist, progress, preferences
│   ├── utils/                            # Shared helper functions
│   │   ├── formatting.ts                 # Time, date, currency, runtime formatters
│   │   ├── helpers.ts                    # Image URL resolvers, media normalizer, trailer parser
│   │   └── logger.ts                     # Runtime logger delegating to native Rust file logger
│   ├── App.tsx                           # Main layout, route definitions, persistent player
│   ├── index.css                         # Tailwind directives, custom glass classes, CSS tokens
│   ├── main.tsx                          # Application DOM bootstrap & provider tree
│   └── shims.ts                          # Node.js Buffer browser polyfill
├── src-tauri/                            # Rust desktop shell codebase
│   ├── bin/                              # Sidecar binary destination
│   │   └── anime-server-x86_64-pc-windows-msvc.exe # Packaged sidecar binary
│   ├── capabilities/                     # Tauri 2 security capability definitions
│   │   └── default.json                  # Grants core permissions to main window
│   ├── src/                              # Rust source files
│   │   ├── download.rs                   # Multi-threaded download manager with resume
│   │   ├── lib.rs                        # Tauri runtime setup, sidecar spawning, IPC handlers
│   │   └── main.rs                       # Native executable entry point
│   ├── Cargo.toml                        # Rust dependencies and crate configuration
│   └── tauri.conf.json                   # Tauri 2 bundle, window, and security configuration
├── tests/                                # Node.js test suites
│   ├── phase3-playback.test.mjs          # Playback stability tests
│   ├── phase4-anime.test.mjs             # Anime isolation tests
│   ├── v2-suite.test.mjs                 # Architectural compliance assertions
│   └── ...                               # Stabilization regression tests
├── tailwind.config.js                    # Tailwind theme tokens, animations, glass surfaces
├── tsconfig.json                         # TypeScript compiler rules
└── vite.config.ts                        # Vite bundler plugins and chunking configuration
```

---

## 3. MEDIA DATA ARCHITECTURE

### 3.1 Existing Media Models

#### 3.1.1 Movies & TV Shows (`src/types/tmdb.ts`)
- **`Movie`**:
  ```typescript
  export interface Movie {
    id: number; // TMDB numeric ID (e.g. 550)
    title: string;
    original_title: string;
    overview: string;
    poster_path: string | null;
    backdrop_path: string | null;
    release_date: string; // "YYYY-MM-DD"
    vote_average: number; // 0.0 - 10.0
    vote_count: number;
    popularity: number;
    genre_ids: number[];
    genres?: Genre[];
    runtime?: number; // minutes
    tagline?: string;
    status?: string;
    budget?: number;
    revenue?: number;
    original_language: string;
    adult?: boolean;
    media_type?: 'movie';
    videos?: VideosResponse;
    credits?: CreditsResponse;
    similar?: { results: Movie[] };
    recommendations?: { results: Movie[] };
  }
  ```
- **`TVShow`**:
  ```typescript
  export interface TVShow {
    id: number; // TMDB numeric ID (e.g. 1396)
    name: string;
    original_name: string;
    overview: string;
    poster_path: string | null;
    backdrop_path: string | null;
    first_air_date: string;
    last_air_date?: string;
    vote_average: number;
    vote_count: number;
    popularity: number;
    genre_ids: number[];
    genres?: Genre[];
    number_of_seasons?: number;
    number_of_episodes?: number;
    seasons?: Season[];
    tagline?: string;
    status?: string;
    original_language: string;
    adult?: boolean;
    media_type?: 'tv';
    videos?: VideosResponse;
    credits?: CreditsResponse;
    similar?: { results: TVShow[] };
    recommendations?: { results: TVShow[] };
  }
  ```
- **`Season` & `Episode`**:
  ```typescript
  export interface Season {
    id: number;
    name: string;
    overview: string;
    poster_path: string | null;
    season_number: number;
    episode_count: number;
    air_date: string;
    episodes?: Episode[];
  }

  export interface Episode {
    id: number;
    name: string;
    overview: string;
    vote_average: number;
    vote_count: number;
    air_date: string;
    episode_number: number;
    season_number: number;
    still_path: string | null;
    runtime?: number;
  }
  ```

#### 3.1.2 Anime Domain Model (`src/services/anime/AnimeTypes.ts`)
The anime subsystem is **completely isolated from TMDB**. It uses its own schema rooted in AniList:
- **`AnimeItem`**:
  ```typescript
  export interface AnimeItem {
    id: string; // Native string ID (e.g. "21", "1429")
    anilistId?: number;
    malId?: number; // Crucial for VidLink anime lookup
    anidbId?: number;
    title: string;
    englishTitle?: string;
    romajiTitle?: string;
    nativeTitle?: string;
    synopsis: string;
    genres: string[]; // String array (not numeric IDs!)
    studios: string[];
    season?: string;
    year?: number;
    status: 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS' | string;
    episodeCount?: number;
    latestEpisode?: number;
    nextAiringEpisode?: NextAiringSchedule;
    episodeDuration?: number;
    score?: number; // 0 - 10
    popularity?: number;
    rankings?: number;
    poster: string; // Direct full URL (not TMDB relative path)
    banner?: string;
    trailer?: string;
    isAdult: boolean;
    ageRating?: string;
    format?: 'TV' | 'TV_SHORT' | 'MOVIE' | 'SPECIAL' | 'OVA' | 'ONA' | 'MUSIC' | string;
    episodes?: AnimeEpisode[];
    totalEpisodes?: number;
    relations?: AnimeRelation[];
  }
  ```
- **`AnimeEpisode`**:
  ```typescript
  export interface AnimeEpisode {
    id: string; // e.g. "1429:ep-1"
    animeId: string;
    number: number;
    title: string;
    synopsis?: string;
    thumbnail?: string;
    airDate?: string;
    isFiller?: boolean;
    isRecap?: boolean;
    availableLanguages?: ContentLanguage[]; // 'sub' | 'dub' | 'raw'
  }
  ```

#### 3.1.3 Normalized Media Contract (`src/utils/helpers.ts`)
To render items across universal shelves, cards, and hero banners, `normalizeMedia()` transforms any Movie, TVShow, AnimeItem, or ScoredMediaItem into a unified `MediaItem`:
```typescript
export type MediaItem =
  | (Movie & { media_type: 'movie'; displayTitle: string; displayDate: string; displayYear: string })
  | (TVShow & { media_type: 'tv'; displayTitle: string; displayDate: string; displayYear: string });
```

### 3.2 ID Systems Used Across Codebase
1. **Numeric TMDB IDs**: Used for all Western movies and TV shows (e.g. `550` for Fight Club, `1396` for Breaking Bad).
2. **String Anime IDs**: Used for all anime titles (e.g. `"1429"` for Attack on Titan). In `AnimeRepository`, this maps directly to AniList Media ID.
3. **Composite Keys**:
   - Storage & Cache Keys: `"${mediaType}-${id}"` (e.g. `"movie-550"`, `"anime-1429"`).
   - Episode Composite Keys: `"${mediaType}-${id}-${season}-${episode}"` or `"${id}:ep-${number}"`.
   - Streaming Cache Keys: `"${mediaType}_${id}_${season || 0}_${episode || 0}"`.

### 3.3 TMDB Integration
- **Client**: `src/services/tmdb.ts`.
- **API Base**: `https://api.themoviedb.org/3`.
- **Authentication**: `api_key` query parameter resolved from `credentials.ts` (Windows Keyring) or fallback `VITE_TMDB_API_KEY`.
- **Anime Filtering**: A dedicated method `filterAnimeFromTVShows` strips Japanese animation (`original_language === 'ja' && genre_ids.includes(16)`) from TMDB TV queries so that anime is exclusively sourced from AniList.
- **Deduplication & Caching**: All outgoing requests pass through `this.inFlightRequests` to prevent duplicate concurrent network queries and `this.cache` with a 5-minute TTL.

### 3.4 Anime Data & Provider Integrations
- **AniList GraphQL (`https://graphql.anilist.co`)**: Fetches Trending, Popular, Top Rated, Simulcasts, Seasonal, 18+ Mature, and Search.
- **VidLink Pro (`https://vidlink.pro`)**: Primary anime streaming provider querying via MyAnimeList (`malId`).
- **Anime SDK Local Sidecar (`http://127.0.0.1:4173`)**: Secondary streaming provider querying `/search`, `/episodes`, `/stream`, and `/meta/stream` across Gogoanime, Allmanga, and AnimeParadise.
- **Offline Fallback Dataset**: `OFFLINE_FALLBACK_ANIME` in `AnimeRepository.ts` contains hardcoded entries (Attack on Titan, Demon Slayer, Jujutsu Kaisen, Solo Leveling, Cyberpunk: Edgerunners, Death Note) with Unsplash art and pre-populated episode lists for offline resilience.

---

## 4. SEARCH ARCHITECTURE

### 4.1 Implementation & Flow
Search is centered in `src/pages/Search.tsx`:
1. User types in the search bar.
2. Input is debounced by 350ms via `useDebounce(query, 350)`.
3. URL search parameters are synchronized: `?q=<query>&type=<all|movie|tv|anime>`.
4. Based on the active tab:
   - **`movie`**: Calls `tmdb.searchMovies(debouncedQuery, 1)`.
   - **`tv`**: Calls `tmdb.searchTV(debouncedQuery, 1)`.
   - **`anime`**: Calls `animeService.search(debouncedQuery, showAdult)`.
   - **`all`**: Dispatches `Promise.all([tmdb.searchMulti(debouncedQuery, 1, showAdult), animeService.search(debouncedQuery, showAdult)])`.
5. Results are merged, interleaved (top 4 anime + TMDB items + remaining anime), and deduplicated by composite key `${item.mediaType}:${item.id}`.

### 4.2 Search Models
```typescript
interface SearchResultItem {
  id: string | number;
  mediaType: 'movie' | 'tv' | 'anime';
  raw: Movie | TVShow | AnimeItem | any;
}
```

### 4.3 Filtering & Sorting in Search
- **Media Type Tabs**: `All Media`, `Movies`, `TV Shows`, `Anime`.
- **Adult Content Filtering**: Governed by `preferences.showAdultRecommendations`.
- **Discover Page Advanced Search (`src/pages/Discover.tsx`)**:
  - Filter by Genre (ID).
  - Filter by Release Year.
  - Filter by Minimum Rating (`vote_average.gte`).
  - Filter by Original Language.
  - Sort by: `popularity.desc`, `vote_average.desc`, `primary_release_date.desc`, `revenue.desc`, `title.asc`.

### 4.4 Reusability for Ronin Core
- **Direct Reusable Assets**:
  - `tmdb.searchMovies` / `tmdb.searchTV` / `tmdb.searchMulti`.
  - `animeService.search` (AniList GraphQL title/romaji/native search).
  - `normalizeMedia()` for unifying search hits into standard title/year/image cards.
  - Keyword and mood extraction patterns in `AIService.ts` and `recommendation.ts`.

---

## 5. USER DATA & PERSISTENCE

All user data is stored locally in Edge WebView2 `localStorage` via `src/services/storage.ts` and managed in React through `src/context/UserContext.tsx`.

### 5.1 Watch History (`WatchedItem[]`)
- **Storage Key**: `roninplex_watched`.
- **Data Model**:
  ```typescript
  export interface WatchedItem {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    rating: number; // TMDB rating
    userRating?: number; // 1-10 personal rating
    userLiked?: boolean; // thumbs up
    userDisliked?: boolean; // thumbs down
    releaseYear: string;
    genres: string[];
    watchedAt: string; // ISO date string
    review?: string;
  }
  ```
- **Auto-Log Rule**: When a video reaches `>= 95%` progress, `storage.savePlaybackProgress` automatically promotes it into `WatchedItem[]`.

### 5.2 Continue Watching (`PlaybackProgress[]`)
- **Storage Key**: `roninplex_playback_progress`.
- **Data Model**:
  ```typescript
  export interface PlaybackProgress {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    currentTime: number; // in seconds
    duration: number; // in seconds
    progressPercent: number; // 0 - 100
    lastWatchedAt: string; // ISO date string
  }
  ```
- **Sanitization Invariants**:
  - If `currentTime < 15`, progress is ignored.
  - If `progressPercent >= 95`, item is deleted from progress and added to history.
  - `getContinueWatchingList()` deduplicates TV shows so only the most recent episode appears on the home shelf.

### 5.3 Watchlist (`WatchlistItem[]`)
- **Storage Key**: `roninplex_watchlist`.
- **Data Model**:
  ```typescript
  export interface WatchlistItem {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    rating: number;
    releaseYear: string;
    genres: string[];
    addedAt: string; // ISO date string
    notes?: string;
  }
  ```

### 5.4 User Preferences (`UserPreferences`)
- **Storage Key**: `roninplex_preferences`.
- **Key Fields**:
  - `favoriteGenreIds: number[]` (defaults to `[28, 878, 53]` -> Action, Sci-Fi, Thriller).
  - `favoriteActors: string[]`, `favoriteDirectors: string[]`.
  - `minRatingThreshold: number` (default `6.5`).
  - `onboardingCompleted: boolean`, `skipIntro: boolean`.
  - `seekAmount: SeekAmount` (`5 | 10 | 15 | 30`, default `10`).
  - `autoNextEpisode: boolean` (default `true`), `autoNextCountdown: number` (default `10`).
  - `defaultPlaybackSpeed: number` (default `1`), `defaultVolume: number` (default `1`).
  - `defaultProvider: string` (default `'vidsrc-me'`), `defaultServer: string`.
  - `autoProviderFallback: boolean` (default `true`).
  - `adultContent: boolean`, `showAdultRecommendations: boolean`.
  - Styling tokens: `accentColor`, `enableGlassUI`, `glassOpacity`, `borderIntensity`, etc.

### 5.5 Home Page Layout Customization (`HomeSectionItem[]`)
- **Storage Key**: `roninplex_home_layout`.
- Contains list of sections (`hero`, `continue_watching`, `watchlist`, `trending`, `popular_movies`, `popular_tv`, `anime_spotlight`, `recommended`, `ronin_picks`, `adult_content`, `top_rated_movies`) with their display order and `enabled: boolean` state.

---

## 6. PLAYBACK ARCHITECTURE

### 6.1 Player Implementation & Presentation Modes
Playback is managed globally by `PlaybackContext.tsx` and hosted by `<PersistentPlayerHost />` at the root of `App.tsx`:
- **Presentation Modes**:
  - `FULL`: Player takes over the viewport. Triggered by routing to `/watch/...`.
  - `PIP`: Secondary floating window running `PiPWindowApp`. The main window displays a placeholder or floating dock.
  - `MINIMIZED`: Floating docked mini-controller at bottom-right when browsing other routes while playback continues.
  - `CLOSED`: Player unmounted and resources disposed.
- **Player Engines**:
  1. **`VideoPlayer.tsx`** (Movies & TV):
     - For direct streams (`type: 'direct'`): Mounts HTML5 `<video>` with `Hls.js` or native MP4.
     - For embed streams (`type: 'embed'`): Mounts sandboxed `<iframe>` with selective sandbox flags (`allow-scripts allow-same-origin allow-presentation allow-pointer-lock`) and anti-ad-redirection guards.
  2. **`AnimeVideoPlayer.tsx`** (Anime):
     - Dedicated controls for episode switching, intro/outro skipping, audio language selection (Sub/Dub), and multi-level quality selection.

### 6.2 Picture-in-Picture (PiP) Architecture
- **Implementation**: Multi-window native architecture managed by `pipService` (`src/services/pip.ts`).
- **Window Label**: `pip-window` created via Tauri's `WebviewWindow` with `alwaysOnTop: true`, `decorations: false`, `skipTaskbar: true`.
- **State Handoff**:
  1. Main window pulls a snapshot from `usePlaybackSession`:
     ```typescript
     export interface PlaybackSnapshot {
       sessionId: string;
       sourceGeneration: number;
       mediaId: number;
       mediaType: string;
       seasonNumber?: number;
       episodeNumber?: number;
       currentTime: number;
       duration: number;
       isPlaying: boolean;
       volume: number;
       muted: boolean;
       language: string;
       streamResult?: any;
       animeStreamSource?: any;
     }
     ```
  2. Snapshot is broadcast via `BroadcastChannel('roninplex_pip_channel')`.
  3. The PiP window boots `PiPWindowApp.tsx` from `/#/pip`, responds with `PIP_READY`, receives the snapshot, and resumes playback at the exact second.
  4. Bidirectional commands (`COMMAND_PLAY`, `COMMAND_PAUSE`, `COMMAND_SEEK`, `STATE_TIME`) keep both windows synchronized.

### 6.3 Episode Selection & TV Auto-Next
- **Episode Drawer (`src/components/player/EpisodeDrawer.tsx`)**: Slide-out drawer displaying season lists and episode cards with still images and overviews.
- **Auto-Next Countdown**: An overlay appears within the final seconds or on stream completion, counting down (configured via `preferences.autoNextCountdown`, default 10s) before auto-playing the next episode.

---

## 7. EXISTING RECOMMENDATION & AI LOGIC

### 7.1 Mathematical Recommendation Engine (`src/services/recommendation.ts`)
The `RecommendationEngine` evaluates media items against user preferences and history using a deterministic 100-point scoring model:

$$\text{Total Score} = \min(\text{Genre Match} + \text{Rating Weight} + \text{Affinities} + \text{Cast/Crew Match}, 100)$$

1. **Genre Match (Up to 40 pts)**:
   - Compares item's `genre_ids` against `preferences.favoriteGenreIds`.
   - Adds 15 points per matched genre, capped at 40.
2. **TMDB Rating Weight (Up to 30 pts)**:
   - $\text{ratingWeight} = \min\left(\text{round}\left(\frac{\text{vote\_average}}{10} \times 30\right), 30\right)$.
3. **User History & Affinities (Up to 20 pts)**:
   - **Dislike Penalty**: If the item was disliked by the user (`userDisliked === true`), immediately aborts and returns a score of **5** with reason `"Previously marked as not interested"`.
   - **Liked Boost**: +10 pts if the user has liked items in history.
   - **Watchlist Signal**: +10 pts if the item is in the user's watchlist.
   - **Quality Threshold**: +5 pts if `vote_average >= preferences.minRatingThreshold`.
4. **Cast & Crew Match (Up to 10 pts)**:
   - +5 pts if item's cast includes any actor in `preferences.favoriteActors`.
   - +5 pts if item's director matches any director in `preferences.favoriteDirectors`.
5. **Dynamic Human Reasoning**:
   Generates transparent explanations such as:
   - `"Matches your favorite genres: Sci-Fi & Thriller"`
   - `"Critically acclaimed with a 8.4 TMDB score"`
   - `"Saved on your personal Watchlist"`
   - `"Trending pick curated for your profile"`

### 7.2 Tonight's Decision Picker (`pickTonight`)
Located in `RecommendationEngine`:
- Accepts candidate pool, target `MoodType`, optional `maxMinutes`, and `mediaTypeFilter`.
- Supported moods:
  - `mind-bending` (Sci-Fi, Mystery, Thriller)
  - `adrenaline` (Action, Adventure, Thriller)
  - `feel-good` (Comedy, Family, Animation)
  - `dark-gritty` (Crime, Drama, Thriller)
  - `binge-worthy` (Drama, Mystery, Sci-Fi)
  - `edge-of-seat` (Horror, Mystery, Thriller)
  - `heartfelt` (Drama, Romance, History)
- Scores candidates based on genre overlap and rating, returning the top match with trailer key and breakdown.

### 7.3 Scripted "Ronin" Chatbot (`src/services/ai/AIService.ts`)
- **Persona**: A samurai companion named "Ronin" who speaks with poetic flair.
- **Actual Implementation**: **Heuristic Rule-Based Keyword Router**.
- **Operation**:
  - Sanitizes input string (stripping HTML tags and system prompt injection patterns).
  - Regex checks for common intent strings (`"i don't know what to watch"`, `"recommend me something"`, `"marvel"`, `"anime"`).
  - Extracts keywords to query TMDB search or AniList.
  - Deduplicates against previously recommended titles in memory (`session.recommendedIds`).
  - Sorts candidate items by rating.
  - Attaches scripted poetic strings (`"The Dojo welcomes you. Draw your blade..."` or `"Honor and blood intertwine."`).
  - Controls avatar states (`idle`, `curious`, `thinking`, `talking`, `recommending`).
- **CRITICAL ARCHITECTURAL FINDING**: **There is NO actual AI, ML, local LLM, neural network, or vector embedding system in RoninPLEX today.** `AIService.ts` is purely a deterministic string-matching shim designed as a placeholder for a future intelligence subsystem.

---

## 8. NETWORK & API LAYER

### 8.1 External APIs
1. **The Movie Database (TMDB)**:
   - REST API `https://api.themoviedb.org/3`.
   - Headers: None required; authenticated via `?api_key=`.
   - Content: Western movies, TV shows, seasons, episodes, cast, crew, trailers, legal watch providers.
2. **AniList GraphQL API**:
   - `https://graphql.anilist.co`.
   - Public unauthenticated POST endpoint with GraphQL queries.
   - Content: Anime trending, airing schedules, episodes, studios, relations.
3. **GitHub Releases API**:
   - `https://api.github.com/repos/Pranitgshende/RoninPLEX/releases`.
   - Checked by `updaterService` to detect newer versions.
4. **Third-Party Streaming Providers**:
   - VidSrc ME (`https://vidsrcme.ru`)
   - RiveStream (`https://rivestream.app`)
   - VidLink Pro (`https://vidlink.pro`)
   - VidSrc TO (`https://vidsrc.to`)
   - 2Embed (`https://2embed.cc`)
   - SuperEmbed (Parked / Quarantined)
   - VidSrc Dev (Parked / Quarantined)

### 8.2 Internal Loopback APIs
- **Anime SDK Sidecar**:
  - Address: `http://127.0.0.1:4173`.
  - Endpoints:
    - `GET /search?q=<query>&provider=<provider>`
    - `GET /content?mediaId=<id>&provider=<provider>`
    - `GET /stream?unitId=<epId>&provider=<provider>&language=<sub|dub>`
    - `GET /meta/stream?provider=anilist&id=anilist:<id>&episode=<ep>&contentProvider=<provider>&language=<lang>`
    - `GET /proxy?url=<targetUrl>`: Proxies video chunks while rewriting headers to `video/MP2T`.

### 8.3 Network Error Handling & Fallbacks
- In `tmdb.ts`: Deduplicated in-flight queries; network errors fail gracefully to `src/services/mockData.ts`.
- In `AnimeRepository.ts`: 8,000ms `AbortController` timeout; fails gracefully to `OFFLINE_FALLBACK_ANIME`.
- In `StreamingManager.ts`: Providers failing resolution receive an exponential failure count and a 5-minute transient health penalty cooldown. If a provider fails 5 times or is parked, it is excluded from the cascading fallback chain.

---

## 9. LOCAL STORAGE & PERSISTENCE

### 9.1 Storage Mechanisms Summary
| Storage Type | Mechanism | Location | Managed By | Contents |
| :--- | :--- | :--- | :--- | :--- |
| **Webview Storage** | `localStorage` | WebView2 Profile | `storage.ts` | Watchlist, watched history, progress, preferences, layout, anime cache |
| **Encrypted Vault** | Windows Keyring | Windows Credential Manager | `credentials.ts` / Rust `keyring` | TMDB API Key (`SERVICE_NAME: "RoninPLEX_TMDB"`, `USER_NAME: "api_key"`) |
| **Disk Files** | Plain JSON / Text | `%LOCALAPPDATA%\RoninPLEX` | `download.rs`, `lib.rs` | `downloads.json`, `download_settings.json`, `playback_runtime.log` |
| **Media Files** | Binary video files | `%USERPROFILE%\Videos\RoninPLEX` | `download.rs` | Downloaded `.mp4`, `.mkv`, `.webm` videos |

### 9.2 Complete Schema of `localStorage` Keys
- **`roninplex_watchlist`**: JSON array of `WatchlistItem`.
- **`roninplex_watched`**: JSON array of `WatchedItem`.
- **`roninplex_playback_progress`**: JSON array of `PlaybackProgress`.
- **`roninplex_preferences`**: JSON object matching `UserPreferences`.
- **`roninplex_home_layout`**: JSON array of `HomeSectionItem`.
- **`roninplex_streaming_provider_config`**: JSON provider priority/toggle map.
- **`roninplex_active_streaming_provider_id`**: String representing active provider.
- **`ronin_anime_cache_<hash>`**: JSON object `{ data: T, expiresAt: number }`.
- **`roninplex_tmdb_api_key`**: Deprecated legacy key (migrated to Windows Keyring).

### 9.3 Existing Persistence Abstraction
`StorageService` (`src/services/storage.ts`) encapsulates all reads and writes:
- Validates JSON parse safety with fallback defaults.
- Records persistence faults into `diagnostics`.
- Dispatches window events (`roninplex_storage_change`, `roninplex_preferences_change`, `roninplex_home_layout_change`) so multiple components update reactively without polling.
- Migrates legacy `cinepulse_*` keys from earlier project iterations automatically on initialization.

---

## 10. NAVIGATION & UI INTEGRATION

### 10.1 Navigation Architecture
- Uses **React Router DOM v7** with **`HashRouter`**.
- Native navigation guard in `src-tauri/src/lib.rs` intercepts top-level WebView navigation, strictly blocking external redirects and confining the webview to `tauri://` and `localhost`.

### 10.2 Complete Route Table
| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/` | `Home` | Master dashboard, continue watching shelf, trending, recommendations |
| `/movies` | `Movies` | Movies catalog (popular, top-rated, upcoming, now playing) |
| `/tv` | `TvShows` | TV shows catalog (popular, top-rated, airing today) |
| `/anime` | `Anime` | Anime Dojo (simulcasts, trending, upcoming episodes, top rated) |
| `/discover` | `Discover` | Advanced catalog filtering (genres, year, rating, sort order) |
| `/decision` | `DecisionHelper` | Interactive companion ("Ronin") conversational recommendations |
| `/search` | `Search` | Universal multi-media search with debouncing and type filters |
| `/movie/:id` | `MovieDetails` | Detailed movie page, credits, trailers, watch providers, play |
| `/tv/:id` | `TvDetails` | Detailed TV page, seasons, episode picker, play |
| `/anime/:id` | `AnimeDetails` | Detailed anime page, character studios, relations, episodes |
| `/watch/movie/:id` | `Watch` | Fullscreen playback trigger for movies |
| `/watch/tv/:id/:season/:episode` | `Watch` | Fullscreen playback trigger for TV episodes |
| `/watch/anime/:id/:episode` | `Watch` | Fullscreen playback trigger for anime episodes |
| `/watchlist` | `Watchlist` | User vault: My List, In-Progress, Watched History, Affinities |
| `/settings` | `Settings` | Playback settings, appearance, home layout, data cleanup, API keys |
| `/pip` | `PiPWindowApp` | Standalone stripped-down player for secondary PiP window |
| `*` | `NotFound` | Graceful fallback route |

### 10.3 UI Touchpoints for Ronin Core
Where a future Ronin AI subsystem can naturally surface:
1. **Decision Helper (`src/pages/DecisionHelper.tsx`)**: Already designed as a full-page conversational AI chat interface. Currently calls `aiService.getRoninResponse()`.
2. **Tonight's Decision Picker (`src/components/decision/TonightPicker.tsx`)**: Modal launched from the Home page hero banner. Calls `recommendation.pickTonight()`.
3. **Ronin Avatar (`src/components/ronin/RoninAvatar.tsx`)**: Reactive visual companion with states (`idle`, `thinking`, `talking`, `happy`, `curious`, `recommending`, `sword-practice`, `celebrating`). Can be placed anywhere in the application (sidebar, header, floating dock).
4. **Hero Banner & Shelves (`src/pages/Home.tsx`)**: "Ronin AI Picks" and personalized Hero recommendation reasons (`"Matches your favorite genres..."`).
5. **Command Palette / Floating Overlay**: Persistent host in `App.tsx` could easily inject a global modal or drawer that calls Ronin Core without disrupting router navigation.

---

## 11. EXISTING AI / ML AUDIT

| Capability | Current Status in Codebase | Implementation Details |
| :--- | :--- | :--- |
| **Local LLM Runtime** | **NONE** | No llama.cpp, Ollama, ONNX Runtime, WebLLM, Transformers.js, or PyTorch. |
| **Vector Embeddings** | **NONE** | No embedding vectors, no vector database, no similarity indexing. |
| **Semantic Search** | **NONE** | Search relies solely on string matching (TMDB and AniList substring queries). |
| **Natural Language Processing** | **NONE** | Input processing in `AIService.ts` is basic regex (`replace`, `includes`). |
| **Voice / Speech-to-Text** | **NONE** | No Web Speech API, Whisper, or audio processing code exists. |
| **Recommendation System** | **RULE-BASED** | `recommendation.ts` uses mathematical weighted scoring based on genre matches and ratings. |
| **Chatbot / Conversational** | **RULE-BASED** | `AIService.ts` is a deterministic keyword router that wraps TMDB queries in poetic samurai dialogue. |

---

## 12. CONFIGURATION & SECRETS

### 12.1 Environment Variables
- **`VITE_TMDB_API_KEY`**: Defined in `.env.example` / `.env.local`. Used by `src/services/credentials.ts` only as a developer fallback if no user key is configured in the Windows Keyring.
- **`PORT`**: Set to `"4173"` in `src-tauri/src/lib.rs` when spawning the sidecar.
- **`LOCALAPPDATA`**: OS environment variable read by Rust to resolve `%LOCALAPPDATA%\RoninPLEX`.
- **`USERPROFILE`**: OS environment variable read by Rust to resolve `%USERPROFILE%\Videos\RoninPLEX`.

### 12.2 Secrets & Credential Storage
- **No secrets are hardcoded or committed to git**: `.gitignore` excludes `.env`, `.env.local`, `.env.*.local`.
- **Windows Keyring Storage**: User-entered TMDB API keys are written to the OS secure vault via Rust `keyring::Entry("RoninPLEX_TMDB", "api_key")`. The web frontend accesses this via Tauri commands `get_tmdb_credential`, `store_tmdb_credential`, `remove_tmdb_credential`.

---

## 13. PLATFORM CONSTRAINTS

1. **Operating System: Windows Only**:
   - The application is engineered, packaged, and tested specifically for **Windows 10 and 11 (64-bit)**.
   - Relies on `%LOCALAPPDATA%`, `%USERPROFILE%`, Windows Credential Manager (`keyring`), and Windows WebView2.
   - **Android / iOS / macOS / Linux**: There is **no Android or mobile configuration** in the repository. No Android SDK plugins or gradle files exist.
2. **WebView2 Capabilities & Limits**:
   - Runs modern Chromium; supports WebAssembly (WASM), Web Workers, and WebGPU (subject to GPU hardware and driver flags).
   - Same-Origin Policy (SOP) restricts iframe inspection; embed providers cannot be introspected for direct video element access.
3. **Sidecar Process Constraints**:
   - Sidecar binary `anime-server-x86_64-pc-windows-msvc.exe` is an external Node.js executable managed via Tauri process lifecycle.
   - If sidecar crashes, it leaves port 4173 unresponsive until restarted.
   - Tauri cleanly kills the child process on application exit (`kill_sidecar(&app)`).
4. **Hardware & Resource Envelope**:
   - Current application idle memory is ~50 MB to 80 MB.
   - Running local AI models will directly compete with WebView2 rendering and HLS video decoding for CPU cycles and GPU VRAM.

---

## 14. REUSABLE COMPONENTS

| Component | Location | What It Does | Can Ronin Core Reuse It? | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`storage`** | `src/services/storage.ts` | Manages watch history, continue watching, watchlist, and preferences. | **YES (High Value)** | Primary source of truth for user profile and history signals needed by Ronin Core. |
| **`recommendation`** | `src/services/recommendation.ts` | 100-point scoring engine, genre matcher, mood selector. | **YES (High Value)** | Ronin Core can use its scoring breakdown as a baseline feature vector or fallback heuristic. |
| **`tmdb`** | `src/services/tmdb.ts` | TMDB REST client with deduplicated requests and caching. | **YES (High Value)** | Ronin Core can use this to enrich candidates with full movie/TV metadata, cast, and overviews. |
| **`animeService`** | `src/services/anime/AnimeService.ts` | Unified anime metadata and stream provider facade. | **YES (High Value)** | Ronin Core can query AniList metadata, upcoming schedules, and relations. |
| **`normalizeMedia()`** | `src/utils/helpers.ts` | Normalizes Movie, TVShow, AnimeItem, and ScoredMediaItem into standard format. | **YES (High Value)** | Solves the data structure mismatch between TMDB and AniList for the AI model. |
| **`RoninAvatar`** | `src/components/ronin/RoninAvatar.tsx` | SVG animated companion avatar with 9 expressive states. | **YES (High Value)** | Perfect UI visualizer for Ronin Core agent states (thinking, talking, recommending, etc.). |
| **`usePlaybackSession`** | `src/components/player/usePlaybackSession.ts`| Tracks live media playback session time, duration, and state. | **YES** | Allows Ronin Core to understand what the user is currently watching in real-time. |
| **`diagnostics`** | `src/services/diagnostics.ts` | Structured event logging with automatic credential redaction. | **YES** | Ronin Core can log inference telemetry, latency, and reasoning traces safely. |
| **`DownloadResolver`**| `src/services/download/DownloadResolver.ts` | Validates URLs against SSRF and private IP ranges. | **YES** | Reusable for validating any external AI API endpoints or model download URLs. |
| **`AIService`** | `src/services/ai/AIService.ts` | Existing scripted pseudo-AI conversational turn router. | **REPLACE / REFURBISH** | This is the exact placeholder interface that Ronin Core is meant to replace or power. |
| **`VideoPlayer`** | `src/components/player/VideoPlayer.tsx` | Core media player for movies and TV shows. | **NO (Consume Only)** | Ronin Core should trigger playback via `usePlayback().play()`, not modify the player. |
| **`StreamingManager`**| `src/services/streaming/StreamingManager.ts` | Multi-provider streaming resolution pipeline. | **NO (Consume Only)** | Playback concern; decoupled from intelligence and recommendation. |

---

## 15. POTENTIAL ARCHITECTURAL CONFLICTS

When introducing RONIN CORE, the following specific conflicts must be prevented:

1. **Duplicate Databases / Split-Brain Persistence**:
   - *Conflict*: If Ronin Core introduces a new local database (e.g. SQLite, DuckDB, or a Vector DB) without synchronizing with `storage.ts`, user watchlist, likes, and watch history will diverge.
   - *Mitigation*: Ronin Core must either ingest `storage.ts` data reactively via event listeners (`roninplex_storage_change`) or serve as the underlying storage engine that `storage.ts` wraps.
2. **Media ID & Schema Divergence**:
   - *Conflict*: TMDB uses numeric IDs (`number`), while Anime uses string AniList IDs (`string`). If Ronin Core creates a vector index using raw IDs without namespacing, an anime with ID `550` would collide with TMDB Movie `550` (Fight Club).
   - *Mitigation*: All vector embeddings and knowledge graph entries in Ronin Core MUST use composite identifiers: `"movie:550"`, `"tv:1396"`, `"anime:1429"`.
3. **Main Thread Starvation (WebView2 Stutter)**:
   - *Conflict*: RoninPLEX relies on GSAP 60fps animations, Three.js 3D canvas rendering, and HLS video decoding. Running local model inference (such as WebAssembly LLMs or embedding generation) on the WebView2 main thread will cause dropped video frames and unresponsive UI.
   - *Mitigation*: Any local AI inference must run either in a **Web Worker**, a **native Rust background task** via Tauri IPC, or an **isolated local sidecar process**.
4. **Memory Footprint & OOM on Low-End Windows PCs**:
   - *Conflict*: Tauri apps are lightweight (~60 MB RAM). Loading a multi-gigabyte quantized LLM into system RAM could cause memory pressure or crashes on 8 GB RAM machines.
   - *Mitigation*: Ronin Core needs clear model tiering (e.g., small quantized embedding models like All-MiniLM-L6-v2 / BGE-micro under 50 MB, optional small SLMs like SmolLM2-135M / Qwen-0.5B, or modular external endpoints).
5. **State-Management Desynchronization**:
   - *Conflict*: If Ronin Core updates recommendations asynchronously in the background while `Home.tsx` or `DecisionHelper.tsx` are rendering without a clean event or context subscription, stale state or UI flickering will occur.
   - *Mitigation*: Expose Ronin Core state through a dedicated React Context (`RoninCoreContext`) or custom window events (`ronin_core_state_change`).

---

## 16. RECOMMENDED INTEGRATION BOUNDARY

Based strictly on the existing codebase architecture, the optimal integration boundary for RONIN CORE is at the **Service & Host Abstraction Layer**, leaving the UI presentation decoupled:

```
+-------------------------------------------------------------------------+
|                        PRESENTATION LAYER (UI)                          |
|  [DecisionHelper.tsx]  [Home.tsx Hero]  [TonightPicker.tsx]  [Avatar]   |
+-------------------------------------------------------------------------+
                                     │
                        Calls React Hook / Service
                                     ▼
+-------------------------------------------------------------------------+
|                        RONIN CORE CLIENT FACADE                         |
|                       (src/services/roninCore.ts)                       |
|   - Replaces or wraps AIService.ts and recommendation.ts                |
|   - Provides uniform async API: chat(), recommend(), semanticSearch()   |
|   - Normalizes inputs using normalizeMedia()                            |
|   - Subscribes to storage.ts for user history & preference signals      |
+-------------------------------------------------------------------------+
                                     │
                        IPC or Loopback Communication
                                     ▼
+-------------------------------------------------------------------------+
|                        RONIN CORE ENGINE HOST                           |
|                      (Isolated Execution Tier)                          |
|                                                                         |
|  Option A: Tauri Rust Native Engine (via src-tauri/src/ronin_core.rs)   |
|     - Fast, zero-HTTP overhead, runs on Tokio background thread pool    |
|     - Direct access to disk, SQLite/VectorDB, and ONNX Runtime          |
|                                                                         |
|  Option B: Local Background Sidecar or Web Worker                       |
|     - Runs out-of-process, zero impact on WebView2 UI rendering         |
+-------------------------------------------------------------------------+
```

### Key Principles for Integration Boundary:
1. **Facade Swap**: Replace `aiService` in `src/services/ai/AIService.ts` with `roninCoreService` that maintains the existing public methods (`getRoninResponse()`, `generateRoninDescription()`, `resetSession()`) so existing UI components (`DecisionHelper.tsx`, `RoninAvatar.tsx`) work without code rewrites.
2. **Metadata Enrichment**: Let Ronin Core consume `tmdb.ts` and `animeService.ts` for metadata resolution rather than re-implementing TMDB and AniList network clients.
3. **User Profile Ingestion**: Ronin Core should read user preferences (`favoriteGenreIds`, `favoriteActors`, etc.) and interaction history (`watched`, `liked`, `disliked`, `watchlist`) directly from `storage.ts`.
4. **Playback Non-Interference**: Ronin Core should only trigger media playback through the existing `usePlayback().play(id, type, season, episode)` mechanism, preserving persistent player and PiP integrity.

---

## 17. IMPORTANT FILES FOR ARCHITECTURE PLANNING

If the entire repository cannot be shared with an AI architect, providing the following **16 core files** will provide an exhaustive technical picture of RoninPLEX:

1. **`package.json`**: Root dependencies, scripts, and runtime packages.
2. **`src-tauri/tauri.conf.json`**: Desktop configuration, window properties, sidecar binary setup.
3. **`src-tauri/src/lib.rs`**: Tauri host lifecycle, sidecar process manager, credential commands.
4. **`src-tauri/src/download.rs`**: Native Rust multi-threaded download manager and persistence.
5. **`src/types/tmdb.ts`**: Western movie and TV domain data contracts.
6. **`src/services/anime/AnimeTypes.ts`**: Normalized anime domain contracts.
7. **`src/types/user.ts`**: User preferences, watch history, watchlist, and progress contracts.
8. **`src/services/storage.ts`**: Local storage persistence implementation and schema keys.
9. **`src/services/recommendation.ts`**: Existing mathematical scoring engine and tonight picker.
10. **`src/services/ai/AIService.ts`**: Existing heuristic chatbot service and query router.
11. **`src/services/streaming/StreamingManager.ts`**: Multi-provider fallback and stream resolution pipeline.
12. **`src/context/PlaybackContext.tsx`**: Authoritative playback state machine and player host controller.
13. **`src/components/player/PersistentPlayerHost.tsx`**: Multi-mode player host (Full, PiP, Docked).
14. **`src/pages/DecisionHelper.tsx`**: Current conversational UI for the Ronin assistant.
15. **`src/components/ronin/RoninAvatar.tsx`**: Reactive SVG avatar state machine.
16. **`src/utils/helpers.ts`**: `normalizeMedia()` adapter and image/trailer helpers.

---

## 18. FACTUAL CONFIDENCE AUDIT

| Topic / Area | Status | Notes |
| :--- | :--- | :--- |
| Application Framework & Stack | **VERIFIED** | React 19, Tauri 2, Vite 6, Tailwind, Hls.js verified directly from package.json and Cargo.toml. |
| Streaming Providers & Fallback | **VERIFIED** | All 9 providers, health penalties, and StreamingManager verified in code. |
| Anime Isolation Architecture | **VERIFIED** | AnimeTypes.ts and AnimeRepository.ts confirm complete architectural separation from TMDB. |
| Media ID Formats | **VERIFIED** | TMDB numeric vs Anime string IDs verified across types and helpers. |
| Persistence & Storage Schemas | **VERIFIED** | LocalStorage keys and serialization verified in storage.ts; JSON files in download.rs. |
| AI / ML Implementation | **VERIFIED** | Confirmed 100% absence of neural/vector models; AIService.ts is rule-based. |
| PiP Implementation | **VERIFIED** | Multi-window secondary Tauri WebviewWindow + BroadcastChannel verified in pip.ts. |
| Sidecar Architecture | **VERIFIED** | build-sidecar.cjs and backend/server.js verified on port 4173. |
| Android / Mobile Support | **NOT FOUND** | No Android/iOS source, config, or build scripts exist in the repository. |
| External Vector Database | **NOT FOUND** | No vector storage or indexing libraries exist in the repository. |
| User Authentication / Cloud Sync | **NOT FOUND** | No remote user accounts, Supabase, Firebase, or cloud synchronization exist (local-first design). |

---

RONIN CORE ARCHITECTURE ANALYSIS COMPLETE
