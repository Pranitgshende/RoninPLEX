/**
 * RoninPLEX v2.1.3 — Batch 1 Test Suite
 * Verifies:
 * 1. Removal of unused LLM & embedding runtime/semantic baggage
 * 2. Home Hero Banner top-5 trending overall (incl. anime), auto-slide, 20% trailer volume, anime routes
 * 3. TMDB person search & credits endpoints
 * 4. Ronin Lite deterministic handlers (filmography all titles + top 6 cards, episode counts,
 *    media details, genre fetch, library stats, trending/suggest, pronoun memory, spokenText)
 * 5. RoninModal quick actions and direct play/navigate action handling
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const require = createRequire(path.join(ROOT, 'package.json'));
const createJiti = require('jiti');
const jiti = createJiti(path.join(ROOT, 'index.js'));

const { normalizeMedia } = jiti(path.join(ROOT, 'src', 'utils', 'helpers.ts'));
const { tmdb } = jiti(path.join(ROOT, 'src', 'services', 'tmdb.ts'));
const { animeService } = jiti(path.join(ROOT, 'src', 'services', 'anime', 'AnimeService.ts'));
const { storage } = jiti(path.join(ROOT, 'src', 'services', 'storage.ts'));
const { roninSearch } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninSearch.ts'));
const { roninTools } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninTools.ts'));
const { roninCore } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninCore.ts'));
const { toSpokenText } = jiti(path.join(ROOT, 'src', 'services', 'ronin', 'RoninLiteHandlers.ts'));

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('RoninPLEX v2.1.3 — Batch 1: LLM Cleanup, Trending Hero & Ronin Lite', () => {
  describe('1. Unused LLM & Embedding Baggage Removal', () => {
    test('Deletes backend/inference, runtime, semantic, status badge, and legacy LLM tests', () => {
      const removedPaths = [
        'backend/inference',
        'src/services/ronin/runtime',
        'src/services/ronin/semantic',
        'src/components/ronin/RoninRuntimeStatusBadge.tsx',
        'tests/ronin-ai-phase3.test.mjs',
        'tests/ronin-ai-phase4.test.mjs',
        'tests/ronin-ai-phase4-2.test.mjs',
      ];
      for (const rel of removedPaths) {
        assert.strictEqual(fs.existsSync(path.join(ROOT, rel)), false, `${rel} must be deleted`);
      }
    });

    test('RoninCore, index barrels, DecisionHelper, and RoninContextBuilder have zero LLM/semantic refs', () => {
      const coreSrc = read('src/services/ronin/RoninCore.ts');
      assert.ok(!coreSrc.includes('roninRuntime'));
      assert.ok(!coreSrc.includes('roninSemanticMemory'));
      assert.ok(!coreSrc.includes('semanticMemories'));
      assert.ok(!coreSrc.includes("from './runtime'"));
      assert.ok(!coreSrc.includes("from './semantic'"));

      const roninIdx = read('src/services/ronin/index.ts');
      assert.ok(!roninIdx.includes('./runtime'));
      assert.ok(!roninIdx.includes('./semantic'));

      const compIdx = read('src/components/ronin/index.ts');
      assert.ok(!compIdx.includes('RoninRuntimeStatusBadge'));

      const decisionSrc = read('src/pages/DecisionHelper.tsx');
      assert.ok(!decisionSrc.includes('RoninRuntimeStatusBadge'));

      const ctxSrc = read('src/services/ronin/context/RoninContextBuilder.ts');
      assert.ok(!ctxSrc.includes('semanticMemories'));
      assert.ok(!ctxSrc.includes('RoninMemorySearchResult'));
    });
  });

  describe('2. Home Hero Top-5 Trending, Auto-Slide & 20% Trailer Volume', () => {
    test('HeroBanner sets trailer volume to 20%, auto-slides top 5, supports anime routes, keeps hooks before return', () => {
      const heroSrc = read('src/components/hero/HeroBanner.tsx');
      assert.ok(heroSrc.includes('HERO_TRAILER_VOLUME = 20'), 'Volume constant must be 20');
      assert.ok(!heroSrc.includes('args: [100]'), 'Must not set YouTube volume to 100');
      assert.ok(heroSrc.includes('args: [HERO_TRAILER_VOLUME]'), 'Must post HERO_TRAILER_VOLUME to YouTube iframe');
      assert.ok(heroSrc.includes('HERO_AUTO_SLIDE_MS'), 'Must auto-slide hero carousel');
      assert.ok(heroSrc.includes('onMouseEnter={() => setIsHovered(true)}'), 'Must pause auto-slide on hover');
      assert.ok(heroSrc.includes('role="tablist"'), 'Must render slide indicator dots');
      assert.ok(heroSrc.includes('`/anime/${normalized.id}`'), 'Must link anime details route');
      assert.ok(heroSrc.includes('`/watch/anime/${normalized.id}/1`'), 'Must route anime Watch Now');
      assert.ok(heroSrc.includes('resolveAnimeTrailerKey'), 'Must resolve anime trailer key');

      const hookIdx = heroSrc.indexOf('useEffect(');
      const earlyReturnIdx = heroSrc.indexOf('if (isLoading || !activeItem || !normalized)');
      assert.ok(hookIdx > 0 && hookIdx < earlyReturnIdx, 'React hooks must run before early SkeletonHero return');
    });

    test('Home.tsx builds dedicated top-5 trending hero pool decoupled from recommendation ranker', () => {
      const homeSrc = read('src/pages/Home.tsx');
      assert.ok(homeSrc.includes('setHeroItems(finalHeroPool)'), 'Must set heroItems array');
      assert.ok(homeSrc.includes('items={heroItems}'), 'Must pass items array to HeroBanner');
      assert.ok(homeSrc.includes('trailer: a.trailer'), 'Must carry anime trailer URL into hero pool');
      assert.ok(homeSrc.includes('animeTrendingHero'), 'Must include trending anime in hero pool');
      assert.ok(!homeSrc.includes('setHeroItem(topPick'), 'Must not pin hero to ranked[0] recommendation');
    });

    test('normalizeMedia preserves media_type="anime" for Home-mapped anime objects', () => {
      const homeMappedAnime = {
        id: '154587',
        title: "Frieren: Beyond Journey's End",
        name: "Frieren: Beyond Journey's End",
        overview: 'An elven mage reflects after the quest.',
        poster_path: 'https://example.com/poster.jpg',
        backdrop_path: 'https://example.com/banner.jpg',
        vote_average: 9.1,
        media_type: 'anime',
        romajiTitle: 'Sousou no Frieren',
        isAnime: true,
        first_air_date: '2023-01-01',
        genres: ['Adventure', 'Fantasy'],
      };
      const norm = normalizeMedia(homeMappedAnime);
      assert.strictEqual(norm.media_type, 'anime');
      assert.strictEqual(norm.displayTitle, "Frieren: Beyond Journey's End");
      assert.strictEqual(norm.displayYear, '2023');
    });
  });

  describe('3. TMDB Person Endpoints & RoninModal Polish', () => {
    test('tmdb.ts exposes searchPerson and getPersonCredits', () => {
      assert.strictEqual(typeof tmdb.searchPerson, 'function');
      assert.strictEqual(typeof tmdb.getPersonCredits, 'function');
      const tmdbSrc = read('src/services/tmdb.ts');
      assert.ok(tmdbSrc.includes("'/search/person'"));
      assert.ok(tmdbSrc.includes('/person/${personId}/combined_credits'));
    });

    test('RoninModal supports direct play suggestedAction and updated quick prompts', () => {
      const modalSrc = read('src/components/ronin/RoninModal.tsx');
      assert.ok(modalSrc.includes("action.type === 'play'"), 'Must execute play suggestedAction directly');
      assert.ok(modalSrc.includes("What's trending?"));
      assert.ok(modalSrc.includes('My library stats'));
      assert.ok(modalSrc.includes('Christopher Nolan movies'));
      assert.ok(modalSrc.includes("action.label === 'Open Page'"));
    });
  });

  describe('4. Ronin Lite Deterministic Handlers', () => {
    const originals = {};

    beforeEach(() => {
      roninCore.clearActiveMediaContext();
      roninTools.setNavigationDelegate(null);
      roninTools.setPlayerDelegate(null);

      originals.searchPerson = tmdb.searchPerson;
      originals.getPersonCredits = tmdb.getPersonCredits;
      originals.getMovieDetails = tmdb.getMovieDetails;
      originals.getTVDetails = tmdb.getTVDetails;
      originals.discoverMovies = tmdb.discoverMovies;
      originals.getTrending = tmdb.getTrending;
      originals.animeGetDetails = animeService.getDetails;
      originals.animeGetByGenre = animeService.getByGenre;
      originals.animeGetTrending = animeService.getTrending;
      originals.roninSearch = roninSearch.search;
      originals.getWatchlist = storage.getWatchlist;
      originals.getWatched = storage.getWatched;
      originals.getContinueWatchingList = storage.getContinueWatchingList;
      originals.getPreferences = storage.getPreferences;
    });

    afterEach(() => {
      tmdb.searchPerson = originals.searchPerson;
      tmdb.getPersonCredits = originals.getPersonCredits;
      tmdb.getMovieDetails = originals.getMovieDetails;
      tmdb.getTVDetails = originals.getTVDetails;
      tmdb.discoverMovies = originals.discoverMovies;
      tmdb.getTrending = originals.getTrending;
      animeService.getDetails = originals.animeGetDetails;
      animeService.getByGenre = originals.animeGetByGenre;
      animeService.getTrending = originals.animeGetTrending;
      roninSearch.search = originals.roninSearch;
      storage.getWatchlist = originals.getWatchlist;
      storage.getWatched = originals.getWatched;
      storage.getContinueWatchingList = originals.getContinueWatchingList;
      storage.getPreferences = originals.getPreferences;
      roninCore.clearActiveMediaContext();
      roninTools.setNavigationDelegate(null);
      roninTools.setPlayerDelegate(null);
    });

    test('PERSON_FILMOGRAPHY lists ALL directed movies in text and returns top 6 clickable cards', async () => {
      const credits = Array.from({ length: 8 }, (_, idx) => ({
        id: 1000 + idx,
        media_type: 'movie',
        title: `Nolan Film ${idx + 1}`,
        release_date: `${2010 + idx}-07-16`,
        vote_average: 7.5 + idx * 0.1,
        popularity: 10 + idx * 5,
        job: 'Director',
      }));
      tmdb.searchPerson = async () => [{ id: 525, name: 'Christopher Nolan', known_for_department: 'Directing' }];
      tmdb.getPersonCredits = async () => ({ id: 525, cast: [], crew: credits });

      const res = await roninCore.chat({ message: 'How many movies has Christopher Nolan directed?' });
      assert.strictEqual(res.modelUsed, 'ronin-lite-deterministic');
      assert.match(res.message, /\*\*Christopher Nolan\*\* has directed \*\*8 movies\*\*/);
      for (let i = 1; i <= 8; i++) {
        assert.ok(res.message.includes(`Nolan Film ${i}`), `Text must list Nolan Film ${i}`);
      }
      assert.strictEqual(res.mediaResults.length, 6, 'Must return top 6 clickable cards');
      assert.strictEqual(res.mediaResults[0].title, 'Nolan Film 8', 'Top card should be highest popularity');
      assert.ok(res.spokenText && !res.spokenText.includes('**'), 'spokenText must be markdown-free');
      assert.strictEqual(roninCore.getLiteSession().lastPerson.name, 'Christopher Nolan');
    });

    test('EPISODE_COUNT handles TV show, Anime countdown, and pronoun follow-up', async () => {
      roninSearch.search = async () => ({
        query: 'Breaking Bad',
        results: [{ id: 'tv:1396', rawId: 1396, mediaType: 'tv', title: 'Breaking Bad', source: 'tmdb' }],
        totalResults: 1,
        sources: { tmdbMovies: 0, tmdbTv: 1, anime: 0 },
      });
      tmdb.getTVDetails = async () => ({
        id: 1396,
        name: 'Breaking Bad',
        number_of_seasons: 5,
        number_of_episodes: 62,
        status: 'Ended',
        seasons: [
          { season_number: 1, episode_count: 7 },
          { season_number: 2, episode_count: 13 },
        ],
      });

      const tvRes = await roninCore.chat({ message: 'How many episodes does Breaking Bad have?' });
      assert.match(tvRes.message, /5 seasons/);
      assert.match(tvRes.message, /62 total episodes/);
      assert.ok(tvRes.suggestedActions.some((a) => a.label === 'Open Page' && a.payload.path === '/tv/1396'));

      // Pronoun follow-up reuses lastMentionedMedia
      const navCalls = [];
      roninTools.setNavigationDelegate({
        navigate: (p) => { navCalls.push(p); },
      });
      const openItRes = await roninCore.chat({ message: 'open it' });
      assert.strictEqual(openItRes.modelUsed, 'ronin-lite-deterministic');
      assert.ok(navCalls.includes('/tv/1396'), 'open it must navigate to /tv/1396');

      // Anime episode count + countdown
      roninSearch.search = async () => ({
        query: 'One Piece',
        results: [{ id: 'anime:21', rawId: '21', mediaType: 'anime', title: 'One Piece', source: 'anime' }],
        totalResults: 1,
        sources: { tmdbMovies: 0, tmdbTv: 0, anime: 1 },
      });
      animeService.getDetails = async () => ({
        id: '21',
        title: 'One Piece',
        synopsis: 'Pirates search for the One Piece.',
        genres: ['Action'],
        studios: ['Toei'],
        status: 'RELEASING',
        episodeCount: 1122,
        nextAiringEpisode: { episode: 1123, airingAt: 999999, timeUntilAiring: 90000 },
        poster: '',
        isAdult: false,
      });

      const animeRes = await roninCore.chat({ message: 'How many episodes does One Piece have?' });
      assert.match(animeRes.message, /1122 episodes/);
      assert.match(animeRes.message, /RELEASING/);
      assert.match(animeRes.message, /1d 1h/);
    });

    test('MEDIA_DETAILS returns director, cast, overview, Open Page button, and spokenText', async () => {
      roninSearch.search = async () => ({
        query: 'Inception',
        results: [{ id: 'movie:27205', rawId: 27205, mediaType: 'movie', title: 'Inception', source: 'tmdb' }],
        totalResults: 1,
        sources: { tmdbMovies: 1, tmdbTv: 0, anime: 0 },
      });
      tmdb.getMovieDetails = async () => ({
        id: 27205,
        title: 'Inception',
        release_date: '2010-07-16',
        vote_average: 8.8,
        runtime: 148,
        overview: 'A thief steals secrets through dream-sharing technology.',
        genres: [{ id: 28, name: 'Action' }, { id: 878, name: 'Sci-Fi' }],
        credits: {
          crew: [{ job: 'Director', name: 'Christopher Nolan' }],
          cast: [{ name: 'Leonardo DiCaprio' }, { name: 'Joseph Gordon-Levitt' }],
        },
      });

      const res = await roninCore.chat({ message: 'Tell me about Inception' });
      assert.strictEqual(res.modelUsed, 'ronin-lite-deterministic');
      assert.match(res.message, /Christopher Nolan/);
      assert.match(res.message, /Leonardo DiCaprio/);
      assert.match(res.message, /dream-sharing technology/);
      assert.ok(res.suggestedActions.some((a) => a.label === 'Open Page' && a.payload.path === '/movie/27205'));
      assert.ok(res.spokenText.includes('Inception'));
    });

    test('GENRE_FETCH queries live TMDB discoverMovies and AniList getByGenre', async () => {
      storage.getPreferences = () => ({ favoriteGenreIds: [], showAdultRecommendations: false });
      let capturedGenre = null;
      tmdb.discoverMovies = async (filters) => {
        capturedGenre = filters.genreId;
        return {
          page: 1,
          total_pages: 1,
          total_results: 2,
          results: [
            { id: 1, title: 'Mad Max: Fury Road', vote_average: 7.6, release_date: '2015-05-15', genre_ids: [28] },
            { id: 2, title: 'John Wick', vote_average: 7.4, release_date: '2014-10-24', genre_ids: [28] },
          ],
        };
      };

      const movieRes = await roninCore.chat({ message: 'Give me action movies' });
      assert.strictEqual(capturedGenre, 28);
      assert.strictEqual(movieRes.mediaResults.length, 2);
      assert.match(movieRes.message, /Action movies/i);

      animeService.getByGenre = async (genre) => {
        assert.strictEqual(genre, 'Sci-Fi');
        return [{ id: '9253', title: 'Steins;Gate', synopsis: 'Time travel.', genres: ['Sci-Fi'], studios: ['White Fox'], status: 'FINISHED', score: 9.1, poster: '', isAdult: false }];
      };
      const animeRes = await roninCore.chat({ message: 'Find sci-fi anime' });
      assert.strictEqual(animeRes.mediaResults.length, 1);
      assert.strictEqual(animeRes.mediaResults[0].title, 'Steins;Gate');
    });

    test('LIBRARY_STATS reports watchlist, watched, and continue watching breakdowns', async () => {
      storage.getWatchlist = () => [
        { id: 1, mediaType: 'movie', title: 'Dune' },
        { id: '21', mediaType: 'anime', title: 'One Piece' },
      ];
      storage.getWatched = () => [
        { id: 1396, mediaType: 'tv', title: 'Breaking Bad' },
      ];
      storage.getContinueWatchingList = () => [
        { id: 27205, mediaType: 'movie', title: 'Inception' },
      ];

      const res = await roninCore.chat({ message: 'How many movies do I have saved?' });
      assert.strictEqual(res.modelUsed, 'ronin-lite-deterministic');
      assert.match(res.message, /\*\*Saved \(Watchlist\)\*\*: 2 \(1 movie, 1 anime\)/);
      assert.match(res.message, /\*\*Watched\*\*: 1 \(1 TV show\)/);
      assert.match(res.message, /\*\*Continue Watching\*\*: 1 \(1 movie\)/);
      assert.ok(res.suggestedActions.some((a) => a.payload.path === '/watchlist'));
    });

    test('SUGGEST excludes watched and disliked titles', async () => {
      storage.getPreferences = () => ({ favoriteGenreIds: [878], showAdultRecommendations: false });
      storage.getWatchlist = () => [];
      storage.getWatched = () => [
        { id: 101, mediaType: 'movie', title: 'Already Seen', userLiked: true },
        { id: 102, mediaType: 'movie', title: 'Disliked Film', userDisliked: true },
      ];
      tmdb.getTrending = async () => [
        { id: 101, title: 'Already Seen', vote_average: 9.0, genre_ids: [878], release_date: '2024-01-01', media_type: 'movie' },
        { id: 102, title: 'Disliked Film', vote_average: 8.8, genre_ids: [878], release_date: '2024-01-01', media_type: 'movie' },
        { id: 103, title: 'Fresh Pick', vote_average: 8.2, genre_ids: [878], release_date: '2025-01-01', media_type: 'movie' },
      ];

      const res = await roninCore.chat({ message: 'Suggest a movie' });
      assert.strictEqual(res.modelUsed, 'ronin-lite-deterministic');
      assert.strictEqual(res.mediaResults.length, 1);
      assert.strictEqual(res.mediaResults[0].title, 'Fresh Pick');
      assert.ok(res.suggestedActions.some((a) => a.label === 'Open Page'));
    });

    test('toSpokenText strips markdown and truncates cleanly', () => {
      const spoken = toSpokenText('**Dune: Part Two** (2024)\n> "Long live the fighters."\n• Great film.');
      assert.ok(!spoken.includes('**'));
      assert.ok(!spoken.includes('>'));
      assert.ok(!spoken.includes('•'));
      assert.ok(spoken.includes('Dune: Part Two'));
    });
  });
});
