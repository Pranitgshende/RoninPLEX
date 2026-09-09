import type { PlaybackProgress } from '../types/user';

export interface MediaContinuity {
  hasResumeState: boolean;
  resumeRoute: string;
  resumeLabel: string;
  primaryActionText: string;
  hasStartOver: boolean;
  currentTime: number;
  duration: number;
  progressPercent: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  formattedRemaining: string | null;
}

export interface EpisodeProgressInfo {
  isInProgress: boolean;
  progressPercent: number;
  currentTime: number;
  duration: number;
}

/**
 * Format remaining seconds into a user-friendly string (e.g. "42m left", "1h 15m left").
 * Returns null if duration or currentTime is invalid (<= 0).
 */
export function formatRemainingTime(duration?: number, currentTime?: number): string | null {
  if (!duration || currentTime === undefined || duration <= 0 || currentTime < 0) return null;
  const remaining = Math.max(0, duration - currentTime);
  if (remaining <= 0) return null;
  if (remaining < 60) return '< 1m left';
  if (remaining < 3600) return `${Math.ceil(remaining / 60)}m left`;
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.ceil((remaining % 3600) / 60);
  return `${hours}h ${minutes}m left`;
}

/**
 * Calculate the 0-indexed chunk for Anime episode pagination (CHUNK_SIZE = 100).
 * Matches existing AnimeDetails.tsx implementation: Math.floor((epNum - 1) / 100).
 */
export function calculateAnimeChunkIndex(episodeNumber: number, chunkSize: number = 100): number {
  const safeEp = Math.max(1, Number(episodeNumber) || 1);
  return Math.max(0, Math.floor((safeEp - 1) / chunkSize));
}

/**
 * Resolves the primary continuity / resume state for a given media item.
 * Consumes in-memory continueWatching list (from UserContext).
 *
 * Guaranteed invariants:
 * - Movie: returns active resume state or fallback to /watch/movie/:id
 * - TV: returns latest active episode or fallback to /watch/tv/:id/1/1
 * - Anime: returns latest active episode or fallback to /watch/anime/:id/1
 */
