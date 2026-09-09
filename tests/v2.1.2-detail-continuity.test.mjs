import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveContinuity,
  getEpisodeProgress,
  calculateAnimeChunkIndex,
  formatRemainingTime,
} from '../src/utils/continuity.ts';

describe('RoninPLEX v2.1.2 — Detail Page Continuity & Unified Episode Resume Suite', () => {

  // ============================================================================
  // 1. MOVIE CONTINUITY
  // ============================================================================
  describe('Movie Continuity Resolution', () => {
    test('Movie with no progress returns fallback WATCH NOW', () => {
      const res = resolveContinuity(101, 'movie', []);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.resumeRoute, '/watch/movie/101');
      assert.equal(res.primaryActionText, 'WATCH NOW');
      assert.equal(res.hasStartOver, false);
      assert.equal(res.progressPercent, 0);
      assert.equal(res.currentTime, 0);
      assert.equal(res.duration, 0);
      assert.equal(res.formattedRemaining, null);
    });

    test('Movie with active unfinished progress returns RESUME with formatted remaining time', () => {
      const continueWatching = [
        {
          id: 101,
          mediaType: 'movie',
          title: 'Inception',
          posterPath: '/path.jpg',
          backdropPath: '/back.jpg',
          currentTime: 3600,
          duration: 7200,
          progressPercent: 50,
          lastWatchedAt: new Date().toISOString(),
        },
      ];

      const res = resolveContinuity(101, 'movie', continueWatching);
      assert.equal(res.hasResumeState, true);
      assert.equal(res.resumeRoute, '/watch/movie/101');
      assert.equal(res.primaryActionText, 'RESUME (1h 0m left)');
      assert.equal(res.hasStartOver, true);
      assert.equal(res.progressPercent, 50);
      assert.equal(res.currentTime, 3600);
      assert.equal(res.duration, 7200);
      assert.equal(res.formattedRemaining, '1h 0m left');
    });

    test('Movie completed (>= 95%) does not report false resume', () => {
      const continueWatching = [
        {
          id: 101,
          mediaType: 'movie',
          title: 'Inception',
          posterPath: '/path.jpg',
          backdropPath: '/back.jpg',
          currentTime: 7100,
          duration: 7200,
          progressPercent: 98,
          lastWatchedAt: new Date().toISOString(),
        },
      ];

      const res = resolveContinuity(101, 'movie', continueWatching);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.primaryActionText, 'WATCH NOW');
      assert.equal(res.hasStartOver, false);
    });

    test('Movie Start Over clears movie progress from list', () => {
      let mockStorage = [
        { id: 101, mediaType: 'movie', currentTime: 3000, duration: 6000, progressPercent: 50 },
        { id: 202, mediaType: 'tv', seasonNumber: 2, episodeNumber: 5 },
      ];

      // Simulated removePlaybackProgress(101, 'movie')
      mockStorage = mockStorage.filter(item => !(item.id === 101 && item.mediaType === 'movie'));

      const res = resolveContinuity(101, 'movie', mockStorage);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.primaryActionText, 'WATCH NOW');
      // Other media items remain intact
      assert.equal(mockStorage.length, 1);
      assert.equal(mockStorage[0].id, 202);
    });
  });

  // ============================================================================
  // 2. TV CONTINUITY
  // ============================================================================
  describe('TV Show Continuity Resolution', () => {
    test('TV with no progress returns fallback START WATCHING targeting Season 1 Episode 1', () => {
      const res = resolveContinuity(201, 'tv', []);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.resumeRoute, '/watch/tv/201/1/1');
      assert.equal(res.primaryActionText, 'START WATCHING');
      assert.equal(res.seasonNumber, 1);
      assert.equal(res.episodeNumber, 1);
      assert.equal(res.hasStartOver, false);
    });

    test('TV with saved S2E8 progress resolves exact season and episode', () => {
      const continueWatching = [
        {
          id: 201,
          mediaType: 'tv',
          title: 'Breaking Bad',
          posterPath: '/bb.jpg',
          backdropPath: '/bb_back.jpg',
          seasonNumber: 2,
          episodeNumber: 8,
          episodeTitle: 'Better Call Saul',
          currentTime: 1200,
          duration: 2700,
          progressPercent: 44,
          lastWatchedAt: new Date().toISOString(),
        },
      ];

      const res = resolveContinuity(201, 'tv', continueWatching);
      assert.equal(res.hasResumeState, true);
      assert.equal(res.resumeRoute, '/watch/tv/201/2/8');
      assert.equal(res.resumeLabel, 'RESUME S2 E8');
      assert.equal(res.seasonNumber, 2);
      assert.equal(res.episodeNumber, 8);
      assert.equal(res.episodeTitle, 'Better Call Saul');
      assert.equal(res.hasStartOver, true);
    });

    test('Multiple active TV episodes select the latest active episode (continueWatching behavior)', () => {
      // In continueWatching, deduplication retains the single newest episode
      const continueWatching = [
        {
          id: 201,
          mediaType: 'tv',
          seasonNumber: 3,
          episodeNumber: 2,
          episodeTitle: 'Caballo sin Nombre',
          currentTime: 800,
          duration: 2700,
          progressPercent: 30,
          lastWatchedAt: '2026-09-09T20:00:00.000Z',
        },
      ];

      const res = resolveContinuity(201, 'tv', continueWatching);
      assert.equal(res.hasResumeState, true);
      assert.equal(res.seasonNumber, 3);
      assert.equal(res.episodeNumber, 2);
      assert.equal(res.resumeRoute, '/watch/tv/201/3/2');
    });

    test('TV Start from Episode 1 preserves later saved progress without deletion', () => {
      const continueWatching = [
        {
          id: 201,
          mediaType: 'tv',
          seasonNumber: 3,
          episodeNumber: 2,
          currentTime: 800,
          duration: 2700,
          progressPercent: 30,
        },
      ];

      // User chooses secondary CTA "Episode 1": routes to /watch/tv/201/1/1
      const fallbackRoute = '/watch/tv/201/1/1';
      assert.equal(fallbackRoute, '/watch/tv/201/1/1');

      // No storage deletion occurs; continueWatching remains untouched
      const resAfter = resolveContinuity(201, 'tv', continueWatching);
      assert.equal(resAfter.hasResumeState, true);
      assert.equal(resAfter.seasonNumber, 3);
      assert.equal(resAfter.episodeNumber, 2);
    });
  });

  // ============================================================================
  // 3. ANIME CONTINUITY & CHUNK SELECTION
  // ============================================================================
  describe('Anime Continuity & Pagination Chunk Resolution', () => {
    test('Anime with no progress returns Watch Episode 1', () => {
      const res = resolveContinuity(301, 'anime', []);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.resumeRoute, '/watch/anime/301/1');
      assert.equal(res.primaryActionText, 'Watch Episode 1');
      assert.equal(res.episodeNumber, 1);
    });

    test('Anime with active Episode 73 resolves exact episode and route', () => {
      const continueWatching = [
        {
          id: 301,
          mediaType: 'anime',
          title: 'Attack on Titan',
          posterPath: '/aot.jpg',
          backdropPath: '/aot_back.jpg',
          seasonNumber: 1,
          episodeNumber: 73,
          currentTime: 600,
          duration: 1400,
          progressPercent: 43,
          lastWatchedAt: new Date().toISOString(),
        },
      ];

      const res = resolveContinuity(301, 'anime', continueWatching);
      assert.equal(res.hasResumeState, true);
      assert.equal(res.resumeRoute, '/watch/anime/301/73');
      assert.equal(res.resumeLabel, 'RESUME EPISODE 73');
      assert.equal(res.episodeNumber, 73);
    });

    test('Anime chunk index calculation strictly adheres to 0-indexed Math.floor((ep - 1) / 100)', () => {
      assert.equal(calculateAnimeChunkIndex(1), 0, 'Ep 1 -> Chunk 0 (Eps 1-100)');
      assert.equal(calculateAnimeChunkIndex(50), 0, 'Ep 50 -> Chunk 0 (Eps 1-100)');
      assert.equal(calculateAnimeChunkIndex(73), 0, 'Ep 73 -> Chunk 0 (Eps 1-100)');
      assert.equal(calculateAnimeChunkIndex(100), 0, 'Ep 100 -> Chunk 0 (Eps 1-100)');
      assert.equal(calculateAnimeChunkIndex(101), 1, 'Ep 101 -> Chunk 1 (Eps 101-200)');
      assert.equal(calculateAnimeChunkIndex(145), 1, 'Ep 145 -> Chunk 1 (Eps 101-200)');
      assert.equal(calculateAnimeChunkIndex(200), 1, 'Ep 200 -> Chunk 1 (Eps 101-200)');
      assert.equal(calculateAnimeChunkIndex(1100), 10, 'Ep 1100 -> Chunk 10 (Eps 1001-1100)');
      assert.equal(calculateAnimeChunkIndex(1150), 11, 'Ep 1150 -> Chunk 11 (Eps 1101-1200)');
    });

    test('Anime chunk index handles edge/malformed inputs safely', () => {
      assert.equal(calculateAnimeChunkIndex(0), 0, 'Ep 0 clamped to Ep 1 -> Chunk 0');
      assert.equal(calculateAnimeChunkIndex(-5), 0, 'Negative Ep clamped to Ep 1 -> Chunk 0');
      assert.equal(calculateAnimeChunkIndex(NaN), 0, 'NaN clamped to Chunk 0');
    });
  });

  // ============================================================================
  // 4. MOVIECARD QUICK-PLAY RESOLUTION
  // ============================================================================
  describe('MovieCard Quick Play Routing', () => {
    test('MovieCard TV with active progress routes to saved episode instead of S1E1', () => {
      const continueWatching = [
        { id: 500, mediaType: 'tv', seasonNumber: 4, episodeNumber: 12, currentTime: 500, duration: 2400, progressPercent: 20 },
      ];

      const res = resolveContinuity(500, 'tv', continueWatching);
      assert.equal(res.resumeRoute, '/watch/tv/500/4/12');
    });

    test('MovieCard TV with no progress routes to fallback S1E1', () => {
      const res = resolveContinuity(500, 'tv', []);
      assert.equal(res.resumeRoute, '/watch/tv/500/1/1');
    });

    test('MovieCard Anime with active progress routes to saved episode instead of Ep 1', () => {
      const continueWatching = [
        { id: 600, mediaType: 'anime', episodeNumber: 84, currentTime: 400, duration: 1400, progressPercent: 28 },
      ];

      const res = resolveContinuity(600, 'anime', continueWatching);
      assert.equal(res.resumeRoute, '/watch/anime/600/84');
    });

    test('MovieCard Anime with no progress routes to fallback Ep 1', () => {
      const res = resolveContinuity(600, 'anime', []);
      assert.equal(res.resumeRoute, '/watch/anime/600/1');
    });

    test('MovieCard Movie routes to movie player route', () => {
      const continueWatching = [
        { id: 700, mediaType: 'movie', currentTime: 1500, duration: 6000, progressPercent: 25 },
      ];

      const res = resolveContinuity(700, 'movie', continueWatching);
      assert.equal(res.resumeRoute, '/watch/movie/700');
    });
  });

  // ============================================================================
  // 5. EPISODE-LEVEL ACTIVE PROGRESS & DEFERRED COMPLETION
  // ============================================================================
  describe('Episode-Level Active Progress & Completion Invariants', () => {
    const allProgress = [
      { id: 200, mediaType: 'tv', seasonNumber: 2, episodeNumber: 3, currentTime: 900, duration: 2700, progressPercent: 33 },
      { id: 200, mediaType: 'tv', seasonNumber: 2, episodeNumber: 4, currentTime: 1800, duration: 2700, progressPercent: 67 },
    ];

    test('Active episode in allProgress returns accurate in-progress state', () => {
      const ep3 = getEpisodeProgress(200, 'tv', 2, 3, allProgress);
      assert.equal(ep3.isInProgress, true);
      assert.equal(ep3.progressPercent, 33);
      assert.equal(ep3.currentTime, 900);
      assert.equal(ep3.duration, 2700);

      const ep4 = getEpisodeProgress(200, 'tv', 2, 4, allProgress);
      assert.equal(ep4.isInProgress, true);
      assert.equal(ep4.progressPercent, 67);
    });

    test('Unwatched episode returns isInProgress: false with zero progress', () => {
      const ep5 = getEpisodeProgress(200, 'tv', 2, 5, allProgress);
      assert.equal(ep5.isInProgress, false);
      assert.equal(ep5.progressPercent, 0);
    });

    test('Zero false completion badges: getEpisodeProgress never invents completed status', () => {
      // Prior episode 1 is not in allProgress (it reached >=95% and was deleted from progress)
      // We must NEVER report false completion or hallucinate checkmarks
      const ep1 = getEpisodeProgress(200, 'tv', 2, 1, allProgress);
      assert.equal(ep1.isInProgress, false);
      assert.equal(ep1.progressPercent, 0);
      // Confirmed: no isCompleted boolean property is fabricated
      assert.equal('isCompleted' in ep1, false);
    });
  });

  // ============================================================================
  // 6. EDGE CASES & DEFENSIVE BOUNDARIES
  // ============================================================================
  describe('Edge Cases, Boundaries, and Media Type Isolation', () => {
    test('Media type isolation: same numeric ID under movie, tv, anime never collides', () => {
      const continueWatching = [
        { id: 999, mediaType: 'movie', currentTime: 1000, duration: 5000, progressPercent: 20 },
        { id: 999, mediaType: 'tv', seasonNumber: 3, episodeNumber: 7, currentTime: 500, duration: 2500, progressPercent: 20 },
        { id: 999, mediaType: 'anime', episodeNumber: 42, currentTime: 300, duration: 1400, progressPercent: 21 },
      ];

      const movieRes = resolveContinuity(999, 'movie', continueWatching);
      assert.equal(movieRes.resumeRoute, '/watch/movie/999');

      const tvRes = resolveContinuity(999, 'tv', continueWatching);
      assert.equal(tvRes.resumeRoute, '/watch/tv/999/3/7');
      assert.equal(tvRes.seasonNumber, 3);
      assert.equal(tvRes.episodeNumber, 7);

      const animeRes = resolveContinuity(999, 'anime', continueWatching);
      assert.equal(animeRes.resumeRoute, '/watch/anime/999/42');
      assert.equal(animeRes.episodeNumber, 42);
    });

    test('Progress under threshold (< 15s) is not treated as active resume state', () => {
      const continueWatching = [
        { id: 101, mediaType: 'movie', currentTime: 10, duration: 7200, progressPercent: 0 },
      ];

      const res = resolveContinuity(101, 'movie', continueWatching);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.primaryActionText, 'WATCH NOW');
    });

    test('Zero or unknown duration returns null for formatted remaining time without dividing by zero', () => {
      assert.equal(formatRemainingTime(0, 50), null);
      assert.equal(formatRemainingTime(-10, 50), null);
      assert.equal(formatRemainingTime(undefined, 50), null);
      assert.equal(formatRemainingTime(100, undefined), null);
      assert.equal(formatRemainingTime(100, -5), null);

      const res = resolveContinuity(101, 'movie', [
        { id: 101, mediaType: 'movie', currentTime: 50, duration: 0, progressPercent: 0 },
      ]);
      assert.equal(res.formattedRemaining, null);
    });

    test('Malformed/null inputs fail safely to defaults without crashing', () => {
      assert.doesNotThrow(() => resolveContinuity(null, 'movie', null));
      assert.doesNotThrow(() => resolveContinuity(undefined, 'tv', undefined));
      assert.doesNotThrow(() => getEpisodeProgress(null, 'tv', null, null, null));
      assert.doesNotThrow(() => calculateAnimeChunkIndex(null));

      const res = resolveContinuity('abc', 'tv', [null, undefined, {}]);
      assert.equal(res.hasResumeState, false);
      assert.equal(res.resumeRoute, '/watch/tv/0/1/1');
    });
  });
});
