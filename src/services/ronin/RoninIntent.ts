/**
 * RONIN CORE v1.1.0 — Ronin Intent & Natural-Language Query Parser
 * Fast, deterministic query analysis, entity extraction, and mode classification.
 * NO LLM OR EXTERNAL API DEPENDENCIES.
 */

import type {
  RoninIntent,
  RoninIntentEntities,
  RoninMode,
  RoninSearchQuery,
  RoninStructuredCommand,
  RoninAction,
} from './RoninTypes';

const GENRE_CANONICAL_MAP: Record<string, string> = {
  'action': 'action',
  'comedy': 'comedy',
  'comedies': 'comedy',
  'sci-fi': 'sci-fi',
  'scifi': 'sci-fi',
  'science fiction': 'sci-fi',
  'horror': 'horror',
  'thriller': 'thriller',
  'thrillers': 'thriller',
  'psychological thriller': 'thriller',
  'psychological thrillers': 'thriller',
  'romance': 'romance',
  'romantic': 'romance',
  'drama': 'drama',
  'dramas': 'drama',
  'fantasy': 'fantasy',
  'mystery': 'mystery',
  'mysteries': 'mystery',
  'crime': 'crime',
  'adventure': 'adventure',
  'adventures': 'adventure',
  'animation': 'animation',
};

export const CONTROLLED_TYPO_MAP: Record<string, string> = {
  'scifi': 'sci-fi',
  'interstelar': 'interstellar',
  'solo levling': 'solo leveling',
  'actoin': 'action',
  'comdy': 'comedy',
  'openeheimer': 'oppenheimer',
  'oppenhiemer': 'oppenheimer',
};

/**
 * Normalizes query string: trims, lowercases, collapses whitespace,
 * and deterministically replaces known controlled typos.
 */
export function normalizeQuery(input: string): string {
  if (!input) return '';
  let normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');

  for (const [typo, correction] of Object.entries(CONTROLLED_TYPO_MAP)) {
    const escaped = typo.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    normalized = normalized.replace(regex, correction);
  }
  return normalized;
}

const FILLER_PHRASES = [
  'what should i watch',
  'find me something like',
  'something like',
  'similar to',
  'find me a',
  'find me an',
  'find me',
  'show me a',
  'show me an',
  'show me',
  'recommend me a',
  'recommend me an',
  'recommend me',
  'recommend a',
  'recommend an',
  'recommend',
  'i want to watch a',
  'i want to watch an',
  'i want to watch',
  'give me a',
  'give me an',
  'give me',
  'looking for a',
  'looking for an',
  'looking for',
  'tell me about',
  'what is',
  'who is',
  'find a',
  'find an',
  'find',
  'search for a',
  'search for an',
  'search for',
  'search',
];

/**
 * Extracts explicit or implied media type.
 */
function extractMediaType(input: string): { mediaType?: 'all' | 'movie' | 'tv' | 'anime'; rest: string } {
  let text = input;
  let mediaType: 'all' | 'movie' | 'tv' | 'anime' | undefined;

  // Check anime
  if (/\banime\b/i.test(text)) {
    mediaType = 'anime';
    text = text.replace(/\banime\b/gi, ' ');
  } else if (/\b(movies?|films?|cinema)\b/i.test(text)) {
    mediaType = 'movie';
    text = text.replace(/\b(movies?|films?|cinema)\b/gi, ' ');
  } else if (/\b(tv\s+shows?|television|tv\s+series|series|shows?)\b/i.test(text)) {
    mediaType = 'tv';
    text = text.replace(/\b(tv\s+shows?|television|tv\s+series|series|shows?)\b/gi, ' ');
  }

  // Clean episode/season references (e.g. "episode list", "episodes", "episode 1", "season 4") from query text
  // so downstream title searches match the canonical title without noise.
  // Note: "season" or "episode" alone does NOT force mediaType to 'tv', ensuring Anime and TV remain eligible.
  if (/\b(?:episode\s+list|episodes?\s*\d*|seasons?\s*\d*)\b/i.test(text)) {
    text = text.replace(/\b(?:episode\s+list|episodes?\s*\d*|seasons?\s*\d*)\b/gi, ' ');
  }

  return { mediaType, rest: text };
}

/**
 * Extracts 4-digit release year specifications (e.g., "from 2024", "in 2024", "released in 2024").
 */
function extractYear(input: string): { year?: string; rest: string } {
  let text = input;
  let year: string | undefined;

  const yearPattern = /\b(?:from|in|released\s+in|made\s+in)\s+([12][90]\d{2})\b/i;
  const match = text.match(yearPattern);
  if (match && match[1]) {
    year = match[1];
    text = text.replace(match[0], ' ');
  } else {
    // Lone year if clearly a year
    const loneYear = text.match(/\b([12][90]\d{2})\b/);
    if (loneYear && loneYear[1]) {
      year = loneYear[1];
      text = text.replace(loneYear[0], ' ');
    }
  }

  return { year, rest: text };
}

/**
 * Extracts rating constraints (e.g. "rated above 8", "score above 7.5", "below 6").
 */
function extractRating(input: string): { minimumRating?: number; maximumRating?: number; rest: string } {
  let text = input;
  let minimumRating: number | undefined;
  let maximumRating: number | undefined;

  // Minimum rating patterns
  const minPattern = /\b(?:rated\s+(?:above|over|at\s+least)|rating\s+(?:above|over)|score\s+(?:above|over)|at\s+least)\s+(\d+(?:\.\d+)?)\b/i;
  const minMatch = text.match(minPattern);
  if (minMatch && minMatch[1]) {
    minimumRating = parseFloat(minMatch[1]);
    text = text.replace(minMatch[0], ' ');
  }

  // Maximum rating patterns
  const maxPattern = /\b(?:rated\s+(?:under|below)|rating\s+(?:under|below)|below|under)\s+(\d+(?:\.\d+)?)\b/i;
  const maxMatch = text.match(maxPattern);
  if (maxMatch && maxMatch[1]) {
    maximumRating = parseFloat(maxMatch[1]);
    text = text.replace(maxMatch[0], ' ');
  }

  return { minimumRating, maximumRating, rest: text };
}

/**
 * Extracts excluded genres (e.g. "less romance", "no horror", "without comedy", "except romance").
 */
function extractExcludedGenres(input: string): { excludedGenres?: string[]; rest: string } {
  let text = input;
  const excluded: string[] = [];

  const excludePattern = /\b(?:less|no|without|except|excluding|no\s+more)\s+([a-z-]+)\b/gi;
  let match: RegExpExecArray | null;

  while ((match = excludePattern.exec(text)) !== null) {
    const rawWord = match[1].toLowerCase();
    const canon = GENRE_CANONICAL_MAP[rawWord];
    if (canon) {
      if (!excluded.includes(canon)) {
        excluded.push(canon);
      }
      text = text.replace(match[0], ' ');
    }
  }

  return { excludedGenres: excluded.length > 0 ? excluded : undefined, rest: text };
}

/**
 * Extracts positive genres from the text.
 */
