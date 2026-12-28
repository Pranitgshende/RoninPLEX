/**
 * RONIN LITE — Deterministic Zero-LLM Command & Q&A Handlers
 * Fast, grounded handlers for media details, episode counts, person filmographies,
 * live genre discovery, library stats, smart suggestions, and pronoun follow-ups.
 *
 * ZERO LLM, ZERO hallucinated IDs, ZERO external costs.
 */

import { tmdb, type PersonCreditItem } from '../tmdb';
import { animeService } from '../anime/AnimeService';
import { storage } from '../storage';
import { recommendation } from '../recommendation';
import { MOCK_GENRES } from '../mockData';
import {
  animeToRoninMediaRef,
  movieToRoninMediaRef,
  roninSearch,
  tvToRoninMediaRef,
} from './RoninSearch';
import { roninTools } from './RoninTools';
import {
  toRoninMediaId,
  type RoninAvatarState,
  type RoninIntent,
  type RoninMediaRef,
  type RoninMode,
  type RoninSuggestedAction,
  type RoninToolCall,
} from './RoninTypes';
import type { Movie, TVShow } from '../../types/tmdb';

export interface RoninLitePersonContext {
  id: number;
  name: string;
  role: 'director' | 'actor' | 'any';
}

export interface RoninLiteSession {
  lastMentionedMedia: RoninMediaRef | null;
  lastPerson: RoninLitePersonContext | null;
  lastResultList: RoninMediaRef[];
  pendingConfirmation: { action: string; payload: Record<string, unknown> } | null;
}

export interface RoninLiteResult {
  handled: true;
  message: string;
  spokenText: string;
  mode: RoninMode;
  avatarState: RoninAvatarState;
  mediaResults: RoninMediaRef[];
  suggestedActions: RoninSuggestedAction[];
  toolCalls: RoninToolCall[];
  preserveActiveContext?: boolean;
}

const session: RoninLiteSession = {
  lastMentionedMedia: null,
  lastPerson: null,
  lastResultList: [],
  pendingConfirmation: null,
};

export function getLiteSession(): RoninLiteSession {
  return {
    lastMentionedMedia: session.lastMentionedMedia,
    lastPerson: session.lastPerson ? { ...session.lastPerson } : null,
    lastResultList: [...session.lastResultList],
    pendingConfirmation: session.pendingConfirmation
      ? { ...session.pendingConfirmation, payload: { ...session.pendingConfirmation.payload } }
      : null,
  };
}

export function recordLiteMediaContext(mediaResults: RoninMediaRef[]): void {
  if (!mediaResults || mediaResults.length === 0) return;
  session.lastResultList = [...mediaResults];
  session.lastMentionedMedia = mediaResults[0];
}

export function resetLiteSession(): void {
  session.lastMentionedMedia = null;
  session.lastPerson = null;
  session.lastResultList = [];
  session.pendingConfirmation = null;
}

/**
 * Produces concise, markdown-free plain text for local TTS (Batch 2).
 */