export function resolveContinuity(
  mediaId: number,
  mediaType: 'movie' | 'tv' | 'anime',
  continueWatchingList: PlaybackProgress[]
): MediaContinuity {
  const safeId = Number(mediaId) || 0;
  const safeList = Array.isArray(continueWatchingList) ? continueWatchingList : [];

  const record = safeList.find(
    item => item && Number(item.id) === safeId && item.mediaType === mediaType
  );

  const isValidProgress = Boolean(
    record &&
    typeof record.currentTime === 'number' &&
    record.currentTime >= 15 &&
    (record.progressPercent === undefined || record.progressPercent < 95)
  );

  if (mediaType === 'movie') {
    if (isValidProgress && record) {
      const curTime = Math.max(0, record.currentTime || 0);
      const dur = Math.max(0, record.duration || 0);
      const pct = Math.min(100, Math.max(0, Math.round(record.progressPercent ?? (dur > 0 ? (curTime / dur) * 100 : 0))));
      const remainingFormatted = formatRemainingTime(dur, curTime);
      const resumeLabel = remainingFormatted ? `RESUME (${remainingFormatted})` : 'RESUME';

      return {
        hasResumeState: true,
        resumeRoute: `/watch/movie/${safeId}`,
        resumeLabel,
        primaryActionText: resumeLabel,
        hasStartOver: true,
        currentTime: curTime,
        duration: dur,
        progressPercent: pct,
        formattedRemaining: remainingFormatted,
      };
    }

    return {
      hasResumeState: false,
      resumeRoute: `/watch/movie/${safeId}`,
      resumeLabel: 'WATCH NOW',
      primaryActionText: 'WATCH NOW',
      hasStartOver: false,
      currentTime: 0,
      duration: 0,
      progressPercent: 0,
      formattedRemaining: null,
    };
  }

  if (mediaType === 'tv') {
    if (isValidProgress && record) {
      const seasonNum = Math.max(1, Number(record.seasonNumber) || 1);
      const epNum = Math.max(1, Number(record.episodeNumber) || 1);
      const curTime = Math.max(0, record.currentTime || 0);
      const dur = Math.max(0, record.duration || 0);
      const pct = Math.min(100, Math.max(0, Math.round(record.progressPercent ?? (dur > 0 ? (curTime / dur) * 100 : 0))));
      const remainingFormatted = formatRemainingTime(dur, curTime);
      const resumeLabel = `RESUME S${seasonNum} E${epNum}`;

      return {
        hasResumeState: true,
        resumeRoute: `/watch/tv/${safeId}/${seasonNum}/${epNum}`,
        resumeLabel,
        primaryActionText: resumeLabel,
        hasStartOver: true,
        currentTime: curTime,
        duration: dur,
        progressPercent: pct,
        seasonNumber: seasonNum,
        episodeNumber: epNum,
        episodeTitle: record.episodeTitle,
        formattedRemaining: remainingFormatted,
      };
    }

    return {
      hasResumeState: false,
      resumeRoute: `/watch/tv/${safeId}/1/1`,
      resumeLabel: 'START WATCHING',
      primaryActionText: 'START WATCHING',
      hasStartOver: false,
      currentTime: 0,
      duration: 0,
      progressPercent: 0,
      seasonNumber: 1,
      episodeNumber: 1,
      formattedRemaining: null,
    };
  }

  // anime
  if (isValidProgress && record) {
    const epNum = Math.max(1, Number(record.episodeNumber) || 1);
    const curTime = Math.max(0, record.currentTime || 0);
    const dur = Math.max(0, record.duration || 0);
    const pct = Math.min(100, Math.max(0, Math.round(record.progressPercent ?? (dur > 0 ? (curTime / dur) * 100 : 0))));
    const remainingFormatted = formatRemainingTime(dur, curTime);
    const resumeLabel = `RESUME EPISODE ${epNum}`;

    return {
      hasResumeState: true,
      resumeRoute: `/watch/anime/${safeId}/${epNum}`,
      resumeLabel,
      primaryActionText: resumeLabel,
      hasStartOver: true,
      currentTime: curTime,
      duration: dur,
      progressPercent: pct,
      episodeNumber: epNum,
      episodeTitle: record.episodeTitle,
      formattedRemaining: remainingFormatted,
    };
  }

  return {
    hasResumeState: false,
    resumeRoute: `/watch/anime/${safeId}/1`,
    resumeLabel: 'Watch Episode 1',
    primaryActionText: 'Watch Episode 1',
    hasStartOver: false,
    currentTime: 0,
    duration: 0,
    progressPercent: 0,
    episodeNumber: 1,
    formattedRemaining: null,
  };
}

/**
 * Checks episode-level active in-progress state against the full active progress list.
 * Completed episode badges remain deferred — this only returns active in-progress state.
 */
export function getEpisodeProgress(
  mediaId: number,
  mediaType: 'tv' | 'anime',
  seasonNumber: number,
  episodeNumber: number,
  allProgress: PlaybackProgress[]
): EpisodeProgressInfo {
  if (!allProgress || !Array.isArray(allProgress)) {
    return { isInProgress: false, progressPercent: 0, currentTime: 0, duration: 0 };
  }

  const safeId = Number(mediaId) || 0;
  const safeSeason = Math.max(1, Number(seasonNumber) || 1);
  const safeEpisode = Math.max(1, Number(episodeNumber) || 1);

  const match = allProgress.find(item => {
    if (!item || Number(item.id) !== safeId || item.mediaType !== mediaType) return false;
    if (mediaType === 'tv') {
      return (
        Math.max(1, Number(item.seasonNumber) || 1) === safeSeason &&
        Math.max(1, Number(item.episodeNumber) || 1) === safeEpisode
      );
    }
    return Math.max(1, Number(item.episodeNumber) || 1) === safeEpisode;
  });

  if (match && typeof match.currentTime === 'number' && match.currentTime >= 15 && (match.progressPercent === undefined || match.progressPercent < 95)) {
    const curTime = Math.max(0, match.currentTime || 0);
    const dur = Math.max(0, match.duration || 0);
    const pct = Math.min(100, Math.max(0, Math.round(match.progressPercent ?? (dur > 0 ? (curTime / dur) * 100 : 0))));
    return {
      isInProgress: true,
      progressPercent: pct,
      currentTime: curTime,
      duration: dur,
    };
  }

  return { isInProgress: false, progressPercent: 0, currentTime: 0, duration: 0 };
}