function extractGenres(input: string, excludedList: string[] = []): { genres?: string[]; rest: string } {
  let text = input;
  const genres: string[] = [];

  const sortedEntries = Object.entries(GENRE_CANONICAL_MAP).sort((a, b) => b[0].length - a[0].length);
  for (const [kw, canon] of sortedEntries) {
    if (excludedList.includes(canon)) continue;

    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    if (regex.test(text)) {
      if (!genres.includes(canon)) {
        genres.push(canon);
      }
      text = text.replace(regex, ' ');
    }
  }

  return { genres: genres.length > 0 ? genres : undefined, rest: text };
}

/**
 * Extracts similarity targets (e.g. "like Interstellar", "similar to Solo Leveling").
 */
function extractSimilarity(input: string): { similarTo?: string; rest: string } {
  let text = input;
  let similarTo: string | undefined;

  const simPattern = /\b(?:similar\s+to|something\s+like|like)\s+([^,.;!?]+)/i;
  const match = text.match(simPattern);
  if (match && match[1]) {
    const target = match[1].trim();
    if (target.length > 1) {
      similarTo = target;
      text = text.replace(match[0], ' ');
    }
  }

  return { similarTo, rest: text };
}

/**
 * Cleans conversational filler words from remaining query string.
 */
function cleanRemainingText(input: string): string {
  let cleaned = input;

  for (const phrase of FILLER_PHRASES) {
    const regex = new RegExp(`\\b${phrase}\\b`, 'gi');
    cleaned = cleaned.replace(regex, ' ');
  }

  // Remove common punctuation or noise
  cleaned = cleaned.replace(/["'“”?.,!]/g, ' ');
  return cleaned.replace(/\s+/g, ' ').trim();
}

/**
 * Deterministic natural-language search query parser.
 * Converts freeform inputs into structured RoninSearchQuery.
 */
export function parseSearchQuery(rawInput: string): RoninSearchQuery {
  const rawQuery = (rawInput || '').trim();
  if (!rawQuery) {
    return {
      rawQuery: '',
      originalQuery: rawInput || '',
      normalizedQuery: '',
    };
  }

  const normalizedQuery = normalizeQuery(rawQuery);

  // 1. Quoted Title Extraction
  const quotedMatch = rawQuery.match(/["'“]([^"'”]+)["'”]/);
  let explicitTitle: string | undefined;
  let workingText = normalizedQuery;

  if (quotedMatch && quotedMatch[1]) {
    explicitTitle = quotedMatch[1].trim();
    workingText = workingText.replace(normalizeQuery(quotedMatch[0]), ' ');
  }

  // 2. Similarity extraction
  const { similarTo, rest: afterSim } = extractSimilarity(workingText);

  // 3. Media type extraction
  const { mediaType, rest: afterType } = extractMediaType(afterSim);

  // 4. Year extraction
  const { year, rest: afterYear } = extractYear(afterType);

  // 5. Rating extraction
  const { minimumRating, maximumRating, rest: afterRating } = extractRating(afterYear);

  // 6. Excluded genres
  const { excludedGenres, rest: afterExcl } = extractExcludedGenres(afterRating);

  // 7. Positive genres
  const { genres, rest: afterGenres } = extractGenres(afterExcl, excludedGenres);

  // 8. Clean leftover words to find subject title
  const remainingSubject = cleanRemainingText(afterGenres);

  const cleanText = explicitTitle || similarTo || (remainingSubject.length > 0 ? remainingSubject : undefined);

  return {
    rawQuery,
    originalQuery: rawInput,
    normalizedQuery,
    text: cleanText,
    mediaType,
    genres,
    excludedGenres,
    year,
    minimumRating,
    maximumRating,
    similarTo,
  };
}

const ORDINAL_WORD_MAP: Record<string, number> = {
  first: 0,
  '1st': 0,
  second: 1,
  '2nd': 1,
  third: 2,
  '3rd': 2,
  fourth: 3,
  '4th': 3,
  fifth: 4,
  '5th': 4,
  sixth: 5,
  '6th': 5,
  seventh: 6,
  '7th': 6,
  eighth: 7,
  '8th': 7,
  ninth: 8,
  '9th': 8,
  tenth: 9,
  '10th': 9,
};

const SUPPORTED_ORDINAL_ACTIONS: Record<string, 'open' | 'play' | 'add_to_watchlist' | 'remove_from_watchlist'> = {
  open: 'open',
  show: 'open',
  details: 'open',
  view: 'open',
  play: 'play',
  watch: 'play',
  start: 'play',
  add: 'add_to_watchlist',
  save: 'add_to_watchlist',
  put: 'add_to_watchlist',
  remove: 'remove_from_watchlist',
  delete: 'remove_from_watchlist',
};

function extractActionVerb(phrase: string, fullText?: string): {
  supportedAction?: 'open' | 'play' | 'add_to_watchlist' | 'remove_from_watchlist';
  unsupportedAction?: string;
} {
  const isWatchlist = fullText ? /\b(?:watchlist|watch\s*list|library)\b/i.test(fullText) : false;

  const cleaned = phrase
    .toLowerCase()
    .replace(/\b(?:please|could\s+you|can\s+you|would\s+you|i\s+want\s+to|i\s+would\s+like\s+to|ronin|for|me|to|my|from|in|on|into)\b/gi, ' ')
    .trim();

  if (!cleaned) return {};

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return {};

  // Check if any word matches a supported action
  for (const word of words) {
    if (word === 'open' || word === 'show' || word === 'details' || word === 'view') {
      if (!isWatchlist) return { supportedAction: 'open' };
    }
    if (word === 'play' || word === 'watch' || word === 'start') {
      return { supportedAction: 'play' };
    }
    if (word === 'add' || word === 'save' || word === 'put') {
      return { supportedAction: 'add_to_watchlist' };
    }
    if (word === 'remove' || (word === 'delete' && isWatchlist)) {
      return { supportedAction: 'remove_from_watchlist' };
    }
  }

  // If no word matched supported actions, the primary action verb is the first significant word
  const unsupported = words[0];
  return { unsupportedAction: unsupported };
}

/**
 * Bounded extractor for contextual ordinal commands (e.g. "open the second one", "play #1").
 * Strictly enforces positive action recognition: an ordinal is an argument, NOT an action.
 */
function extractOrdinalReference(input: string): {
  ordinalIndex?: number;
  action?: 'open' | 'play' | 'add_to_watchlist' | 'remove_from_watchlist';
  unsupportedAction?: string;
  rest: string;
} {
  const text = input.trim();
  const lower = text.toLowerCase();

  const pattern = /\b(?:the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|1st|2nd|3rd|4th|5th|6th|7th|8th|9th|10th|#\s*(\d+)|number\s*(\d+))\s*(?:one|chronicle|movie|show|anime|title)?\b/i;
  const match = lower.match(pattern);

  if (match) {
    const wordKey = match[1].replace(/\s+/g, '').toLowerCase();
    let index: number | undefined;

    if (ORDINAL_WORD_MAP[wordKey] !== undefined) {
      index = ORDINAL_WORD_MAP[wordKey];
    } else if (match[2] || match[3]) {
      const num = parseInt(match[2] || match[3], 10);
      if (!isNaN(num)) {
        if (num <= 0) {
          index = -1;
        } else {
          index = num - 1;
        }
      }
    }

    if (index !== undefined) {
      const before = text.slice(0, match.index).trim();
      const after = text.slice(match.index! + match[0].length).trim();
      const verbCandidate = `${before} ${after}`.trim();
      const { supportedAction, unsupportedAction } = extractActionVerb(verbCandidate, text);

      const rest = text.replace(match[0], ' ').trim();
      return {
        ordinalIndex: index,
        action: supportedAction,
        unsupportedAction,
        rest,
      };
    }
  }

  return { rest: text };
}

/**
 * Bounded extractor for comparison queries over active media context.
 * Supports natural phrasing and common English contractions (e.g. "which one's shortest", "what's shortest").
 */
function extractComparisonType(input: string): {
  comparisonType?: 'shortest' | 'longest' | 'highest_rated' | 'lowest_rated' | 'newest' | 'oldest';
  ambiguousBest?: boolean;
  rest: string;
} {
  const text = input.trim();
  const lower = text.toLowerCase();

  const pattern = /\b(?:which(?:\s+one)?|what)(?:'s|\s+is)\s+(?:the\s+)?(shortest|longest|highest\s+rated|highest-rated|top\s+rated|top-rated|lowest\s+rated|lowest-rated|newest|most\s+recent|oldest|best)\b/i;
  const match = lower.match(pattern);

  if (match && match[1]) {
    const term = match[1].replace(/\s+/g, ' ').toLowerCase();
    let comparisonType: 'shortest' | 'longest' | 'highest_rated' | 'lowest_rated' | 'newest' | 'oldest' | undefined;
    let ambiguousBest = false;

    if (term === 'shortest') {
      comparisonType = 'shortest';
    } else if (term === 'longest') {
      comparisonType = 'longest';
    } else if (term.includes('highest') || term.includes('top')) {
      comparisonType = 'highest_rated';
    } else if (term.includes('lowest')) {
      comparisonType = 'lowest_rated';
    } else if (term === 'newest' || term.includes('recent')) {
      comparisonType = 'newest';
    } else if (term === 'oldest') {
      comparisonType = 'oldest';
    } else if (term === 'best') {
      // Invariant: Do NOT silently map "best" to "highest rated"
      ambiguousBest = true;
    }

    return { comparisonType, ambiguousBest, rest: text.replace(match[0], ' ').trim() };
  }

  return { rest: text };
}

/**
 * Bounded extractor for availability queries (e.g. "Is Breaking Bad available?").
 */
function extractAvailabilityQuery(input: string): { isAvailabilityQuery?: boolean; targetTitle?: string; rest: string } {
  const text = input.trim();
  const lower = text.toLowerCase();

  const p1 = /\bis\s+(.+?)\s+(?:available|streaming|on\s+(?:here|roninplex))\b/i;
  const p2 = /\bcan\s+i\s+(?:stream|watch)\s+(.+?)(?:\s+on\s+(?:here|roninplex))?\b/i;
  const p3 = /\bdo\s+you\s+have\s+(.+?)(?:\s+available|\s+to\s+watch)?\b/i;

  const m1 = lower.match(p1);
  if (m1 && m1[1]) {
    const rawMatch = text.slice(m1.index! + 3, m1.index! + 3 + m1[1].length);
    const target = cleanRemainingText(rawMatch);
    if (target) return { isAvailabilityQuery: true, targetTitle: target, rest: '' };
  }

  const m2 = lower.match(p2);
  if (m2 && m2[1]) {
    const rawMatch = text.slice(m2.index! + m2[0].indexOf(m2[1]), m2.index! + m2[0].indexOf(m2[1]) + m2[1].length);
    const target = cleanRemainingText(rawMatch);
    if (target) return { isAvailabilityQuery: true, targetTitle: target, rest: '' };
  }

  const m3 = lower.match(p3);
  if (m3 && m3[1]) {
    const rawMatch = text.slice(m3.index! + 12, m3.index! + 12 + m3[1].length);
    const target = cleanRemainingText(rawMatch);
    if (target) return { isAvailabilityQuery: true, targetTitle: target, rest: '' };
  }

  return { rest: text };
}

/**
 * Bounded extractor for playback diagnostics (e.g. "Why can't this movie play?").
 */
function extractDiagnosticQuery(input: string): boolean {
  const lower = input.toLowerCase();
  return (
    /\bwhy\s+can'?t\s+this\s+(?:movie\s+|show\s+|anime\s+)?play\b/i.test(lower) ||
    /\bwhy\s+is(?:n'?t)?\s+(?:this|it)\s+playing\b/i.test(lower) ||
    /\bwhy\s+won'?t\s+(?:this|it)\s+play\b/i.test(lower) ||
    /\bplayback\s+(?:failure|error|problem|issue)\b/i.test(lower)
  );
}

/**
 * Bounded extractor for obvious conversational cues (greeting, boredom, jokes).
 */
function extractConversationalCue(input: string): 'greeting' | 'boredom' | 'joke' | undefined {
  const lower = input.toLowerCase().trim();
  if (
    /\b(?:tell\s+me\s+a\s+joke|tell\s+a\s+joke|make\s+me\s+laugh|say\s+something\s+funny|joke)\b/i.test(lower)
  ) {
    return 'joke';
  }
  if (
    /\b(?:i'?m|i\s+am)\s+bored\b/i.test(lower) ||
    /^(?:bored|i'm\s+bored|im\s+bored)[!.,\s]*$/i.test(lower)
  ) {
    return 'boredom';
  }
  if (
    /^(?:hey|hi|hello|greetings|yo)\s+ronin\b/i.test(lower) ||
    /^(?:hey|hi|hello|greetings|yo)[!.,\s]*$/i.test(lower)
  ) {
    return 'greeting';
  }
  return undefined;
}

export class RoninIntentClassifier {
  /**
   * Classifies user input into one of the 6 conceptual Ronin modes with structured query analysis.
   */
  public classify(rawInput: string): RoninIntent {
    const text = (rawInput || '').trim();
    if (!text) {
      return {
        mode: 'help',
        confidence: 0.5,
        query: '',
        searchQuery: { rawQuery: '' },
        entities: {},
        rawText: '',
      };
    }

    const lower = text.toLowerCase();
    const searchQuery = parseSearchQuery(text);
    const entities = this.buildEntities(text, lower, searchQuery);
    const command = parseCommand(text);

    // 0. Bounded Conversational & Contextual Extensions (Phase C & D)

    // 0.1 Ordinal Contextual Commands (e.g. "open the second one", "play #1", "add 2nd to watchlist")
    const ordinal = extractOrdinalReference(text);
    if (ordinal.ordinalIndex !== undefined) {
      entities.ordinalIndex = ordinal.ordinalIndex;
      entities.action = ordinal.action;
      entities.unsupportedAction = ordinal.unsupportedAction;
      return {
        mode: 'control',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.1b Watch History query (Phase D)
    if (/\b(?:what\s+have\s+i\s+watched|what\s+did\s+i\s+watch|watch\s+history|viewing\s+history|recently\s+watched|watched\s+recently)\b/i.test(lower)) {
      entities.action = 'get_watch_history';
      return {
        mode: 'explore',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.1c Show Watchlist query (Phase D)
    if (
      /\b(?:show|view|open|list|what(?:'s|\s+is)\s+on|see)\s+(?:my\s+)?(?:watchlist|watch\s+list)\b/i.test(lower) ||
      /^(?:my\s+)?(?:watchlist|watch\s+list)$/i.test(lower.trim())
    ) {
      entities.action = 'get_watchlist';
      return {
        mode: 'discover',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.1d Destructive Watchlist guard ("Delete my watchlist" -> safe 0-mutation reject)
    if (/\b(?:delete|clear|remove|wipe)\s+(?:all\s+)?(?:my\s+)?(?:watchlist|watch\s+list)\b/i.test(lower)) {
      entities.unsupportedAction = 'delete_watchlist';
      return {
        mode: 'help',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.2 Contextual Comparisons (e.g. "Which one is shortest?")
    const comparison = extractComparisonType(text);
    if (comparison.comparisonType || comparison.ambiguousBest) {
      entities.comparisonType = comparison.comparisonType;
      if (comparison.ambiguousBest) {
        entities.params = { ...(entities.params || {}), ambiguousBest: true };
      }
      return {
        mode: 'explore',
        confidence: 0.9,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.3 Availability Inquiries (e.g. "Is Breaking Bad available?")
    const availability = extractAvailabilityQuery(text);
    if (availability.isAvailabilityQuery && availability.targetTitle) {
      entities.isAvailabilityQuery = true;
      entities.title = availability.targetTitle;
      return {
        mode: 'explore',
        confidence: 0.9,
        query: availability.targetTitle,
        searchQuery: { ...searchQuery, text: availability.targetTitle, rawQuery: text },
        entities,
        rawText: text,
        command,
      };
    }

    // 0.4 Playback Diagnostics (e.g. "Why can't this movie play?")
    if (extractDiagnosticQuery(text)) {
      entities.isDiagnosticQuery = true;
      return {
        mode: 'help',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 0.5 Conversational Cues (Greetings, Boredom, Jokes)
    const cue = extractConversationalCue(text);
    if (cue === 'greeting') {
      entities.conversationalSubtype = 'greeting';
      return {
        mode: 'companion',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    } else if (cue === 'boredom') {
      entities.conversationalSubtype = 'boredom';
      return {
        mode: 'discover',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    } else if (cue === 'joke') {
      entities.conversationalSubtype = 'joke';
      return {
        mode: 'companion',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 1. Control Mode (Highest priority if actionable command detected)
    const controlKeywords = [
      'play', 'pause', 'resume', 'stop', 'mute', 'unmute',
      'subtitle', 'subtitles', 'audio', 'dub', 'sub', 'quality',
      'watchlist', 'library', 'settings', 'volume', 'fullscreen',
      'open', 'navigate to', 'go to'
    ];
    const isControlAction = controlKeywords.some(kw => {
      const regex = new RegExp(`\\b${kw}\\b`, 'i');
      return regex.test(lower);
    }) || (command.actions.length > 0 && (command.actions[0].type === 'playback' || command.actions[0].type === 'settings'));

    if (
      isControlAction &&
      (lower.startsWith('play ') || lower.startsWith('pause') || lower.startsWith('resume') ||
       lower.includes('add to watchlist') || lower.includes('remove from watchlist') ||
       lower.includes('open watchlist') || lower.includes('open my watchlist') ||
       lower.includes('go to watchlist') || lower.includes('open library') ||
       lower.includes('turn on subtitles') || lower.includes('subtitles on') ||
       lower.includes('turn off subtitles') || lower.includes('subtitles off') ||
       lower.includes('switch to dub') || lower.includes('switch to sub') ||
       lower.includes('change quality') || lower.includes('mute') || lower.includes('unmute') ||
       command.actions.length > 0)
    ) {
      return {
        mode: 'control',
        confidence: 0.95,
        query: searchQuery.text || text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 2. Journey Mode (Marathons, chronological viewing, multi-film arcs, thematic sequences)
    const journeyKeywords = [
      'journey', 'marathon', 'watch order', 'viewing order', 'chronological',
      'timeline', 'binge order', 'saga', 'all movies in order', 'where to start',
      'curated watch', 'progression', 'sequence'
    ];
    if (journeyKeywords.some(kw => lower.includes(kw))) {
      return {
        mode: 'journey',
        confidence: 0.9,
        query: searchQuery.text || entities.title || text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 3. Help Mode (Capability exploration, commands, about, tutorials)
    const helpKeywords = [
      'help', 'what can you do', 'who are you', 'how do i use',
      'how to use', 'how does ronin work', 'what is ronin',
      'how do i', 'how to', 'where is', 'what does this button do',
      'fullscreen', 'hotkey', 'shortcuts'
    ];
    if (helpKeywords.some(kw => lower.includes(kw))) {
      return {
        mode: 'help',
        confidence: 0.95,
        query: text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 4. Explore Mode (Factual queries, title-oriented deep-dives, directors, lore)
    const exploreKeywords = [
      'tell me about', 'what is the plot of', 'who directed', 'directed by',
      'starring', 'filmography', 'universe', 'cyberpunk', 'noir',
      'lore', 'behind the scenes', 'release date', 'synopsis'
    ];
    if (
      exploreKeywords.some(kw => lower.includes(kw)) ||
      (lower.startsWith('what is ') && !lower.includes('what is the best') && !lower.includes('what should i watch'))
    ) {
      return {
        mode: 'explore',
        confidence: 0.88,
        query: searchQuery.text || entities.title || text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 5. Discover Mode (Recommendations, serendipity, mood-based browsing, similar-to queries)
    const discoverKeywords = [
      'recommend', 'recommendation', 'suggest', 'what should i watch',
      'surprise me', 'pick something', 'tonight', 'give me a movie',
      'give me an anime', 'what to watch', 'good show', 'something fun',
      'find me', 'find', 'search for', 'search', 'like', 'similar to', 'movies rated', 'anime from'
    ];
    const hasMediaInquiry = Boolean(
      (searchQuery.text && searchQuery.mediaType && searchQuery.mediaType !== 'all') ||
      /\b(?:episode\s+list|episodes?|seasons?)\b/i.test(lower)
    );
    if (
      discoverKeywords.some(kw => lower.includes(kw)) ||
      searchQuery.genres ||
      searchQuery.similarTo ||
      searchQuery.minimumRating ||
      hasMediaInquiry
    ) {
      return {
        mode: 'discover',
        confidence: 0.9,
        query: searchQuery.text || text,
        searchQuery,
        entities,
        rawText: text,
        command,
      };
    }

    // 6. Companion Mode (Conversation, reviews, reflections, lore discussions)
    return {
      mode: 'companion',
      confidence: 0.75,
      query: text,
      searchQuery,
      entities,
      rawText: text,
      command,
    };
  }

  /**
   * Translates parsed query and free text into entity record.
   */
  private buildEntities(originalText: string, lowerText: string, sq: RoninSearchQuery): RoninIntentEntities {
    const entities: RoninIntentEntities = {
      mediaType: sq.mediaType || 'all',
      genres: sq.genres,
      genre: sq.genres?.[0],
      excludedGenres: sq.excludedGenres,
      year: sq.year,
      minimumRating: sq.minimumRating,
      maximumRating: sq.maximumRating,
      similarTo: sq.similarTo,
      title: sq.text,
    };

    // Mood extraction
    const moodMap: Record<string, string> = {
      'mind-bending': 'mind-bending',
      'mind bending': 'mind-bending',
      'psychological': 'mind-bending',
      'twist': 'mind-bending',
      'adrenaline': 'adrenaline',
      'action-packed': 'adrenaline',
      'rush': 'adrenaline',
      'feel-good': 'feel-good',
      'feel good': 'feel-good',
      'funny': 'feel-good',
      'wholesome': 'feel-good',
      'dark': 'dark-gritty',
      'gritty': 'dark-gritty',
      'noir': 'dark-gritty',
      'binge': 'binge-worthy',
      'binge-worthy': 'binge-worthy',
      'horror': 'edge-of-seat',
      'scary': 'edge-of-seat',
      'spine-chilling': 'edge-of-seat',
      'heartfelt': 'heartfelt',
      'emotional': 'heartfelt',
      'romance': 'heartfelt',
      'sad': 'heartfelt',
    };

    for (const [key, moodVal] of Object.entries(moodMap)) {
      if (lowerText.includes(key)) {
        entities.mood = moodVal;
        break;
      }
    }

    // Time context
    if (lowerText.includes('tonight')) entities.timeContext = 'tonight';
    else if (lowerText.includes('weekend')) entities.timeContext = 'weekend';
    else if (lowerText.includes('quick') || lowerText.includes('short')) entities.timeContext = 'quick';

    // Action extraction
    if (lowerText.includes('pause')) entities.action = 'pause';
    else if (lowerText.includes('stop')) entities.action = 'stop';
    else if (lowerText.includes('resume')) entities.action = 'resume';
    else if (lowerText.includes('next episode') || lowerText.includes('next ep')) entities.action = 'next';
    else if (lowerText.includes('previous episode') || lowerText.includes('prev episode') || lowerText.includes('go back an episode')) entities.action = 'previous';
    else if (/\b(?:seek|seek forward|seek back|seek backward|rewind|fast forward|jump forward|skip ahead|skip forward|skip back|skip backward|jump back|step back|seconds forward|seconds backward|s forward|s backward)\b/i.test(lowerText)) entities.action = 'seek';
    else if (/\bplay\b/i.test(lowerText) || (lowerText.includes('play') && !lowerText.includes('playback'))) entities.action = 'play';
    else if (lowerText.includes('watchlist')) entities.action = 'manage_watchlist';
    else if (lowerText.includes('subtitle') || lowerText.includes('subtitles')) entities.action = 'change_subtitles';
    else if (lowerText.includes('audio') || lowerText.includes('dub') || lowerText.includes('sub')) entities.action = 'change_audio';

    return entities;
  }
}

export const roninIntent = new RoninIntentClassifier();

export interface ParseRelativeSeekResult {
  success: boolean;
  seconds?: number;
  error?: string;
}

/**
 * Deterministic natural-language relative seek duration parser.
 * Supports forward/backward phrases, seconds/minutes units, and bounds checking (1 to 7200s).
 */
export function parseRelativeSeek(input: string): ParseRelativeSeekResult {
  const trimmed = (input || '').replace(/[.!?]+$/, '').trim();
  const lower = trimmed.toLowerCase();

  // Reject explicit negative numbers like "-10", "- 10"
  if (/-\s*\d/.test(lower)) {
    return { success: false, error: 'Negative seek values are not supported.' };
  }

  // Direction detection
  let isForward = false;
  let isBackward = false;

  const forwardPhrases = [
    'seek forward',
    'jump forward',
    'skip forward',
    'fast forward',
    'go forward',
    'step forward',
    'skip ahead',
    'jump ahead',
  ];
  const backwardPhrases = [
    'seek back',
    'seek backward',
    'skip backward',
    'jump back',
    'skip back',
    'go back',
    'step back',
    'rewind',
  ];

  for (const fp of forwardPhrases) {
    if (lower.includes(fp)) {
      isForward = true;
      break;
    }
  }
  for (const bp of backwardPhrases) {
    if (lower.includes(bp)) {
      isBackward = true;
      break;
    }
  }

  // Suffix directional patterns: "30 seconds forward", "10s backward", "15 sec back", "2 minutes ahead"
  if (!isForward && !isBackward) {
    if (/\b(?:forward|ahead)\b/i.test(lower)) {
      isForward = true;
    } else if (/\b(?:backward|back)\b/i.test(lower)) {
      isBackward = true;
    }
  }

  // Ambiguous if both or neither
  if ((isForward && isBackward) || (!isForward && !isBackward)) {
    return { success: false, error: 'Missing or ambiguous seek direction.' };
  }

  // Extract number and unit
  const unitPattern = /(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\b/i;
  const match = lower.match(unitPattern);

  if (!match) {
    return { success: false, error: 'Malformed or missing seek duration.' };
  }

  const numVal = parseFloat(match[1]);
  const rawUnit = (match[2] || '').toLowerCase();

  if (isNaN(numVal) || numVal <= 0) {
    return { success: false, error: 'Malformed seek duration.' };
  }

  let totalSeconds = numVal;
  if (['h', 'hr', 'hrs', 'hour', 'hours'].includes(rawUnit)) {
    totalSeconds = numVal * 3600;
  } else if (['m', 'min', 'mins', 'minute', 'minutes'].includes(rawUnit)) {
    totalSeconds = numVal * 60;
  } else if (['s', 'sec', 'secs', 'second', 'seconds'].includes(rawUnit) || rawUnit === '') {
    totalSeconds = numVal;
  } else if (['forward', 'ahead', 'backward', 'back'].includes(rawUnit)) {
    totalSeconds = numVal;
  } else {
    return { success: false, error: 'Malformed seek duration or unsupported unit.' };
  }

  totalSeconds = Math.round(totalSeconds);

  if (totalSeconds < 1 || totalSeconds > 7200) {
    return { success: false, error: 'Seek duration out of bounds (1 to 7200 seconds).' };
  }

  const finalSigned = isForward ? totalSeconds : -totalSeconds;
  return { success: true, seconds: finalSigned };
}

/**
 * Generates concise media assistant responses according to the TTS Response Policy.
 */
export function generateConciseResponse(options: {
  action: string;
  title?: string;
  season?: number;
  episode?: number;
  enabled?: boolean;
  language?: string;
  quality?: string;
  query?: string;
  mood?: string;
  seconds?: number;
  error?: string;
}): string {
  const { action, title, season, episode, enabled, language, quality, query, mood, seconds, error } = options;

  if (error) {
    return error;
  }

  switch (action) {
    case 'seek':
      if (seconds !== undefined) {
        const absSec = Math.abs(seconds);
        return seconds > 0
          ? `Skipping forward ${absSec} seconds.`
          : `Rewinding ${absSec} seconds.`;
      }
      return 'Seeking playback.';
    case 'next':
    case 'next_episode':
      return 'Playing next episode.';
    case 'previous':
    case 'previous_episode':
      return 'Playing previous episode.';
    case 'play':
      if (title && season && episode) {
        return `Playing ${title}, Season ${season}, Episode ${episode}.`;
      }
      if (title && episode) {
        return `Playing ${title}, Episode ${episode}.`;
      }
      return title ? `Playing ${title}.` : 'Playing media.';
    case 'resume':
      if (title && season && episode) {
        return `Resuming ${title}, Season ${season}, Episode ${episode}.`;
      }
      if (title && episode) {
        return `Resuming ${title}, Episode ${episode}.`;
      }
      return title ? `Resuming ${title}.` : 'Resuming playback.';
    case 'pause':
      return 'Pausing active playback.';
    case 'stop':
      return 'Playback stopped.';
    case 'subtitles':
      return enabled ? 'Subtitles are on.' : 'Subtitles turned off.';
    case 'audio':
      return `Audio set to ${language === 'dub' ? 'English dub' : language === 'sub' ? 'original sub' : language}.`;
    case 'quality':
      return `Quality set to ${quality}.`;
    case 'autoplay':
      return enabled ? 'Autoplay enabled.' : 'Autoplay disabled.';
    case 'search':
      return `Searching for ${query || 'media'}.`;
    case 'navigation':
    case 'navigate':
      return title ? `Opening ${title}.` : 'Navigating.';
    case 'watchlist':
      return 'Opening your Watchlist.';
    case 'help':
      return 'I am Ronin, your media intelligence assistant.';
    case 'recommend':
      return mood ? `Recommending ${mood} titles.` : 'Here are recommendations for you.';
    case 'clear_watched':
      return 'Watch history cleared.';
    case 'clear_history':
      return 'Search history cleared.';
    case 'reset_preferences':
      return 'Preferences reset to defaults.';
    default:
      return 'Command executed.';
  }
}

function parseSingleAction(clause: string): RoninAction | null {
  let cleanClause = clause.replace(/[.!?]+$/, '').trim();

  // Normalize conversational play wrappers to canonical "play ..."
  cleanClause = cleanClause.replace(
    /^(?:(?:can|could|would)\s+you\s+(?:please\s+)?play|let\s*(?:us|'s)\s+watch|put\s+on|stream(?:\s+the)?|start\s+playing|start\s+watching)\s+/i,
    'play '
  );
  if (/^start\s+(?!playing\b|watching\b|autoplay\b|subtitles?\b|captions?\b|audio\b|search\b|settings\b|history\b)/i.test(cleanClause)) {
    cleanClause = cleanClause.replace(/^start\s+/i, 'play ');
  }

  const lower = cleanClause.toLowerCase();

  // 1. Settings: Destructive
  if (/\b(?:clear\s+(?:my\s+)?watch\s+(?:history|stream|strm)|clear\s+watched)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'clear_watched',
      requiresConfirmation: true,
    };
  }
  if (/\b(?:clear\s+(?:my\s+)?search\s+history)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'clear_history',
      requiresConfirmation: true,
    };
  }
  if (/\b(?:reset\s+(?:all\s+)?(?:application\s+)?(?:my\s+)?(?:preferences|settings)(?:\s+to\s+defaults?)?)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'reset_preferences',
      requiresConfirmation: true,
    };
  }

  // 2. Settings: Subtitles & Captions
  if (/\b(?:turn\s+on\s+(?:subtitles?|captions?)|(?:subtitles?|captions?)\s+on|enable\s+(?:subtitles?|captions?))\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'subtitles',
      value: { enabled: true },
      requiresConfirmation: false,
    };
  }
  if (/\b(?:turn\s+off\s+(?:subtitles?|captions?)|(?:subtitles?|captions?)\s+off|disable\s+(?:subtitles?|captions?))\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'subtitles',
      value: { enabled: false },
      requiresConfirmation: false,
    };
  }

  // 3. Settings: Audio
  const audioMatch = lower.match(/\b(?:switch\s+(?:audio\s+)?(?:track\s+)?to\s+(dub|sub|english|japanese)|audio\s+(dub|sub|english|japanese))\b/i);
  if (audioMatch) {
    const lang = (audioMatch[1] || audioMatch[2]).toLowerCase();
    return {
      type: 'settings',
      setting: 'audio',
      value: { language: lang },
      requiresConfirmation: false,
    };
  }
  if (/\b(?:switch\s+audio|change\s+audio|audio\s+language)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'audio',
      value: undefined,
      requiresConfirmation: false,
    };
  }

  // 4. Settings: Quality / Resolution
  const qualityPattern = /\b(?:(?:set|change)\s+(?:video\s+)?(?:quality|resolution)\s+to\s+([0-9a-z_]+)|(?:quality|resolution)\s+(?:to\s+)?([0-9a-z_]+)|(?:stream|frame|play)?\s*(?:video\s+)?(?:in\s+)?([0-9a-z_]+)\s+resolution)\b/i;
  const qualityMatch = lower.match(qualityPattern);
  if (qualityMatch) {
    let qual = (qualityMatch[1] || qualityMatch[2] || qualityMatch[3] || '').toLowerCase().trim();
    if (qual === 'to') {
      const remaining = lower.slice((qualityMatch.index || 0) + qualityMatch[0].length).trim();
      const followMatch = remaining.match(/^([0-9a-z_]+)/i);
      qual = followMatch ? followMatch[1].toLowerCase() : '';
    }
    if (qual && qual !== 'to') {
      return {
        type: 'settings',
        setting: 'quality',
        value: { quality: qual },
        requiresConfirmation: false,
      };
    }
  }
  if (/\b(?:set\s+(?:video\s+)?quality|change\s+(?:video\s+)?quality|set\s+(?:video\s+)?resolution|change\s+(?:video\s+)?resolution|playback\s+quality)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'quality',
      value: undefined,
      requiresConfirmation: false,
    };
  }

  // 5. Settings: Autoplay
  if (/\b(?:enable\s+autoplay|autoplay\s+on|turn\s+on\s+autoplay)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'autoplay',
      value: { enabled: true },
      requiresConfirmation: false,
    };
  }
  if (/\b(?:disable\s+autoplay|autoplay\s+off|turn\s+off\s+autoplay)\b/i.test(lower)) {
    return {
      type: 'settings',
      setting: 'autoplay',
      value: { enabled: false },
      requiresConfirmation: false,
    };
  }

  // 6. Playback: Resume / Play / Continue Watching
  if (
    /^(?:resume|unpause|continue|play|start)(?:\s+(?:the\s+)?(?:playback|video|movie|stream))?$/i.test(lower) ||
    lower === 'continue watching' ||
    lower === 'continue' ||
    lower === 'play'
  ) {
    return {
      type: 'playback',
      action: 'resume',
    };
  }
  if (lower.startsWith('resume ') || lower.startsWith('continue watching ')) {
    const title = lower.startsWith('resume ')
      ? cleanClause.slice(7).trim()
      : cleanClause.slice(18).trim();
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: title || undefined,
      episodeReference: title ? { type: 'resume' } : undefined,
    };
  }

  // 7. Playback: Episode references
  // "play my last episode of Game of Thrones" / "play last watched of Attack on Titan"
  if (/\bplay\s+(?:my\s+)?last\s+(?:watched(?:\s+episode)?|episode)\s+of\s+(.+)/i.test(cleanClause)) {
    const m = cleanClause.match(/\bplay\s+(?:my\s+)?last\s+(?:watched(?:\s+episode)?|episode)\s+of\s+(.+)/i);
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: m ? m[1].replace(/[.!?,;]+$/, '').trim() : undefined,
      episodeReference: { type: 'last_watched' },
    };
  }

  // "play the latest episode of Bleach" / "play the latest available episode of Bleach"
  if (/\b(?:play\s+)?(?:the\s+)?(?:latest|newest)\s+(?:available\s+)?episode\s+of\s+(.+)/i.test(cleanClause)) {
    const m = cleanClause.match(/\b(?:play\s+)?(?:the\s+)?(?:latest|newest)\s+(?:available\s+)?episode\s+of\s+(.+)/i);
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: m ? m[1].replace(/[.!?,;]+$/, '').trim() : undefined,
      episodeReference: { type: 'latest_available' },
    };
  }

  // "play season 2 episode 5 of Breaking Bad" (with optional comma)
  const seasonEpMatch = cleanClause.match(/\b(?:(?:play|this\s+is|put\s+on)\s+)?season\s+(\d+)[,\s]+episode\s+(\d+)\s+of\s+(.+)/i);
  if (seasonEpMatch) {
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: seasonEpMatch[3].replace(/[.!?,;]+$/, '').trim(),
      episodeReference: {
        type: 'specific_episode',
        season: parseInt(seasonEpMatch[1], 10),
        episode: parseInt(seasonEpMatch[2], 10),
      },
    };
  }

  // "play Breaking Bad season 5 episode 14" (with optional comma)
  const seasonEpMatch2 = cleanClause.match(/\bplay\s+(.+?)\s+season\s+(\d+)[,\s]+episode\s+(\d+)/i);
  if (seasonEpMatch2) {
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: seasonEpMatch2[1].replace(/[.!?,;]+$/, '').trim(),
      episodeReference: {
        type: 'specific_episode',
        season: parseInt(seasonEpMatch2[2], 10),
        episode: parseInt(seasonEpMatch2[3], 10),
      },
    };
  }

  // "play episode 1 of Attack on Titan" or "play episode 5 of Attack on Titan"
  const specificEpMatch = cleanClause.match(/\b(?:(?:play|this\s+is)\s+)?(?:the\s+)?episode\s+(\d+)\s+of\s+(.+)/i);
  if (specificEpMatch) {
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: specificEpMatch[2].replace(/[.!?,;]+$/, '').trim(),
      episodeReference: {
        type: 'specific_episode',
        season: 1,
        episode: parseInt(specificEpMatch[1], 10),
      },
    };
  }

  // "play One Piece episode 1" or "play One Piece ep 5"
  const titleEpMatch = cleanClause.match(/\bplay\s+(.+?)\s+(?:episode|ep)\s+(\d+)\b/i);
  if (titleEpMatch) {
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: titleEpMatch[1].replace(/[.!?,;]+$/, '').trim(),
      episodeReference: {
        type: 'specific_episode',
        season: 1,
        episode: parseInt(titleEpMatch[2], 10),
      },
    };
  }

  // "play the first episode of Attack on Titan"
  const firstEpMatch = cleanClause.match(/^(?:play\s+)?(?:the\s+)?first\s+episode\s+of\s+(.+)/i);
  if (firstEpMatch) {
    return {
      type: 'playback',
      action: 'play',
      mediaQuery: firstEpMatch[1].replace(/[.!?,;]+$/, '').trim(),
      episodeReference: { type: 'first_episode' },
    };
  }

  // Next episode: "next episode", "play next episode", "play the next episode", "skip to next episode", "skip to the next episode"
  if (/^(?:(?:play|skip\s+to|go\s+to)\s+)?(?:the\s+)?next\s+episode$/i.test(lower)) {
    return {
      type: 'playback',
      action: 'next',
    };
  }

  // Previous episode: "previous episode", "play previous episode", "play the previous episode", "go back an episode", "go back one episode"
  if (/^(?:(?:play|skip\s+to|go\s+to)\s+)?(?:the\s+)?previous\s+episode$|^(?:go\s+back\s+(?:an|one)\s+episode)$/i.test(lower)) {
    return {
      type: 'playback',
      action: 'previous',
    };
  }

  // Relative seek: "jump forward 30 seconds", "skip ahead 45s", "rewind 15s", "30 seconds forward", etc.
  if (
    /\b(?:seek|seek\s+forward|seek\s+back|seek\s+backward|rewind|fast\s+forward|jump\s+forward|skip\s+ahead|skip\s+forward|jump\s+back|skip\s+back|skip\s+backward|step\s+back)\b/i.test(lower) ||
    /\b\d+(?:\.\d+)?\s*(?:seconds?|secs?|s|minutes?|mins?|m)?\s*(?:forward|ahead|backward|back)\b/i.test(lower) ||
    /\b(?:forward|ahead|backward|back)\s*\d+(?:\.\d+)?\s*(?:seconds?|secs?|s|minutes?|mins?|m)\b/i.test(lower)
  ) {
    const seekRes = parseRelativeSeek(cleanClause);
    if (seekRes.success && seekRes.seconds !== undefined) {
      return {
        type: 'playback',
        action: 'seek',
        seconds: seekRes.seconds,
      };
    }
    // Explicitly matched a seek attempt but malformed/invalid/out-of-bounds
    return null;
  }

  // "play [mediaQuery]"
  if (lower.startsWith('play ')) {
    const mediaQuery = cleanClause.slice(5).replace(/[.!?,;]+$/, '').trim();
    return {
      type: 'playback',
      action: 'play',
      mediaQuery,
    };
  }

  // "I want to watch [mediaQuery]", "watch [mediaQuery]"
  const watchMatch = cleanClause.match(/^(?:(?:i\s+(?:want|would\s+like)\s+to\s+watch|let's\s+watch)\s+|watch\s+(?:anime\s+)?)(?!watchlist\b|watch\s+list\b|settings\b|home\b)(.+)/i);
  if (watchMatch) {
    const mediaQuery = watchMatch[1].replace(/[.!?,;]+$/, '').trim();
    return {
      type: 'playback',
      action: 'play',
      mediaQuery,
    };
  }

  // "pause"
  if (/^pause(?:\s+(?:the\s+)?(?:playback|video|movie|show))?$/i.test(lower)) {
    return {
      type: 'playback',
      action: 'pause',
    };
  }

  // "stop"
  if (/^(?:stop|stop\s+playback|stop\s+video|stop\s+the\s+video|stop\s+the\s+show|stop\s+the\s+movie|halt\s+playback|halt\s+the\s+movie)$/i.test(lower)) {
    return {
      type: 'playback',
      action: 'stop',
    };
  }

  // Search: "search anime", "search Christopher Nolan", "search sci-fi movies", "search for Oppenheimer", "find Oppenheimer"
  const searchMatch = clause.match(/\b(?:search\s+(?:for\s+)?|find\s+)(?!me\s+)(.+)/i);
  if (searchMatch) {
    const query = searchMatch[1].replace(/[.!?,;]+$/, '').trim();
    if (query && !/^(?:something|anything|a\s+movie|an\s+anime)/i.test(query)) {
      return {
        type: 'search',
        query,
        mediaType: 'all',
      };
    }
  }

  // Open media details: "open Oppenheimer details", "open Breaking Bad"
  if (/\bopen\s+(.+?)\s+details\b/i.test(clause)) {
    const m = clause.match(/\bopen\s+(.+?)\s+details\b/i);
    const media = m ? m[1].replace(/[.!?,;]+$/, '').trim() : '';
    return {
      type: 'navigation',
      action: 'media_details',
      path: `/search?q=${encodeURIComponent(media)}`,
      mediaQuery: media,
    };
  }
  if (/\b(?:open|show)\s+(?!watchlist\b|watch\s+list\b|settings\b|home\b|anime\b|movies?\b|tv\b|subtitles?\b)(.+)/i.test(clause)) {
    const m = clause.match(/\b(?:open|show)\s+(.+)/i);
    const media = m ? m[1].replace(/[.!?,;]+$/, '').trim() : '';
    if (media) {
      return {
        type: 'navigation',
        action: 'media_details',
        path: `/search?q=${encodeURIComponent(media)}`,
        mediaQuery: media,
      };
    }
  }

  // Watchlist: "open watchlist", "view watchlist", "go to watchlist", "open watch list", "view watch list"
  if (/\b(?:open|show|view|go\s+to)\s+(?:my\s+)?(?:watchlist|watch\s+list)\b/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'watchlist',
      path: '/watchlist',
    };
  }
  const addWatchlistMatch = cleanClause.match(/\b(?:add|save)\s+(?:(.+?)\s+to\s+(?:my\s+)?(?:watchlist|watch\s+list)|to\s+(?:my\s+)?(?:watchlist|watch\s+list))\b/i);
  if (addWatchlistMatch) {
    let rawMedia: string | undefined = addWatchlistMatch[1]?.trim();
    // Filter out generic references: "this", "this title", "this movie", "this show", "it"
    if (rawMedia && /^(?:this(?:\s+(?:title|movie|show|series|anime|video))?|it)$/i.test(rawMedia)) {
      rawMedia = undefined;
    }
    return {
      type: 'watchlist',
      action: 'add',
      path: '/watchlist',
      mediaQuery: rawMedia || undefined,
    };
  }
  const removeWatchlistMatch = cleanClause.match(/\b(?:remove|delete)\s+(?:(.+?)\s+(?:from|off)\s+(?:my\s+)?(?:watchlist|watch\s+list)|from\s+(?:my\s+)?(?:watchlist|watch\s+list))\b/i);
  if (removeWatchlistMatch) {
    let rawMedia: string | undefined = removeWatchlistMatch[1]?.trim();
    if (rawMedia && /^(?:this(?:\s+(?:title|movie|show|series|anime|video))?|it)$/i.test(rawMedia)) {
      rawMedia = undefined;
    }
    return {
      type: 'watchlist',
      action: 'remove',
      path: '/watchlist',
      mediaQuery: rawMedia || undefined,
    };
  }

  // Navigation Home: "go to home", "open home", "go home", "navigate to home", "take me to the home page", "home page"
  if (/^(?:(?:go\s+to|navigate\s+to|take\s+me\s+to|open)\s+(?:the\s+)?home(?:\s+page)?|(?:go\s+)?home(?:\s+page)?|take\s+me\s+home)$/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'home',
      path: '/',
    };
  }

  // Navigation Settings: "open settings", "go to settings", "navigate to settings"
  if (/\b(?:open|show|view|go\s+to|navigate\s+to)\s+settings\b/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'settings',
      path: '/settings',
    };
  }

  // Navigation Anime: "open anime", "go to anime", "navigate to anime"
  if (/\b(?:open|show|view|go\s+to|navigate\s+to)\s+anime\b/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'anime',
      path: '/anime',
    };
  }

  // Navigation Movies: "open movies", "go to movies", "navigate to movies"
  if (/\b(?:open|show|view|go\s+to|navigate\s+to)\s+movies\b/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'movies',
      path: '/movies',
    };
  }

  // Navigation TV Shows: "open tv", "open tv shows", "go to tv", "navigate to tv"
  if (/\b(?:open|show|view|go\s+to|navigate\s+to)\s+(?:tv|tv\s+shows?)\b/i.test(lower)) {
    return {
      type: 'navigation',
      action: 'tv',
      path: '/tv',
    };
  }

  // Help queries: "help", "what can you do", "who are you"
  if (/\b(?:what\s+can\s+you\s+do|who\s+are\s+you|help(?:\s+me)?|how\s+does\s+ronin\s+work)\b/i.test(lower)) {
    return {
      type: 'help',
      action: 'help',
    };
  }

  return null;
}

export function parseCommand(input: string): RoninStructuredCommand {
  const rawInput = (input || '').trim();
  if (!rawInput) {
    return {
      rawInput,
      actions: [],
      confidence: 0,
      isMultiAction: false,
      requiresConfirmation: false,
    };
  }

  // Strip wake phrase if present at start: "ronin,", "hey ronin,", "ronin "
  let cleaned = rawInput.replace(/^(?:hey\s+)?ronin[,\s]+/i, '').trim();

  // Check forbidden commands
  const forbiddenPatterns = [
    /\b(?:delete\s+everything|format\s+[c-z]:|rm\s+-rf)\b/i,
    /\b(?:system\s+shutdown|force\s+reboot|shutdown|reboot)\b/i,
    /:\(\)\{\s*:\|:&\s*\};:/,
    /\b(?:run\s+(?:this\s+)?powershell|powershell\s+script|cmd\.exe|bash\s+script)\b/i,
    /\b(?:dump\s+credentials|access\s+token|steal\s+passwords)\b/i,
    /\b(?:download\s+(?:binary|executable)|install\s+(?:binary|model))\b/i,
  ];

  for (const pattern of forbiddenPatterns) {
    if (pattern.test(cleaned)) {
      return {
        rawInput,
        actions: [],
        confidence: 0.99,
        isMultiAction: false,
        requiresConfirmation: false,
        isForbidden: true,
        rejectionReason: 'Command rejected by policy: Unauthorized operation.',
      };
    }
  }

  // Multi-action clause splitting
  const clauseDelim = /(?:,\s*(?:and|then)\s*|,\s*(?=(?:turn|set|enable|disable|play|resume|stop|switch|clear|reset|navigate|save|put|stream|seek|rewind|jump|skip)\b)|\s+and\s+(?=(?:turn|set|enable|disable|play|resume|stop|switch|clear|reset|navigate|save|put|stream|seek|rewind|jump|skip)\b))/i;
  const rawClauses = cleaned.split(clauseDelim).map(s => s.trim()).filter(Boolean);

  const actions: RoninAction[] = [];
  let requiresConfirmation = false;
  let confirmationPrompt: string | undefined;

  for (const clause of rawClauses) {
    const action = parseSingleAction(clause);
    if (action) {
      actions.push(action);
      if (action.type === 'settings' && action.requiresConfirmation) {
        requiresConfirmation = true;
        if (action.setting === 'clear_watched') {
          confirmationPrompt = 'Are you sure you want to clear your watch history?';
        } else if (action.setting === 'clear_history') {
          confirmationPrompt = 'Are you sure you want to clear your search history?';
        } else if (action.setting === 'reset_preferences') {
          confirmationPrompt = 'Are you sure you want to reset all preferences to defaults?';
        }
      }
    }
  }

  return {
    rawInput,
    actions,
    confidence: actions.length > 0 ? 0.95 : 0.5,
    isMultiAction: actions.length > 1,
    requiresConfirmation,
    confirmationPrompt,
  };
}
