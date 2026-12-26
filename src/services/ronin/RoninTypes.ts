/**
 * RONIN CORE v1.1.0 — Unified Type Definitions
 * Contracts, models, and interfaces for the Ronin intelligence subsystem.
 */

import { UserPreferences, WatchlistItem, WatchedItem, PlaybackProgress, SearchHistoryItem } from '../../types/user';
import { RoninAvatarState } from '../../components/ronin/RoninAvatar';
import type { RoninStructuredCommand } from './RoninCommandTypes';

/**
 * @deprecated Retired voice state contract preserved for backward compatibility (Phase B).
 */
export type RoninVoiceState =
  | 'idle'
  | 'greeting'
  | 'thinking'
  | 'talking'
  | 'recommending'
  | 'curious'
  | 'excited'
  | 'serious'
  | 'warning'
  | 'success'
  | 'error'
  | 'farewell';

export type { RoninAvatarState };
export * from './RoninCommandTypes';

// ==========================================
// 1. Media ID & Reference Architecture
// ==========================================

export type RoninMediaNamespace = 'movie' | 'tv' | 'anime';

export type RoninMediaId = `${RoninMediaNamespace}:${string}`;

/**
 * Creates a type-safe namespaced Ronin media identifier (e.g., 'movie:550', 'anime:1429').
 */
export function toRoninMediaId(namespace: RoninMediaNamespace, rawId: string | number): RoninMediaId {
  return `${namespace}:${String(rawId)}` as RoninMediaId;
}

/**
 * Parses a namespaced Ronin media identifier back into its namespace and raw ID.
 */
export function parseRoninMediaId(id: string): { namespace: RoninMediaNamespace; rawId: string } | null {
  if (!id || typeof id !== 'string') return null;
  const colonIndex = id.indexOf(':');
  if (colonIndex === -1) return null;
  
  const namespace = id.slice(0, colonIndex) as RoninMediaNamespace;
  const rawId = id.slice(colonIndex + 1);

  if (namespace !== 'movie' && namespace !== 'tv' && namespace !== 'anime') {
    return null;
  }
  if (!rawId) return null;

  return { namespace, rawId };
}

/**
 * Detailed explainability breakdown for deterministic ranking.
 */
export interface RoninRankingDetails {
  score: number;
  reasons: string[];
}

/**
 * Canonical unified media reference representation in Ronin Core.
 */
export interface RoninMediaRef {
  id: RoninMediaId;
  rawId: string | number;
  mediaType: 'movie' | 'tv' | 'anime';
  title: string;
  originalTitle?: string;
  overview?: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  rating?: number;
  voteCount?: number;
  releaseDate?: string;
  releaseYear?: string;
  genres?: string[];
  genreIds?: number[];
  isAdult?: boolean;
  source: 'tmdb' | 'anime';
  score?: number;
  runtimeMinutes?: number;
  trailerKey?: string;
  rankingDetails?: RoninRankingDetails;
  rawItem?: any;
  metadata?: Record<string, unknown>;
}

// ==========================================
// 2. Conceptual Modes & Intent
// ==========================================

export type RoninMode =
  | 'discover'   // Serendipitous finding, browsing, "surprise me", recommendations
  | 'explore'    // Deep-diving into titles, directors, franchises, lore, factual search
  | 'journey'    // Curated marathons, chronological watching, narrative progressions
  | 'control'    // Command & playback actions, library/settings adjustments
  | 'companion'  // Discussion, lore analysis, episode reflection, entertainment chat
  | 'help';      // Help and capability explanations

export interface RoninIntentEntities {
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
  genre?: string;
  genres?: string[];
  excludedGenres?: string[];
  mood?: string;
  title?: string;
  actor?: string;
  director?: string;
  year?: string;
  minimumRating?: number;
  maximumRating?: number;
  similarTo?: string;
  timeContext?: 'tonight' | 'weekend' | 'quick';
  action?: string;
  targetId?: string;
  ordinalIndex?: number; // 0-indexed position (e.g. 0 for first, 1 for second)
  unsupportedAction?: string; // Captured unsupported or unrecognized action verb
  comparisonType?: 'shortest' | 'longest' | 'highest_rated' | 'lowest_rated' | 'newest' | 'oldest';
  isAvailabilityQuery?: boolean;
  isDiagnosticQuery?: boolean;
  conversationalSubtype?: 'greeting' | 'boredom' | 'joke' | 'general';
  isAmbiguous?: boolean;
  params?: Record<string, unknown>;
}