export function toSpokenText(text: string, maxLength: number = 220): string {
  const cleaned = String(text || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s*/gm, '')
    .replace(/^[•\-*]\s+/gm, '')
    .replace(/\r?\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  const slice = cleaned.slice(0, maxLength);
  const lastBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastBreak > maxLength * 0.45) {
    return slice.slice(0, lastBreak + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}...`;
}

function getDetailsPath(media: RoninMediaRef): string {
  if (media.mediaType === 'anime') return `/anime/${media.rawId}`;
  if (media.mediaType === 'tv') return `/tv/${media.rawId}`;
  return `/movie/${media.rawId}`;
}

function buildSingleTitleActions(media: RoninMediaRef): RoninSuggestedAction[] {
  return [
    {
      label: 'Open Page',
      type: 'navigate',
      payload: { path: getDetailsPath(media) },
    },
    {
      label: `Play ${media.title}`,
      type: 'play',
      payload: { id: media.rawId, mediaType: media.mediaType },
    },
  ];
}

function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return 'Unknown runtime';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m (${minutes} min)`;
  if (hrs > 0) return `${hrs}h (${minutes} min)`;
  return `${mins} min`;
}

function formatCountdown(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'soon';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (days === 0 && mins > 0) parts.push(`${mins}m`);
  return parts.length > 0 ? parts.join(' ') : 'less than 1m';
}

function sanitizeTitleQuery(raw: string): string {
  return raw
    .replace(/[?!."'`]+/g, '')
    .replace(/\b(?:please|ronin|hey|hi)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isPronounReference(target: string): boolean {
  const cleaned = target.toLowerCase().trim();
  return /^(?:it|this|that|this movie|this show|this series|this anime|this one|that one|the movie|the show|the anime)$/.test(cleaned);
}

function resolveTargetFromSession(context?: RoninMediaRef[]): RoninMediaRef | null {
  if (session.lastMentionedMedia) return session.lastMentionedMedia;
  if (context && context.length > 0) return context[0];
  if (session.lastResultList.length > 0) return session.lastResultList[0];
  return null;
}

// ============================================================================
// Genre Dictionary (TMDB IDs + AniList Genre Names)
// ============================================================================

interface GenreMapping {
  aliases: string[];
  tmdbMovieId?: number;
  tmdbTvId?: number;
  anilistGenre?: string;
  label: string;
}

const GENRE_MAPPINGS: GenreMapping[] = [
  { aliases: ['sci-fi', 'scifi', 'sci fi', 'science fiction'], tmdbMovieId: 878, tmdbTvId: 10765, anilistGenre: 'Sci-Fi', label: 'Sci-Fi' },
  { aliases: ['action & adventure', 'action and adventure'], tmdbMovieId: 28, tmdbTvId: 10759, anilistGenre: 'Action', label: 'Action & Adventure' },
  { aliases: ['action'], tmdbMovieId: 28, tmdbTvId: 10759, anilistGenre: 'Action', label: 'Action' },
  { aliases: ['adventure'], tmdbMovieId: 12, tmdbTvId: 10759, anilistGenre: 'Adventure', label: 'Adventure' },
  { aliases: ['animation', 'animated'], tmdbMovieId: 16, tmdbTvId: 16, anilistGenre: 'Adventure', label: 'Animation' },
  { aliases: ['comedy', 'funny', 'comedies'], tmdbMovieId: 35, tmdbTvId: 35, anilistGenre: 'Comedy', label: 'Comedy' },
  { aliases: ['crime', 'detective', 'gangster'], tmdbMovieId: 80, tmdbTvId: 80, anilistGenre: 'Mystery', label: 'Crime' },
  { aliases: ['documentary', 'documentaries', 'doc'], tmdbMovieId: 99, tmdbTvId: 99, label: 'Documentary' },
  { aliases: ['drama', 'dramas'], tmdbMovieId: 18, tmdbTvId: 18, anilistGenre: 'Drama', label: 'Drama' },
  { aliases: ['family'], tmdbMovieId: 10751, tmdbTvId: 10751, label: 'Family' },
  { aliases: ['fantasy'], tmdbMovieId: 14, tmdbTvId: 10765, anilistGenre: 'Fantasy', label: 'Fantasy' },
  { aliases: ['history', 'historical'], tmdbMovieId: 36, tmdbTvId: 18, label: 'History' },
  { aliases: ['horror', 'scary'], tmdbMovieId: 27, tmdbTvId: 9648, anilistGenre: 'Horror', label: 'Horror' },
  { aliases: ['music', 'musical'], tmdbMovieId: 10402, label: 'Music' },
  { aliases: ['mystery', 'mysteries'], tmdbMovieId: 9648, tmdbTvId: 9648, anilistGenre: 'Mystery', label: 'Mystery' },
  { aliases: ['romance', 'romantic', 'romcom', 'rom-com'], tmdbMovieId: 10749, tmdbTvId: 18, anilistGenre: 'Romance', label: 'Romance' },
  { aliases: ['thriller', 'thrillers', 'suspense'], tmdbMovieId: 53, tmdbTvId: 9648, anilistGenre: 'Thriller', label: 'Thriller' },
  { aliases: ['war'], tmdbMovieId: 10752, tmdbTvId: 10768, label: 'War' },
  { aliases: ['western'], tmdbMovieId: 37, tmdbTvId: 37, label: 'Western' },
  { aliases: ['slice of life'], anilistGenre: 'Slice of Life', label: 'Slice of Life' },
  { aliases: ['supernatural'], anilistGenre: 'Supernatural', tmdbMovieId: 14, label: 'Supernatural' },
  { aliases: ['psychological'], anilistGenre: 'Psychological', tmdbMovieId: 53, label: 'Psychological' },
  { aliases: ['mecha'], anilistGenre: 'Mecha', tmdbMovieId: 878, label: 'Mecha' },
  { aliases: ['sports', 'sport'], anilistGenre: 'Sports', label: 'Sports' },
  { aliases: ['cyberpunk'], anilistGenre: 'Sci-Fi', tmdbMovieId: 878, tmdbTvId: 10765, label: 'Sci-Fi' },
];

function findGenreMapping(text: string): GenreMapping | null {
  const lower = text.toLowerCase();
  for (const mapping of GENRE_MAPPINGS) {
    for (const alias of mapping.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return mapping;
      }
    }
  }
  // Fall back to MOCK_GENRES lookup in case new entries are added
  for (const g of MOCK_GENRES) {
    const escaped = g.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return { aliases: [g.name.toLowerCase()], tmdbMovieId: g.id, tmdbTvId: g.id, label: g.name };
    }
  }
  return null;
}

// ============================================================================
// 1. Pronoun Follow-ups ("open it", "play it")
// ============================================================================

async function tryHandlePronounAction(raw: string, activeContext?: RoninMediaRef[]): Promise<RoninLiteResult | null> {
  const lower = raw.toLowerCase().replace(/[?!.]+/g, '').trim();
  const isOpenIt = /^(?:open it|open (?:its |the )?page|go to it|view it|open details(?: for it)?)$/.test(lower);
  const isPlayIt = /^(?:play it|watch it|start it|put it on)$/.test(lower);
  if (!isOpenIt && !isPlayIt) return null;

  const target = resolveTargetFromSession(activeContext);
  if (!target) {
    const msg = 'No title is currently in context. Ask me about a movie, TV show, or anime first.';
    return {
      handled: true,
      message: msg,
      spokenText: msg,
      mode: 'control',
      avatarState: 'curious',
      mediaResults: [],
      suggestedActions: [],
      toolCalls: [],
    };
  }

  const toolCall: RoninToolCall = isPlayIt
    ? { id: `tc_${Date.now()}_play_it`, name: 'play', args: { id: target.rawId, mediaType: target.mediaType } }
    : { id: `tc_${Date.now()}_open_it`, name: 'open_media', args: { id: target.rawId, mediaType: target.mediaType } };

  const res = await roninTools.execute(toolCall);
  const message = res.success
    ? isPlayIt
      ? `Launching playback for **${target.title}**.`
      : `Opening the page for **${target.title}**.`
    : res.error || `Unable to ${isPlayIt ? 'play' : 'open'} **${target.title}** right now.`;

  return {
    handled: true,
    message,
    spokenText: toSpokenText(message),
    mode: 'control',
    avatarState: res.success ? 'talking' : 'error',
    mediaResults: [target],
    suggestedActions: buildSingleTitleActions(target),
    toolCalls: [toolCall],
  };
}

// ============================================================================
// 2. LIBRARY_STATS ("how many movies saved/watched/for me/continue watching?")
// ============================================================================

function parseLibraryStatsQuery(raw: string): boolean {
  const lower = raw.toLowerCase();
  if (/^(?:show|open|view)\s+my\s+watchlist/i.test(lower)) return false;
  if (/^what\s+have\s+i\s+watched/i.test(lower)) return false;
  return (
    /\b(?:library\s+stats?|my\s+stats?|watch\s+stats?|watchlist\s+count|saved\s+count)\b/i.test(lower) ||
    /\bhow\s+many\s+(?:movies?|films?|shows?|series|tv(?:\s+shows?)?|anime|titles?|items?)\s+(?:do\s+i\s+have|have\s+i|are\s+(?:in|saved)|in\s+my|saved|watched|for\s+me|to\s+watch|on\s+my\s+list)\b/i.test(lower) ||
    /\bhow\s+many\s+.*?\b(?:watchlist|saved|watched|continue\s+watching|my\s+list|for\s+me)\b/i.test(lower)
  );
}

function countBreakdown(items: Array<{ mediaType?: string }>): string {
  let movies = 0;
  let tv = 0;
  let anime = 0;
  for (const item of items) {
    if (item.mediaType === 'tv') tv++;
    else if (item.mediaType === 'anime') anime++;
    else movies++;
  }
  const parts: string[] = [];
  if (movies > 0) parts.push(`${movies} movie${movies === 1 ? '' : 's'}`);
  if (tv > 0) parts.push(`${tv} TV show${tv === 1 ? '' : 's'}`);
  if (anime > 0) parts.push(`${anime} anime`);
  return parts.length > 0 ? parts.join(', ') : 'none yet';
}

function handleLibraryStats(): RoninLiteResult {
  const watchlist = storage.getWatchlist();
  const watched = storage.getWatched();
  const continueWatching = storage.getContinueWatchingList();

  const recentSaved = watchlist.slice(0, 5).map((i) => i.title);
  const recentWatched = watched.slice(0, 5).map((i) => i.title);
  const recentContinue = continueWatching.slice(0, 5).map((i) => i.title);

  const lines = [
    '**Your RoninPLEX Library Stats:**',
    `• **Saved (Watchlist)**: ${watchlist.length} (${countBreakdown(watchlist)})${recentSaved.length > 0 ? ` — e.g. ${recentSaved.join(', ')}` : ''}`,
    `• **Watched**: ${watched.length} (${countBreakdown(watched)})${recentWatched.length > 0 ? ` — recent: ${recentWatched.join(', ')}` : ''}`,
    `• **Continue Watching**: ${continueWatching.length} (${countBreakdown(continueWatching)})${recentContinue.length > 0 ? ` — in progress: ${recentContinue.join(', ')}` : ''}`,
  ];

  const spokenText = `You have ${watchlist.length} titles saved in your watchlist, ${watched.length} watched, and ${continueWatching.length} in continue watching.`;

  return {
    handled: true,
    message: lines.join('\n'),
    spokenText,
    mode: 'discover',
    avatarState: 'talking',
    mediaResults: [],
    suggestedActions: [
      { label: 'View Watchlist', type: 'navigate', payload: { path: '/watchlist' } },
      { label: 'Open Discover', type: 'navigate', payload: { path: '/discover' } },
    ],
    toolCalls: [],
  };
}

// ============================================================================
// 3. EPISODE_COUNT ("how many episodes does X have?")
// ============================================================================

function parseEpisodeCountTarget(raw: string): string | null {
  const m1 = raw.match(/\bhow\s+many\s+(?:episodes?|seasons?|eps?)\s+(?:does|has|are\s+in|in|of|does\s+the)\s+(.+?)(?:\s+have|\s+got|\?|$)/i);
  if (m1?.[1]) return sanitizeTitleQuery(m1[1]);
  const m2 = raw.match(/\b(?:episode|season)\s+count\s+(?:of|for)\s+(.+?)(?:\?|$)/i);
  if (m2?.[1]) return sanitizeTitleQuery(m2[1]);
  const m3 = raw.match(/\bnumber\s+of\s+(?:episodes?|seasons?)\s+(?:in|of|for)\s+(.+?)(?:\?|$)/i);
  if (m3?.[1]) return sanitizeTitleQuery(m3[1]);
  return null;
}

async function handleEpisodeCount(rawTarget: string, activeContext?: RoninMediaRef[]): Promise<RoninLiteResult | null> {
  let targetMedia: RoninMediaRef | null = null;
  if (isPronounReference(rawTarget)) {
    targetMedia = resolveTargetFromSession(activeContext);
    if (!targetMedia) {
      const msg = 'Which show or anime do you mean? Tell me the title first.';
      return {
        handled: true,
        message: msg,
        spokenText: msg,
        mode: 'explore',
        avatarState: 'curious',
        mediaResults: [],
        suggestedActions: [],
        toolCalls: [],
      };
    }
  } else {
    const searchRes = await roninSearch.search({ query: rawTarget, limit: 5 });
    // Prefer episodic titles (TV/Anime) when answering episode count queries
    targetMedia =
      searchRes.results.find((r) => r.mediaType === 'tv' || r.mediaType === 'anime') ||
      searchRes.results[0] ||
      null;
  }

  if (!targetMedia) {
    const msg = `I couldn't find "${rawTarget}" in TMDB or AniList.`;
    return {
      handled: true,
      message: msg,
      spokenText: msg,
      mode: 'explore',
      avatarState: 'curious',
      mediaResults: [],
      suggestedActions: [],
      toolCalls: [],
    };
  }

  if (targetMedia.mediaType === 'movie') {
    const movie = await tmdb.getMovieDetails(Number(targetMedia.rawId));
    const runtime = movie?.runtime || targetMedia.runtimeMinutes;
    const rtText = runtime ? ` It runs for **${formatDuration(runtime)}**.` : '';
    const msg = `**${targetMedia.title}** is a feature film, so it does not have episodes.${rtText}`;
    recordLiteMediaContext([targetMedia]);
    return {
      handled: true,
      message: msg,
      spokenText: toSpokenText(msg),
      mode: 'explore',
      avatarState: 'talking',
      mediaResults: [targetMedia],
      suggestedActions: buildSingleTitleActions(targetMedia),
      toolCalls: [],
    };
  }

  if (targetMedia.mediaType === 'anime') {
    const details = await animeService.getDetails(String(targetMedia.rawId));
    const epCount = details?.episodeCount || details?.totalEpisodes || details?.latestEpisode;
    const status = details?.status || 'UNKNOWN';
    const nextAir = details?.nextAiringEpisode;
    const nextText = nextAir
      ? ` Next episode (#${nextAir.episode}) airs in **${formatCountdown(nextAir.timeUntilAiring)}**.`
      : '';
    const countText = epCount
      ? `**${epCount} episode${epCount === 1 ? '' : 's'}**`
      : 'an unannounced episode count';
    const msg = `**${details?.title || targetMedia.title}** (Anime) has ${countText}. Status: **${status}**.${nextText}`;
    const enriched = details ? animeToRoninMediaRef(details) : targetMedia;
    recordLiteMediaContext([enriched]);
    return {
      handled: true,
      message: msg,
      spokenText: toSpokenText(msg),
      mode: 'explore',
      avatarState: 'talking',
      mediaResults: [enriched],
      suggestedActions: buildSingleTitleActions(enriched),
      toolCalls: [],
    };
  }

  // TV Show
  const tv = await tmdb.getTVDetails(Number(targetMedia.rawId));
  const enriched = tv ? tvToRoninMediaRef(tv) : targetMedia;
  const seasons = tv?.number_of_seasons ?? (targetMedia.metadata?.numberOfSeasons as number | undefined);
  const episodes = tv?.number_of_episodes ?? (targetMedia.metadata?.numberOfEpisodes as number | undefined);
  const regularSeasons = (tv?.seasons || []).filter((s) => s.season_number > 0);
  const seasonSummary =
    regularSeasons.length > 0
      ? `\n\nSeasons: ${regularSeasons.slice(0, 12).map((s) => `S${s.season_number} (${s.episode_count} eps)`).join(', ')}${regularSeasons.length > 12 ? ', ...' : ''}.`
      : '';
  const statusStr = tv?.status ? ` Status: **${tv.status}**.` : '';
  const msg = `**${enriched.title}** has **${seasons ?? '?'} season${seasons === 1 ? '' : 's'}** and **${episodes ?? '?'} total episode${episodes === 1 ? '' : 's'}**.${statusStr}${seasonSummary}`;
  recordLiteMediaContext([enriched]);
  return {
    handled: true,
    message: msg,
    spokenText: toSpokenText(
      `${enriched.title} has ${seasons ?? 'unknown'} seasons and ${episodes ?? 'unknown'} episodes.${tv?.status ? ` Status is ${tv.status}.` : ''}`
    ),
    mode: 'explore',
    avatarState: 'talking',
    mediaResults: [enriched],
    suggestedActions: buildSingleTitleActions(enriched),
    toolCalls: [],
  };
}

// ============================================================================
// 4. PERSON_FILMOGRAPHY (Director & Actor — ALL titles in text + top 6 cards)
// ============================================================================

interface ParsedPersonQuery {
  name: string;
  role: 'director' | 'actor' | 'any';
  mediaFilter: 'all' | 'movie' | 'tv';
}

function parsePersonQuery(raw: string): ParsedPersonQuery | null {
  const lower = raw.toLowerCase();

  // Follow-up: "more by them / him / her"
  if (/^(?:more|other|all)\s+(?:movies?|films?|shows?)?\s*(?:by|from|directed by|with)\s+(?:him|her|them)$/i.test(lower.trim())) {
    if (session.lastPerson) {
      return { name: session.lastPerson.name, role: session.lastPerson.role, mediaFilter: 'movie' };
    }
  }

  // Never steal "who directed X?" — that belongs to MEDIA_DETAILS
  if (/^who\s+(?:directed|made|created|stars\s+in|is\s+in)\b/i.test(lower.trim())) return null;

  const mediaFilter: 'all' | 'movie' | 'tv' =
    /\b(?:shows?|series|tv)\b/i.test(lower) && !/\b(?:movies?|films?)\b/i.test(lower)
      ? 'tv'
      : /\b(?:movies?|films?)\b/i.test(lower)
        ? 'movie'
        : 'all';

  const patterns: Array<{ re: RegExp; role: 'director' | 'actor' | 'any' }> = [
    { re: /\bhow\s+many\s+(?:movies?|films?|shows?|series)\s+(?:has|did|does)\s+(.+?)\s+(?:directed|made)\b/i, role: 'director' },
    { re: /\b(?:movies?|films?|shows?|series)\s+directed\s+by\s+(.+?)(?:\?|$)/i, role: 'director' },
    { re: /\b(?:list|show|give\s+me)\s+(?:all\s+)?(?:the\s+)?(?:movies?|films?)\s+(?:by|of|from)\s+(.+?)(?:\?|$)/i, role: 'any' },
    { re: /\b(?:movies?|films?)\s+by\s+(.+?)(?:\?|$)/i, role: 'director' },
    { re: /\b(?:movies?|films?|shows?|series)\s+(?:starring|with|featuring)\s+(.+?)(?:\?|$)/i, role: 'actor' },
    { re: /\bhow\s+many\s+(?:movies?|films?|shows?|series)\s+(?:has|did|does)\s+(.+?)\s+(?:starred\s+in|acted\s+in|been\s+in|have|has|made)\b/i, role: 'any' },
    { re: /\bfilmography\s+(?:of|for)\s+(.+?)(?:\?|$)/i, role: 'any' },
    { re: /^([a-zA-Z.'\-\s]{3,40}?)\s+(?:movies?|films?|filmography)\s*\??$/i, role: 'any' },
  ];

  for (const { re, role } of patterns) {
    const m = raw.match(re);
    if (m?.[1]) {
      const candidate = sanitizeTitleQuery(
        m[1]
          .replace(/^(?:all|the|director|actor|actress)\s+/i, '')
          .replace(/\s+(?:movies?|films?|directed|starring|have|has|got|in|so far)$/i, '')
      );
      if (!candidate || candidate.length < 2) continue;
      // Avoid matching genre queries like "action movies" or command verbs like "open movies"
      if (findGenreMapping(candidate) && candidate.split(/\s+/).length <= 2) continue;
      if (/^(?:good|best|top|great|new|latest|recent|popular|trending|random|some|any|my|saved|watched|recommended|recommend|open|show|find|search|play|watch|browse|list|fetch|get|give|want|need|like|more|all|no|free|hd|4k)$/i.test(candidate)) continue;
      if (/^(?:open|show|find|search|play|watch|recommend|suggest|give|fetch|get|list|browse)\s+/i.test(candidate)) continue;
      if (/^(?:this|that|it|him|her|them)$/i.test(candidate)) continue;
      return { name: candidate, role, mediaFilter };
    }
  }

  return null;
}

function creditToRoninMediaRef(item: PersonCreditItem): RoninMediaRef {
  const mType: 'movie' | 'tv' = item.media_type === 'tv' || (!item.title && Boolean(item.name)) ? 'tv' : 'movie';
  const title = item.title || item.name || 'Untitled';
  const releaseDate = item.release_date || item.first_air_date || '';
  const releaseYear = releaseDate ? releaseDate.slice(0, 4) : '';
  return {
    id: toRoninMediaId(mType, item.id),
    rawId: item.id,
    mediaType: mType,
    title,
    overview: item.overview,
    posterPath: item.poster_path,
    backdropPath: item.backdrop_path,
    rating: item.vote_average,
    releaseDate,
    releaseYear,
    genreIds: item.genre_ids || [],
    source: 'tmdb',
    metadata: { popularity: item.popularity || 0, job: item.job, character: item.character },
  };
}

async function handlePersonFilmography(parsed: ParsedPersonQuery): Promise<RoninLiteResult | null> {
  const people = await tmdb.searchPerson(parsed.name);
  if (!people || people.length === 0) {
    return null; // Let regular search fall back cleanly if it wasn't a real person
  }

  const person = people[0];
  const credits = await tmdb.getPersonCredits(person.id);
  if (!credits) {
    const msg = `I found **${person.name}**, but couldn't load their credits right now.`;
    return {
      handled: true,
      message: msg,
      spokenText: toSpokenText(msg),
      mode: 'explore',
      avatarState: 'error',
      mediaResults: [],
      suggestedActions: [],
      toolCalls: [],
    };
  }

  const dept = (person.known_for_department || '').toLowerCase();
  let effectiveRole: 'director' | 'actor' | 'any' = parsed.role;
  if (effectiveRole === 'any') {
    if (dept === 'directing') effectiveRole = 'director';
    else if (dept === 'acting') effectiveRole = 'actor';
  }

  const directorCredits = (credits.crew || []).filter((c) => (c.job || '').toLowerCase() === 'director');
  const actorCredits = credits.cast || [];

  let chosenCredits: PersonCreditItem[];
  let roleVerb = 'credited in';
  if (effectiveRole === 'director' && directorCredits.length > 0) {
    chosenCredits = directorCredits;
    roleVerb = 'directed';
  } else if (effectiveRole === 'actor' && actorCredits.length > 0) {
    chosenCredits = actorCredits;
    roleVerb = 'starred in';
  } else if (directorCredits.length > 0 && directorCredits.length >= actorCredits.length) {
    chosenCredits = directorCredits;
    roleVerb = 'directed';
  } else {
    chosenCredits = actorCredits.length > 0 ? actorCredits : directorCredits;
    roleVerb = actorCredits.length > 0 ? 'starred in' : 'directed';
  }

  // Deduplicate and apply movie/tv filter
  const seen = new Set<string>();
  const refs: Array<{ ref: RoninMediaRef; popularity: number; date: string }> = [];
  for (const c of chosenCredits) {
    const ref = creditToRoninMediaRef(c);
    if (parsed.mediaFilter !== 'all' && ref.mediaType !== parsed.mediaFilter) continue;
    if (seen.has(ref.id)) continue;
    seen.add(ref.id);
    refs.push({ ref, popularity: c.popularity || 0, date: ref.releaseDate || '' });
  }

  if (refs.length === 0) {
    const msg = `I found **${person.name}**, but no matching ${parsed.mediaFilter === 'tv' ? 'TV shows' : parsed.mediaFilter === 'movie' ? 'movies' : 'titles'} were returned.`;
    return {
      handled: true,
      message: msg,
      spokenText: toSpokenText(msg),
      mode: 'explore',
      avatarState: 'curious',
      mediaResults: [],
      suggestedActions: [],
      toolCalls: [],
    };
  }

  // ALL titles in text (sorted newest-first)
  const sortedNewest = [...refs].sort((a, b) => b.date.localeCompare(a.date));
  const allTitlesText = sortedNewest
    .map(({ ref }) => `${ref.title}${ref.releaseYear ? ` (${ref.releaseYear})` : ''}`)
    .join(', ');

  // Top 6 clickable cards (sorted by popularity/rating)
  const topSixCards = [...refs]
    .sort((a, b) => b.popularity - a.popularity || (b.ref.rating || 0) - (a.ref.rating || 0))
    .slice(0, 6)
    .map((entry) => entry.ref);

  session.lastPerson = { id: person.id, name: person.name, role: effectiveRole };
  recordLiteMediaContext(topSixCards);

  const typeLabel =
    parsed.mediaFilter === 'movie'
      ? `movie${refs.length === 1 ? '' : 's'}`
      : parsed.mediaFilter === 'tv'
        ? `TV show${refs.length === 1 ? '' : 's'}`
        : `title${refs.length === 1 ? '' : 's'}`;

  const message = `**${person.name}** has ${roleVerb} **${refs.length} ${typeLabel}** in TMDB:\n\n${allTitlesText}\n\nShowing the top ${topSixCards.length} clickable cards below.`;
  const topSpoken = topSixCards.slice(0, 3).map((c) => c.title).join(', ');
  const spokenText = `${person.name} has ${roleVerb} ${refs.length} ${typeLabel} on TMDB, including ${topSpoken}. Showing the top ${topSixCards.length} cards.`;

  return {
    handled: true,
    message,
    spokenText,
    mode: 'explore',
    avatarState: 'talking',
    mediaResults: topSixCards,
    suggestedActions: [
      {
        label: `Open ${topSixCards[0].title}`,
        type: 'navigate',
        payload: { path: getDetailsPath(topSixCards[0]) },
      },
    ],
    toolCalls: [],
  };
}

// ============================================================================
// 5. MEDIA_DETAILS ("tell me about X", "details about X", "who directed X?")
// ============================================================================

function parseMediaDetailsTarget(raw: string): string | null {
  const patterns = [
    /\b(?:give\s+(?:me\s+)?details\s+(?:about|on|for)|details\s+(?:about|on|for)|info\s+(?:about|on|for)|tell\s+me\s+about)\s+(.+?)(?:\?|$)/i,
    /\b(?:description|synopsis|plot|summary|overview)\s+(?:of|for|about)\s+(.+?)(?:\?|$)/i,
    /\bwhat\s+is\s+(.+?)\s+about\s*\??$/i,
    /\bwho\s+(?:directed|made|created|stars\s+in|is\s+in)\s+(.+?)(?:\?|$)/i,
    /\bcast\s+(?:of|for|in)\s+(.+?)(?:\?|$)/i,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m?.[1]) {
      const cleaned = sanitizeTitleQuery(m[1]);
      if (cleaned && cleaned.length >= 2) return cleaned;
    }
  }
  return null;
}

async function handleMediaDetails(rawTarget: string, activeContext?: RoninMediaRef[]): Promise<RoninLiteResult | null> {
  let targetMedia: RoninMediaRef | null = null;
  if (isPronounReference(rawTarget)) {
    targetMedia = resolveTargetFromSession(activeContext);
    if (!targetMedia) {
      const msg = 'No title is currently in context. Tell me which movie, TV show, or anime you want details about.';
      return {
        handled: true,
        message: msg,
        spokenText: msg,
        mode: 'explore',
        avatarState: 'curious',
        mediaResults: [],
        suggestedActions: [],
        toolCalls: [],
      };
    }
  } else {
    const searchRes = await roninSearch.search({ query: rawTarget, limit: 5 });
    targetMedia = searchRes.results[0] || null;
  }

  if (!targetMedia) return null; // Fall back to regular explore search if not found

  if (targetMedia.mediaType === 'anime') {
    const details = await animeService.getDetails(String(targetMedia.rawId));
    const enriched = details ? animeToRoninMediaRef(details) : targetMedia;
    const epText = details?.episodeCount ? `${details.episodeCount} eps` : details?.totalEpisodes ? `${details.totalEpisodes} eps` : 'Episodes TBA';
    const studios = details?.studios?.length ? details.studios.join(', ') : 'Unknown';
    const genres = details?.genres?.length ? details.genres.join(', ') : 'Anime';
    const ratingStr = enriched.rating ? `${enriched.rating.toFixed(1)}/10` : 'Unrated';
    const lines = [
      `**${enriched.title}**${enriched.releaseYear ? ` (${enriched.releaseYear})` : ''} — **${ratingStr}** • ${epText}`,
      `Genres: ${genres} | Studio: ${studios}${details?.status ? ` | Status: ${details.status}` : ''}`,
    ];
    if (enriched.overview) lines.push('', enriched.overview);
    recordLiteMediaContext([enriched]);
    return {
      handled: true,
      message: lines.join('\n'),
      spokenText: toSpokenText(`${enriched.title}, rated ${ratingStr}, ${epText}. ${enriched.overview || ''}`),
      mode: 'explore',
      avatarState: 'talking',
      mediaResults: [enriched],
      suggestedActions: buildSingleTitleActions(enriched),
      toolCalls: [],
    };
  }

  if (targetMedia.mediaType === 'tv') {
    const tv = await tmdb.getTVDetails(Number(targetMedia.rawId));
    const enriched = tv ? tvToRoninMediaRef(tv) : targetMedia;
    const ratingStr = enriched.rating ? `${enriched.rating.toFixed(1)}/10` : 'Unrated';
    const creators = (((tv as any)?.created_by || []) as Array<{ name?: string }>)
      .map((c) => c.name)
      .filter(Boolean)
      .join(', ');
    const cast = (tv?.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean).join(', ');
    const genres = (tv?.genres || []).map((g) => g.name).join(', ') || (enriched.genres || []).join(', ') || 'TV';
    const lines = [
      `**${enriched.title}**${enriched.releaseYear ? ` (${enriched.releaseYear})` : ''} — **${ratingStr}** • ${tv?.number_of_seasons ?? '?'} seasons, ${tv?.number_of_episodes ?? '?'} episodes`,
      `Genres: ${genres}${creators ? ` | Created by: ${creators}` : ''}`,
    ];
    if (cast) lines.push(`Cast: ${cast}`);
    if (enriched.overview) lines.push('', enriched.overview);
    recordLiteMediaContext([enriched]);
    return {
      handled: true,
      message: lines.join('\n'),
      spokenText: toSpokenText(`${enriched.title}, rated ${ratingStr}, with ${tv?.number_of_seasons ?? 'unknown'} seasons and ${tv?.number_of_episodes ?? 'unknown'} episodes. ${enriched.overview || ''}`),
      mode: 'explore',
      avatarState: 'talking',
      mediaResults: [enriched],
      suggestedActions: buildSingleTitleActions(enriched),
      toolCalls: [],
    };
  }

  // Movie
  const movie = await tmdb.getMovieDetails(Number(targetMedia.rawId));
  const enriched = movie ? movieToRoninMediaRef(movie) : targetMedia;
  const ratingStr = enriched.rating ? `${enriched.rating.toFixed(1)}/10` : 'Unrated';
  const director = (movie?.credits?.crew || []).find((c) => c.job === 'Director')?.name;
  const cast = (movie?.credits?.cast || []).slice(0, 5).map((c) => c.name).filter(Boolean).join(', ');
  const genres = (movie?.genres || []).map((g) => g.name).join(', ') || (enriched.genres || []).join(', ') || 'Movie';
  const lines = [
    `**${enriched.title}**${enriched.releaseYear ? ` (${enriched.releaseYear})` : ''} — **${ratingStr}** • ${formatDuration(movie?.runtime || enriched.runtimeMinutes)}`,
    `Genres: ${genres}${director ? ` | Director: ${director}` : ''}`,
  ];
  if (cast) lines.push(`Cast: ${cast}`);
  if (enriched.overview) lines.push('', enriched.overview);
  recordLiteMediaContext([enriched]);
  return {
    handled: true,
    message: lines.join('\n'),
    spokenText: toSpokenText(`${enriched.title}${enriched.releaseYear ? ` from ${enriched.releaseYear}` : ''}, rated ${ratingStr}${director ? `, directed by ${director}` : ''}. ${enriched.overview || ''}`),
    mode: 'explore',
    avatarState: 'talking',
    mediaResults: [enriched],
    suggestedActions: buildSingleTitleActions(enriched),
    toolCalls: [],
  };
}

// ============================================================================
// 6. GENRE_FETCH ("give me action movies", "sci-fi anime", "top horror shows")
// ============================================================================

interface ParsedGenreQuery {
  genre: GenreMapping;
  mediaType: 'movie' | 'tv' | 'anime';
  year?: number;
  minRating?: number;
}

function parseGenreFetchQuery(raw: string): ParsedGenreQuery | null {
  const lower = raw.toLowerCase();
  if (/\b(?:like|similar\s+to|reminiscent\s+of)\b/i.test(lower)) return null;
  if (/\bdirected\s+by\b/i.test(lower)) return null;

  const genre = findGenreMapping(lower);
  if (!genre) return null;

  const hasMediaWord = /\b(?:movies?|films?|shows?|series|tv|anime)\b/i.test(lower);
  if (!hasMediaWord) return null;

  const hasFetchVerb = /\b(?:give|show|find|fetch|get|list|suggest|recommend|any|some|top|best|good|great|pick)\b/i.test(lower);
  const wordCount = lower.trim().split(/\s+/).length;
  // Trigger for explicit fetch phrases or short queries like "action movies"
  if (!hasFetchVerb && wordCount > 4) return null;

  const mediaType: 'movie' | 'tv' | 'anime' = /\banime\b/i.test(lower)
    ? 'anime'
    : /\b(?:shows?|series|tv)\b/i.test(lower)
      ? 'tv'
      : 'movie';

  const yearMatch = lower.match(/\b(19\d{2}|20\d{2})\b/);
  const ratingMatch = lower.match(/(?:above|over|rated\s*>\s*|>=?\s*)(\d(?:\.\d)?)/i);

  return {
    genre,
    mediaType,
    year: yearMatch ? Number(yearMatch[1]) : undefined,
    minRating: ratingMatch ? Number(ratingMatch[1]) : undefined,
  };
}

async function handleGenreFetch(parsed: ParsedGenreQuery): Promise<RoninLiteResult | null> {
  const prefs = storage.getPreferences();
  let mediaResults: RoninMediaRef[] = [];
  let discoverPath = '/discover';

  if (parsed.mediaType === 'anime') {
    const anilistGenre = parsed.genre.anilistGenre || parsed.genre.label;
    const list = await animeService.getByGenre(anilistGenre, Boolean(prefs.showAdultRecommendations), 1);
    mediaResults = list
      .filter((a) => (!parsed.year || a.year === parsed.year) && (!parsed.minRating || (a.score || 0) >= parsed.minRating))
      .slice(0, 6)
      .map(animeToRoninMediaRef);
    discoverPath = '/anime';
  } else if (parsed.mediaType === 'tv') {
    const genreId = parsed.genre.tmdbTvId ?? parsed.genre.tmdbMovieId;
    const res = await tmdb.discoverTV({
      mediaType: 'tv',
      genreId,
      year: parsed.year,
      minRating: parsed.minRating,
      sortBy: parsed.minRating ? 'vote_average.desc' : 'popularity.desc',
      page: 1,
    });
    mediaResults = (res.results || []).slice(0, 6).map(tvToRoninMediaRef);
    discoverPath = genreId ? `/discover?genre=${genreId}&type=tv` : '/discover?type=tv';
  } else {
    const genreId = parsed.genre.tmdbMovieId ?? parsed.genre.tmdbTvId;
    const res = await tmdb.discoverMovies({
      mediaType: 'movie',
      genreId,
      year: parsed.year,
      minRating: parsed.minRating,
      sortBy: parsed.minRating ? 'vote_average.desc' : 'popularity.desc',
      page: 1,
    });
    mediaResults = (res.results || []).slice(0, 6).map(movieToRoninMediaRef);
    discoverPath = genreId ? `/discover?genre=${genreId}` : '/discover';
  }

  if (mediaResults.length === 0) {
    const msg = `No ${parsed.genre.label} ${parsed.mediaType} titles matched your filters right now.`;
    return {
      handled: true,
      message: msg,
      spokenText: msg,
      mode: 'discover',
      avatarState: 'curious',
      mediaResults: [],
      suggestedActions: [{ label: 'Open Discover', type: 'navigate', payload: { path: discoverPath } }],
      toolCalls: [],
    };
  }

  recordLiteMediaContext(mediaResults);
  const typeLabel = parsed.mediaType === 'tv' ? 'TV shows' : parsed.mediaType === 'anime' ? 'anime' : 'movies';
  const yearNote = parsed.year ? ` from ${parsed.year}` : '';
  const ratingNote = parsed.minRating ? ` rated ${parsed.minRating}+` : '';
  const topNames = mediaResults.slice(0, 3).map((m) => m.title).join(', ');
  const message = `Here are top **${parsed.genre.label} ${typeLabel}**${yearNote}${ratingNote}:`;
  const spokenText = `Here are ${mediaResults.length} ${parsed.genre.label} ${typeLabel}${yearNote}, including ${topNames}.`;

  return {
    handled: true,
    message,
    spokenText,
    mode: 'discover',
    avatarState: 'recommending',
    mediaResults,
    suggestedActions: [
      { label: `Browse More ${parsed.genre.label}`, type: 'navigate', payload: { path: discoverPath } },
      { label: 'View Watchlist', type: 'navigate', payload: { path: '/watchlist' } },
    ],
    toolCalls: [],
  };
}

// ============================================================================
// 7. SUGGEST & TRENDING ("what's trending?", "suggest a movie")
// ============================================================================

async function tryHandleTrendingOrSuggest(raw: string): Promise<RoninLiteResult | null> {
  const lower = raw.toLowerCase();
  const isTrending = /\b(?:what'?s?\s+trending|trending\s+(?:now|today|right\s+now|movies?|shows?|anime)|top\s+trending)\b/i.test(lower);
  const isSuggest = /\bsuggest\s+(?:me\s+)?(?:a\s+|an\s+|some\s+)?(?:good\s+)?(?:movie|film|tv\s+show|show|series|anime|something)\b/i.test(lower);

  if (!isTrending && !isSuggest) return null;

  const prefs = storage.getPreferences();
  const watchlist = storage.getWatchlist();
  const watched = storage.getWatched();
  const wantAnime = /\banime\b/i.test(lower);
  const wantTV = /\b(?:tv|show|shows|series)\b/i.test(lower);
  const wantMovie = /\b(?:movie|movies|film|films)\b/i.test(lower);

  if (isTrending) {
    const [tmdbTrend, animeTrend] = await Promise.all([
      wantAnime ? Promise.resolve([] as Array<Movie | TVShow>) : tmdb.getTrending(wantTV ? 'tv' : wantMovie ? 'movie' : 'all', 'day'),
      wantMovie || wantTV ? Promise.resolve([]) : animeService.getTrending(Boolean(prefs.showAdultRecommendations), 1),
    ]);

    const combined: RoninMediaRef[] = [];
    const seen = new Set<string>();
    const pushRef = (ref: RoninMediaRef) => {
      if (seen.has(ref.id)) return;
      seen.add(ref.id);
      combined.push(ref);
    };

    const tmdbRefs = (tmdbTrend || []).map((item) =>
      'title' in item ? movieToRoninMediaRef(item as Movie) : tvToRoninMediaRef(item as TVShow)
    );
    const animeRefs = (animeTrend || []).map(animeToRoninMediaRef);

    for (let i = 0; i < 6 && combined.length < 6; i++) {
      if (i * 2 < tmdbRefs.length) pushRef(tmdbRefs[i * 2]);
      if (combined.length >= 6) break;
      if (i * 2 + 1 < tmdbRefs.length) pushRef(tmdbRefs[i * 2 + 1]);
      if (combined.length >= 6) break;
      if (i < animeRefs.length) pushRef(animeRefs[i]);
    }

    if (combined.length === 0) return null;
    recordLiteMediaContext(combined);
    const topNames = combined.slice(0, 3).map((m) => m.title).join(', ');
    return {
      handled: true,
      message: `Here is what's **trending today** across RoninPLEX:`,
      spokenText: `Trending today: ${topNames}.`,
      mode: 'discover',
      avatarState: 'recommending',
      mediaResults: combined,
      suggestedActions: [
        { label: `Open ${combined[0].title}`, type: 'navigate', payload: { path: getDetailsPath(combined[0]) } },
        { label: 'Explore Discover', type: 'navigate', payload: { path: '/discover?tab=trending' } },
      ],
      toolCalls: [],
    };
  }

  // Suggest excluding watched and disliked
  const watchedKeys = new Set(watched.map((w) => `${w.mediaType}:${w.id}`));
  const dislikedKeys = new Set(watched.filter((w) => w.userDisliked).map((w) => `${w.mediaType}:${w.id}`));

  let candidates: RoninMediaRef[] = [];
  if (wantAnime) {
    const list = await animeService.getTrending(Boolean(prefs.showAdultRecommendations), 1);
    candidates = list.map(animeToRoninMediaRef);
  } else {
    const tmdbType = wantTV ? 'tv' : wantMovie ? 'movie' : 'all';
    const trending = await tmdb.getTrending(tmdbType, 'day');
    const ranked = recommendation.rankMedia(trending, prefs, watchlist, watched);
    candidates = ranked.map((item) => {
      const mType = item.mediaType === 'tv' ? 'tv' : 'movie';
      return {
        id: toRoninMediaId(mType, item.id),
        rawId: item.id,
        mediaType: mType,
        title: item.title,
        overview: item.overview,
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        rating: item.rating,
        releaseDate: item.releaseDate,
        releaseYear: item.releaseYear,
        genreIds: item.genreIds,
        genres: item.genres,
        source: 'tmdb',
        rankingDetails: { score: item.recommendation.score, reasons: [item.recommendation.reason] },
      } as RoninMediaRef;
    });
  }

  const fresh = candidates.filter((c) => !watchedKeys.has(c.id) && !dislikedKeys.has(c.id));
  const picks = (fresh.length > 0 ? fresh : candidates).slice(0, 6);
  if (picks.length === 0) return null;

  recordLiteMediaContext(picks);
  const top = picks[0];
  const reason = top.rankingDetails?.reasons?.[0] || 'trending and matched to your taste';
  const message = `I suggest **${top.title}**${top.releaseYear ? ` (${top.releaseYear})` : ''} — ${reason}.`;
  return {
    handled: true,
    message,
    spokenText: toSpokenText(`I suggest ${top.title}. It is ${reason}.`),
    mode: 'discover',
    avatarState: 'recommending',
    mediaResults: picks,
    suggestedActions: buildSingleTitleActions(top),
    toolCalls: [],
  };
}

// ============================================================================
// Main Dispatcher
// ============================================================================

export async function tryHandleRoninLite(
  rawMessage: string,
  intent: RoninIntent,
  activeContext?: RoninMediaRef[]
): Promise<RoninLiteResult | null> {
  const trimmed = (rawMessage || '').trim();
  if (!trimmed) return null;

  // Never hijack explicit comparisons, availability checks, diagnostics, library delegate queries, greetings, jokes, boredom, or ordinal commands
  if (
    intent.entities.action === 'get_watchlist' ||
    intent.entities.action === 'get_watch_history' ||
    intent.entities.comparisonType ||
    intent.entities.params?.ambiguousBest ||
    intent.entities.isAvailabilityQuery ||
    intent.entities.isDiagnosticQuery ||
    intent.entities.ordinalIndex !== undefined ||
    intent.entities.conversationalSubtype === 'greeting' ||
    intent.entities.conversationalSubtype === 'joke' ||
    intent.entities.conversationalSubtype === 'boredom'
  ) {
    return null;
  }

  // 1. Pronoun follow-ups ("open it", "play it")
  const pronounRes = await tryHandlePronounAction(trimmed, activeContext);
  if (pronounRes) return pronounRes;

  // 2. Library Stats ("how many movies saved/watched/for me?")
  if (parseLibraryStatsQuery(trimmed)) {
    return handleLibraryStats();
  }

  // 3. Episode / Season Counts
  const epTarget = parseEpisodeCountTarget(trimmed);
  if (epTarget) {
    return handleEpisodeCount(epTarget, activeContext);
  }

  // 4. Trending & Smart Suggestions
  const suggestRes = await tryHandleTrendingOrSuggest(trimmed);
  if (suggestRes) return suggestRes;

  // 5. Person Filmography (Director / Actor)
  const personQuery = parsePersonQuery(trimmed);
  if (personQuery) {
    const personRes = await handlePersonFilmography(personQuery);
    if (personRes) return personRes;
  }

  // 6. Media Details ("tell me about X", "details about X", "who directed X?")
  const detailsTarget = parseMediaDetailsTarget(trimmed);
  if (detailsTarget) {
    const detailsRes = await handleMediaDetails(detailsTarget, activeContext);
    if (detailsRes) return detailsRes;
  }

  // 7. Live Genre Discovery ("give me action movies", "sci-fi anime")
  const genreQuery = parseGenreFetchQuery(trimmed);
  if (genreQuery) {
    return handleGenreFetch(genreQuery);
  }

  return null;
}
