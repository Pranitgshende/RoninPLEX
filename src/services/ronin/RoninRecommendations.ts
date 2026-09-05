/**
 * RONIN CORE v1.1.0 — Ronin Recommendations
 * Recommendation subsystem orchestrating between user memory and the recommendation engine.
 */

import { recommendation } from '../recommendation';
import { tmdb } from '../tmdb';
import { animeService } from '../anime/AnimeService';
import { roninMemory } from './RoninMemory';
import {
  RoninMediaRef,
  RoninMediaNamespace,
  RoninRecommendRequest,
  RoninRecommendResponse,
  RoninScoredRecommendation,
  toRoninMediaId,
} from './RoninTypes';
import { Movie, TVShow } from '../../types/tmdb';
import { MoodType, ScoredMediaItem } from '../../types/recommendation';

export class RoninRecommendationsService {
  /**
   * Transforms a ScoredMediaItem from the engine into a unified RoninScoredRecommendation.
   */
  private toRoninScoredRecommendation(item: ScoredMediaItem): RoninScoredRecommendation {
    const namespace: RoninMediaNamespace =
      item.mediaType === 'tv' ? 'tv' : item.mediaType === 'anime' ? 'anime' : 'movie';

    const media: RoninMediaRef = {
      id: toRoninMediaId(namespace, item.id),
      rawId: item.id,
      mediaType: namespace,
      title: item.title,
      overview: item.overview,
      posterPath: item.posterPath,
      backdropPath: item.backdropPath,
      rating: item.rating,
      voteCount: item.voteCount,
      releaseDate: item.releaseDate,
      releaseYear: item.releaseYear,
      genres: item.genres || [],
      genreIds: item.genreIds || [],
      source: namespace === 'anime' ? 'anime' : 'tmdb',
      score: item.recommendation.score,
      trailerKey: item.trailerKey || undefined,
      rawItem: item,
      rankingDetails: {
        score: item.recommendation.score,
        reasons: [item.recommendation.reason],
      },
    };

    return {
      media,
      score: item.recommendation.score,
      reason: item.recommendation.reason,
      breakdown: item.recommendation.breakdown,
    };
  }

  /**
   * Fetches default candidate media for recommendations if none were provided.
   */
  private async fetchDefaultCandidates(mediaType: 'all' | 'movie' | 'tv' | 'anime' = 'all'): Promise<(Movie | TVShow | any)[]> {
    const candidates: (Movie | TVShow | any)[] = [];

    try {
      if (mediaType === 'all' || mediaType === 'movie') {
        const movies = await tmdb.getPopularMovies(1);
        if (movies && movies.results) {
          candidates.push(...movies.results);
        }
      }

      if (mediaType === 'all' || mediaType === 'tv') {
        const shows = await tmdb.getPopularTV(1);
        if (shows && shows.results) {
          candidates.push(...shows.results);
        }
      }

      if (mediaType === 'all' || mediaType === 'anime') {
        const anime = await animeService.getTrending(false, 1);
        if (Array.isArray(anime)) {
          candidates.push(...anime);
        }
      }
    } catch (e) {
      console.warn('[RoninRecommendations] Error fetching default candidates:', e);
    }

    return candidates;
  }

  /**
   * Generates scored recommendations for the user based on memory and current criteria.
   */
  public async recommend(req: RoninRecommendRequest = {}): Promise<RoninRecommendResponse> {
    const memory = roninMemory.getSnapshot();
    const mediaType = req.mediaType || 'all';
    const limit = req.limit && req.limit > 0 ? req.limit : 20;

    let candidateItems: (Movie | TVShow | any)[] = [];

    if (req.candidates && req.candidates.length > 0) {
      candidateItems = req.candidates.map((c: any) => {
        // If candidate already has rawId/mediaType format
        if (c && typeof c === 'object' && 'rawId' in c && 'mediaType' in c) {
          return {
            id: c.rawId,
            media_type: c.mediaType,
            title: c.title,
            name: c.title,
            overview: c.overview,
            poster_path: c.posterPath,
            backdrop_path: c.backdropPath,
            vote_average: c.rating,
            vote_count: c.voteCount,
            genre_ids: c.genreIds || [],
            genres: c.genres || [],
          };
        }
        return c;
      });
    } else {
      candidateItems = await this.fetchDefaultCandidates(mediaType);
    }

    // Rank media using existing recommendation engine and current memory snapshot
    const ranked = recommendation.rankMedia(
      candidateItems,
      memory.preferences,
      memory.watchlist,
      memory.watched
    );

    const scoredRecommendations = ranked.map(item => this.toRoninScoredRecommendation(item));

    // Evaluate "Pick Tonight" if mood or explicit selection requested
    let pickTonightResult: RoninScoredRecommendation | null = null;
    if (req.mood) {
      const picked = recommendation.pickTonight(
        candidateItems,
        req.mood as MoodType,
        req.maxMinutes,
        mediaType
      );
      if (picked) {
        pickTonightResult = this.toRoninScoredRecommendation(picked);
      }
    }

    return {
      recommendations: scoredRecommendations.slice(0, limit),
      pickTonight: pickTonightResult,
      mode: 'recommend',
      appliedMood: req.mood,
    };
  }
}

export const roninRecommendations = new RoninRecommendationsService();