export interface RoninIntent {
  mode: RoninMode;
  confidence: number;
  query?: string;
  searchQuery?: RoninSearchQuery;
  entities: RoninIntentEntities;
  rawText: string;
  command?: RoninStructuredCommand;
}

// ==========================================
// 3. User Memory & Storage Snapshot
// ==========================================

export interface RoninUserMemory {
  timestamp: number;
  preferences: UserPreferences;
  watchlist: WatchlistItem[];
  watchlistNamespacedIds: string[];
  watched: WatchedItem[];
  watchedNamespacedIds: string[];
  continueWatching: PlaybackProgress[];
  likedMediaIds: string[];
  dislikedMediaIds: string[];
  topFavoriteGenres: number[];
  searchHistory?: SearchHistoryItem[];
}

// ==========================================
// 4. Chat & Interaction Contracts
// ==========================================

export const RoninAvailabilityStatus = {
  FOUND_IN_CATALOG: 'FOUND_IN_CATALOG',
  STREAMING_AVAILABILITY_CONFIRMED: 'STREAMING_AVAILABILITY_CONFIRMED',
  STREAMING_AVAILABILITY_UNKNOWN: 'STREAMING_AVAILABILITY_UNKNOWN',
  NOT_FOUND_IN_AUTHORITATIVE_CATALOG: 'NOT_FOUND_IN_AUTHORITATIVE_CATALOG',
} as const;

export type RoninAvailabilityStatus = (typeof RoninAvailabilityStatus)[keyof typeof RoninAvailabilityStatus];

export interface RoninChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: number;
}

export interface RoninSuggestedAction {
  label: string;
  type: 'search' | 'recommend' | 'navigate' | 'play' | 'tool';
  payload: Record<string, unknown>;
}

export interface RoninChatRequest {
  message: string;
  history?: RoninChatMessage[];
  mode?: RoninMode;
  mediaContext?: RoninMediaRef;
  activeMediaContext?: RoninMediaRef[];
  userState?: Partial<RoninUserMemory>;
}

export interface RoninChatResponse {
  message: string;
  mode: RoninMode;
  intent: RoninIntent;
  suggestedActions?: RoninSuggestedAction[];
  mediaResults?: RoninMediaRef[];
  availabilityStatus?: RoninAvailabilityStatus;
  toolCalls?: RoninToolCall[];
  avatarState?: RoninAvatarState;
  /**
   * @deprecated Retired voice metadata. Always disabled in production (Phase B).
   */
  voice?: {
    enabled: boolean;
    state?: RoninVoiceState;
  };
  journey?: RoninJourney;
  modelUsed: string;
  executionTimeMs: number;
}

// ==========================================
// 5. Search Contracts & Query Model
// ==========================================

