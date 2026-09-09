/**
 * RONIN CORE v1.1.0 — Ronin Intent & Natural-Language Query Parser
 * Fast, deterministic query analysis, entity extraction, and mode classification.
 * NO LLM OR EXTERNAL API DEPENDENCIES.
 */

import {
  RoninIntent,
  RoninIntentEntities,
  RoninMode,
  RoninSearchQuery,
} from './RoninTypes';

const GENRE_CANONICAL_MAP: Record<string, string> = {
  'action': 'action',
  'comedy': 'comedy',
  'sci-fi': 'sci-fi',
  'scifi': 'sci-fi',
  'science fiction': 'sci-fi',
  'horror': 'horror',
  'thriller': 'thriller',
  'romance': 'romance',
  'romantic': 'romance',
  'drama': 'drama',
  'fantasy': 'fantasy',
  'mystery': 'mystery',
  'crime': 'crime',
  'adventure': 'adventure',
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
  'search for',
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

  // Clean season references (e.g. "season 4", "season 2", "seasons") from query text
  // so downstream title searches match the canonical title without noise.
  // Note: "season" alone does NOT force mediaType to 'tv', ensuring Anime and TV remain eligible.
  if (/\bseasons?\s*\d*\b/i.test(text)) {
    text = text.replace(/\bseasons?\s*\d*\b/gi, ' ');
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

  for (const [kw, canon] of Object.entries(GENRE_CANONICAL_MAP)) {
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
    });

    if (
      isControlAction &&
      (lower.startsWith('play ') || lower.startsWith('pause') || lower.startsWith('resume') ||
       lower.includes('add to watchlist') || lower.includes('remove from watchlist') ||
       lower.includes('open watchlist') || lower.includes('open my watchlist') ||
       lower.includes('go to watchlist') || lower.includes('open library') ||
       lower.includes('turn on subtitles') || lower.includes('subtitles on') ||
       lower.includes('turn off subtitles') || lower.includes('subtitles off') ||
       lower.includes('switch to dub') || lower.includes('switch to sub') ||
       lower.includes('change quality') || lower.includes('mute') || lower.includes('unmute'))
    ) {
      return {
        mode: 'control',
        confidence: 0.95,
        query: searchQuery.text || text,
        searchQuery,
        entities,
        rawText: text,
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
      };
    }

    // 5. Discover Mode (Recommendations, serendipity, mood-based browsing, similar-to queries)
    const discoverKeywords = [
      'recommend', 'recommendation', 'suggest', 'what should i watch',
      'surprise me', 'pick something', 'tonight', 'give me a movie',
      'give me an anime', 'what to watch', 'good show', 'something fun',
      'find me', 'like', 'similar to', 'movies rated', 'anime from'
    ];
    if (
      discoverKeywords.some(kw => lower.includes(kw)) ||
      searchQuery.genres ||
      searchQuery.similarTo ||
      searchQuery.minimumRating
    ) {
      return {
        mode: 'discover',
        confidence: 0.9,
        query: searchQuery.text || text,
        searchQuery,
        entities,
        rawText: text,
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
    if (lowerText.includes('play')) entities.action = 'play';
    else if (lowerText.includes('pause')) entities.action = 'pause';
    else if (lowerText.includes('resume')) entities.action = 'resume';
    else if (lowerText.includes('watchlist')) entities.action = 'manage_watchlist';
    else if (lowerText.includes('subtitle') || lowerText.includes('subtitles')) entities.action = 'change_subtitles';
    else if (lowerText.includes('audio') || lowerText.includes('dub') || lowerText.includes('sub')) entities.action = 'change_audio';

    return entities;
  }
}

export const roninIntent = new RoninIntentClassifier();
