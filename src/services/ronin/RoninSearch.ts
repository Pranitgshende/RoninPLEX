/**
 * RONIN CORE v1.1.0 — Ronin Search
 * Cross-provider search orchestrator with deterministic multi-signal ranking,
 * natural-language query analysis, and memory affinity.
 */

import { tmdb } from '../tmdb';
import { animeService } from '../anime/AnimeService';
import { Movie, TVShow } from '../../types/tmdb';
import { AnimeItem } from '../anime/AnimeTypes';
import {
  RoninMediaRef,
  RoninSearchQuery,
  RoninSearchRequest,
  RoninSearchResponse,
  toRoninMediaId,
} from './RoninTypes';
import { parseSearchQuery } from './RoninIntent';
import { roninMemory } from './RoninMemory';

export function movieToRoninMediaRef(movie: Movie): RoninMediaRef {
  const releaseYear = movie.release_date ? movie.release_date.split('-')[0] : '';
  const genreNames = movie.genres ? movie.genres.map(g => g.name.toLowerCase()) : [];

  return {
    id: toRoninMediaId('movie', movie.id),
    rawId: movie.id,
    mediaType: 'movie',
    title: movie.title,
    originalTitle: movie.original_title,
    overview: movie.overview,
    posterPath: movie.poster_path,
    backdropPath: movie.backdrop_path,
    rating: movie.vote_average,
    voteCount: movie.vote_count,
    releaseDate: movie.release_date,
    releaseYear,
    genreIds: movie.genre_ids || (movie.genres ? movie.genres.map(g => g.id) : []),
    genres: genreNames,
    isAdult: movie.adult,
    source: 'tmdb',
    runtimeMinutes: movie.runtime,
    rawItem: movie,
    metadata: {
      popularity: movie.popularity,
      originalLanguage: movie.original_language,
      runtime: movie.runtime,
    },
  };
}

export function tvToRoninMediaRef(tv: TVShow): RoninMediaRef {
  const releaseYear = tv.first_air_date ? tv.first_air_date.split('-')[0] : '';
  const genreNames = tv.genres ? tv.genres.map(g => g.name.toLowerCase()) : [];

  return {
    id: toRoninMediaId('tv', tv.id),
    rawId: tv.id,
    mediaType: 'tv',
    title: tv.name,
    originalTitle: tv.original_name,
    overview: tv.overview,
    posterPath: tv.poster_path,
    backdropPath: tv.backdrop_path,
    rating: tv.vote_average,
    voteCount: tv.vote_count,
    releaseDate: tv.first_air_date,
    releaseYear,
    genreIds: tv.genre_ids || (tv.genres ? tv.genres.map(g => g.id) : []),
    genres: genreNames,
    isAdult: false,
    source: 'tmdb',
    runtimeMinutes: (tv as any).episode_run_time?.[0] || undefined,
    rawItem: tv,
    metadata: {
      popularity: tv.popularity,
      originalLanguage: tv.original_language,
      numberOfSeasons: tv.number_of_seasons,
      numberOfEpisodes: tv.number_of_episodes,
      runtime: (tv as any).episode_run_time?.[0],
    },
  };
}

export function animeToRoninMediaRef(anime: AnimeItem): RoninMediaRef {
  const genreNames = anime.genres ? anime.genres.map(g => g.toLowerCase()) : [];

  return {
    id: toRoninMediaId('anime', anime.id),
    rawId: anime.id,
    mediaType: 'anime',
    title: anime.title,
    originalTitle: anime.romajiTitle || anime.nativeTitle,
    overview: anime.synopsis,
    posterPath: anime.poster,
    backdropPath: anime.banner || anime.poster,
    rating: anime.score,
    voteCount: 500,
    releaseDate: anime.year ? `${anime.year}-01-01` : '',
    releaseYear: anime.year ? String(anime.year) : '',
    genres: genreNames,
    genreIds: [],
    isAdult: anime.isAdult,
    source: 'anime',
    runtimeMinutes: (anime as any).episodeDuration || undefined,
    rawItem: anime,
    metadata: {
      format: (anime as any).format,
      status: anime.status,
      episodes: (anime as any).episodes || anime.episodeCount,
      studios: anime.studios,
      season: anime.season,
      isAnime: true,
      runtime: (anime as any).episodeDuration,
    },
  };
}

function calculateLevenshteinSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  if (!a || !b) return 0.0;
  const la = a.length;
  const lb = b.length;
  const maxLen = Math.max(la, lb);
  if (maxLen === 0) return 1.0;

  const matrix: number[][] = [];
  for (let i = 0; i <= lb; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= la; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= lb; i++) {
    for (let j = 1; j <= la; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  const distance = matrix[lb][la];
  return Math.max(0, 1 - distance / maxLen);
}

function calculateTokenOverlap(a: string, b: string): number {
  const tokensA = new Set(a.split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.split(/\s+/).filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  return (2 * intersection) / (tokensA.size + tokensB.size);
}

/**
 * Deterministic title similarity computation using hybrid Levenshtein ratio
 * and token overlap coefficient.
 */
export function calculateTitleSimilarity(query: string, title: string): number {
  const q = (query || '').toLowerCase().trim();
  const t = (title || '').toLowerCase().trim();
  if (!q || !t) return 0.0;
  if (q === t) return 1.0;
  const lev = calculateLevenshteinSimilarity(q, t);
  const token = calculateTokenOverlap(q, t);
  return Math.max(lev, token);
}

export class RoninSearchService {
  /**
   * Deterministic multi-signal ranking for candidate media against search query & user memory.
   */
  public rankResults(
    items: RoninMediaRef[],
    sq: RoninSearchQuery,
    effectiveTarget: string
  ): RoninMediaRef[] {
    const memory = roninMemory.getSnapshot();
    const cleanTarget = effectiveTarget.toLowerCase().trim();

    const scored = items.map(item => {
      let score = 0;
      const reasons: string[] = [];
      const itemTitle = (item.title || '').toLowerCase().trim();
      const itemGenres = (item.genres || []).map(g => g.toLowerCase());

      // 1. Exact title match (+60)
      if (cleanTarget && itemTitle === cleanTarget) {
        score += 60;
        reasons.push('Exact title match');
      }
      // 2. Starts-with title match (+35)
      else if (cleanTarget && itemTitle.startsWith(cleanTarget)) {
        score += 35;
        reasons.push('Starts with search term');
      }
      // 3. Contains title match (+20)
      else if (cleanTarget && itemTitle.includes(cleanTarget)) {
        score += 20;
        reasons.push('Title contains search term');
      }
      // 4. Fuzzy title similarity (+15 to +25)
      else if (cleanTarget) {
        const similarity = calculateTitleSimilarity(cleanTarget, itemTitle);
        if (similarity >= 0.85) {
          score += 25;
          reasons.push(`High fuzzy title match (${Math.round(similarity * 100)}%)`);
        } else if (similarity >= 0.70) {
          score += 15;
          reasons.push(`Fuzzy title match (${Math.round(similarity * 100)}%)`);
        }
      }

      // 4. Media type alignment (+20)
      if (sq.mediaType && sq.mediaType !== 'all' && item.mediaType === sq.mediaType) {
        score += 20;
        reasons.push(`Matches requested media type (${sq.mediaType})`);
      }

      // 5. Positive genre matches (+15 per genre)
      if (sq.genres && sq.genres.length > 0) {
        let genreHits = 0;
        for (const reqGenre of sq.genres) {
          if (itemGenres.some(g => g.includes(reqGenre))) {
            score += 15;
            genreHits++;
          }
        }
        if (genreHits > 0) {
          reasons.push(`Matches ${genreHits} requested genre(s)`);
        }
      }

      // 6. Excluded genre penalty (-60 or rejection)
      if (sq.excludedGenres && sq.excludedGenres.length > 0) {
        for (const excl of sq.excludedGenres) {
          if (itemGenres.some(g => g.includes(excl))) {
            score -= 60;
            reasons.push(`Penalized for excluded genre: ${excl}`);
          }
        }
      }

      // 7. Year match (+15)
      if (sq.year && item.releaseYear === sq.year) {
        score += 15;
        reasons.push(`Released in ${sq.year}`);
      }

      // 8. Rating threshold compliance
      if (sq.minimumRating !== undefined) {
        const itemRating = item.rating || 0;
        if (itemRating >= sq.minimumRating) {
          score += 15;
          reasons.push(`Rating ${itemRating.toFixed(1)} meets minimum ${sq.minimumRating}`);
        } else {
          score -= 40;
          reasons.push(`Rating ${itemRating.toFixed(1)} below requested ${sq.minimumRating}`);
        }
      }
      if (sq.maximumRating !== undefined) {
        const itemRating = item.rating || 0;
        if (itemRating <= sq.maximumRating) {
          score += 10;
        } else {
          score -= 40;
          reasons.push(`Rating ${itemRating.toFixed(1)} exceeds maximum ${sq.maximumRating}`);
        }
      }

      // 9. Base quality rating signal (up to +10)
      const rawRating = item.rating || 0;
      if (rawRating > 0) {
        const qualityWeight = Math.round((rawRating / 10) * 10);
        score += qualityWeight;
        if (rawRating >= 8.0) {
          reasons.push(`Critically acclaimed (${rawRating.toFixed(1)}/10)`);
        }
      }

      // 10. Memory affinities
      // Disliked item penalty
      if (memory.dislikedMediaIds.includes(item.id)) {
        score -= 50;
        reasons.push('Previously marked as not interested');
      }

      // Already watched mild adjustment
      if (memory.watchedNamespacedIds.includes(item.id)) {
        score -= 10;
        reasons.push('Already in your watched history');
      }

      // Broad query with user anime preference
      if (
        (!cleanTarget || cleanTarget.length <= 2) &&
        item.mediaType === 'anime' &&
        memory.watched.some(w => (w.mediaType as string) === 'anime')
      ) {
        score += 5;
        reasons.push('Aligned with your anime viewing habits');
      }

      return {
        ...item,
        score,
        rankingDetails: {
          score,
          reasons,
        },
      };
    });

    // Sort descending by calculated score
    return scored.sort((a, b) => (b.score || 0) - (a.score || 0));
  }

  /**
   * Executes a cross-provider search according to the specified request.
   */
  public async search(req: RoninSearchRequest): Promise<RoninSearchResponse> {
    const rawInput = (req.query || req.searchQuery?.rawQuery || '').trim();
    if (!rawInput && !req.searchQuery) {
      return {
        query: '',
        results: [],
        totalResults: 0,
        sources: { tmdbMovies: 0, tmdbTv: 0, anime: 0 },
      };
    }

    // Resolve or parse structured search query
    const sq: RoninSearchQuery = req.searchQuery || parseSearchQuery(rawInput);
    const effectiveText = sq.text || sq.normalizedQuery || rawInput;
    const mediaType = req.mediaType || sq.mediaType || 'all';
    const limit = req.limit && req.limit > 0 ? req.limit : 40;
    const allowAdult = Boolean(req.allowAdult);

    let movies: RoninMediaRef[] = [];
    let tvShows: RoninMediaRef[] = [];
    let animeList: RoninMediaRef[] = [];

    // Parallel execution with error boundaries via Promise.allSettled
    const tasks: Promise<void>[] = [];

    if (mediaType === 'all' || mediaType === 'movie') {
      tasks.push(
        (async () => {
          try {
            if (effectiveText.length > 0) {
              const res = await tmdb.searchMovies(effectiveText, 1);
              if (res && res.results && res.results.length > 0) {
                movies = res.results.map(movieToRoninMediaRef);
              } else if (sq.genres && sq.genres.length > 0) {
                const popRes = await tmdb.getPopularMovies(1);
                if (popRes && popRes.results) {
                  movies = popRes.results.map(movieToRoninMediaRef);
                }
              }
            } else {
              const res = await tmdb.getPopularMovies(1);
              if (res && res.results) {
                movies = res.results.map(movieToRoninMediaRef);
              }
            }
          } catch (err) {
            console.warn('[RoninSearch] Movie search failed gracefully:', err);
          }
        })()
      );
    }

    if (mediaType === 'all' || mediaType === 'tv') {
      tasks.push(
        (async () => {
          try {
            if (effectiveText.length > 0) {
              const res = await tmdb.searchTV(effectiveText, 1);
              if (res && res.results) {
                tvShows = res.results.map(tvToRoninMediaRef);
              }
            } else {
              const res = await tmdb.getPopularTV(1);
              if (res && res.results) {
                tvShows = res.results.map(tvToRoninMediaRef);
              }
            }
          } catch (err) {
            console.warn('[RoninSearch] TV search failed gracefully:', err);
          }
        })()
      );
    }

    if (mediaType === 'all' || mediaType === 'anime') {
      tasks.push(
        (async () => {
          try {
            if (effectiveText.length > 0) {
              const res = await animeService.search(effectiveText, allowAdult, 1);
              if (Array.isArray(res)) {
                animeList = res.map(animeToRoninMediaRef);
              }
            } else {
              const res = await animeService.getTrending(allowAdult, 1);
              if (Array.isArray(res)) {
                animeList = res.map(animeToRoninMediaRef);
              }
            }
          } catch (err) {
            console.warn('[RoninSearch] Anime search failed gracefully:', err);
          }
        })()
      );
    }

    await Promise.allSettled(tasks);

    // Combine candidate pools
    const combinedCandidates = [...movies, ...tvShows, ...animeList];

    // Strict deduplication by namespaced ID (movie:123 vs tv:123 vs anime:123)
    const seen = new Set<string>();
    const deduplicated: RoninMediaRef[] = [];

    for (const item of combinedCandidates) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        deduplicated.push(item);
      }
    }

    // Apply deterministic ranking layer
    const rankedResults = this.rankResults(deduplicated, sq, effectiveText);

    // Slice to limit
    const sliced = rankedResults.slice(0, limit);

    return {
      query: rawInput,
      searchQuery: sq,
      results: sliced,
      totalResults: rankedResults.length,
      sources: {
        tmdbMovies: movies.length,
        tmdbTv: tvShows.length,
        anime: animeList.length,
      },
    };
  }
}

export const roninSearch = new RoninSearchService();