export interface RoninSearchQuery {
  rawQuery: string;
  originalQuery?: string;
  normalizedQuery?: string;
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

export interface RoninSearchRequest {
  query?: string;
  searchQuery?: RoninSearchQuery;
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
  limit?: number;
  allowAdult?: boolean;
}

export interface RoninSearchResponse {
  query: string;
  searchQuery?: RoninSearchQuery;
  results: RoninMediaRef[];
  totalResults: number;
  sources: {
    tmdbMovies: number;
    tmdbTv: number;
    anime: number;
  };
}

// ==========================================
// 6. Recommendation Contracts
// ==========================================

export interface RoninRecommendRequest {
  mood?: string;
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
  genreId?: number;
  limit?: number;
  maxMinutes?: number;
  candidates?: (RoninMediaRef | unknown)[];
}

export interface RoninScoredRecommendation {
  media: RoninMediaRef;
  score: number;
  reason: string;
  breakdown: {
    genreMatch: number;
    ratingWeight: number;
    actorDirectorMatch: number;
    similarityBonus: number;
  };
}

export interface RoninRecommendResponse {
  recommendations: RoninScoredRecommendation[];
  pickTonight?: RoninScoredRecommendation | null;
  mode: string;
  appliedMood?: string;
}

// ==========================================
// 7. Viewing Journey Contracts
// ==========================================

export interface RoninJourneyItem {
  media: RoninMediaRef;
  order: number;
  stageName: string;
  reason: string;
  transitionMood?: string;
}

export interface RoninJourney {
  id: string;
  title: string;
  description: string;
  theme: string;
  mediaType: 'movie' | 'tv' | 'anime' | 'mixed';
  items: RoninJourneyItem[];
  totalRuntimeMinutes?: number;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

// ==========================================
// 8. Tool Definition & Execution Contracts
// ==========================================

export type RoninToolName =
  | 'search_media'
  | 'open_media'
  | 'play'
  | 'pause'
  | 'resume'
  | 'seek'
  | 'next_episode'
  | 'previous_episode'
  | 'change_audio'
  | 'change_subtitles'
  | 'change_quality'
  | 'manage_watchlist'
  | 'manage_library'
  | 'navigate_app'
  | 'manage_roninplex_settings'
  | 'create_journeys'
  | 'add_to_watchlist'
  | 'remove_from_watchlist'
  | 'get_watchlist'
  | 'get_watch_history';

export interface RoninToolCall {
  id: string;
  name: RoninToolName;
  args: Record<string, unknown>;
}

export interface RoninToolResult {
  toolCallId: string;
  name: RoninToolName;
  success: boolean;
  data?: unknown;
  error?: string;
}

export interface RoninToolDefinition {
  name: RoninToolName;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

// ==========================================
// ==========================================
// 9. Model Adapter & Runtime Abstraction
// ==========================================

export type RoninModelStatus =
  | 'uninitialized'
  | 'initializing'
  | 'ready'
  | 'generating'
  | 'available'
  | 'unavailable'
  | 'error'
  | 'disposed';

export interface RoninModelInfo {
  id: string;
  name: string;
  format: 'gguf' | 'onnx' | 'mock' | 'custom' | 'deterministic';
  path?: string;
  contextSize?: number;
  quantization?: string;
  runtimeType: 'in-process' | 'sidecar' | 'worker' | 'mock' | 'deterministic';
  estimatedMemoryRequirementMb?: number;
  capabilities?: {
    chat: boolean;
    tools: boolean;
    streaming: boolean;
  };
}

export interface RoninModelConfig {
  modelId?: string;
  modelName?: string;
  modelFormat?: 'gguf' | 'onnx' | 'mock' | 'custom';
  modelPath?: string;
  contextSize?: number;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  enabled?: boolean;
  preferredModel?: string;
  device?: 'auto' | 'cpu' | 'gpu';
  threads?: number;
}

export interface RoninGenerationRequest {
  messages: RoninChatMessage[];
  systemPrompt?: string;
  tools?: RoninToolDefinition[];
  context?: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
}

export type RoninModelPrompt = RoninGenerationRequest;

export interface RoninGenerationResult {
  content: string;
  toolCalls?: RoninToolCall[];
  finishReason?: 'stop' | 'tool_calls' | 'length' | 'error' | 'cancelled' | 'timeout';
  latencyMs?: number;
  modelId?: string;
  tokenUsage?: {
    prompt: number;
    completion: number;
    total: number;
  };
  error?: string;
  raw?: unknown;
}

export type RoninModelOutput = RoninGenerationResult;

export interface IRoninModelAdapter {
  readonly id: string;
  readonly name: string;
  readonly status?: RoninModelStatus;
  readonly isAvailable: boolean | (() => Promise<boolean> | boolean);
  initialize?(): Promise<void>;
  generate(request: RoninGenerationRequest): Promise<RoninGenerationResult>;
  dispose?(): Promise<void>;
  getModelInfo?(): RoninModelInfo;
}

// ==========================================
// 10. Semantic Memory & Embedding Abstraction
// ==========================================

export type RoninMemoryCategory =
  | 'user_preference'
  | 'recommendation_preference'
  | 'correction'
  | 'conversation'
  | 'journey_preference';

export type RoninEmbedding = number[];

export interface RoninMemoryRecord {
  id: string;
  text: string;
  embedding?: RoninEmbedding;
  createdAt: number;
  updatedAt: number;
  source: 'user_explicit' | 'ronin_core' | 'system';
  category: RoninMemoryCategory;
  metadata?: Record<string, unknown>;
}

export interface RoninMemorySearchResult {
  record: RoninMemoryRecord;
  similarity: number;
}

export interface RoninSemanticMemoryQuery {
  text: string;
  limit?: number;
  threshold?: number;
  category?: RoninMemoryCategory;
  categories?: RoninMemoryCategory[];
}

export interface RoninSemanticIndexStats {
  recordCount: number;
  dimension: number;
  categories: Record<RoninMemoryCategory, number>;
  lastUpdated: number;
}

export interface IRoninEmbeddingAdapter {
  readonly id: string;
  readonly name: string;
  readonly dimension: number;
  readonly isAvailable: boolean | (() => Promise<boolean> | boolean);
  initialize(): Promise<void>;
  embed(text: string): Promise<RoninEmbedding>;
  embedBatch(texts: string[]): Promise<RoninEmbedding[]>;
  dispose(): Promise<void>;
}

