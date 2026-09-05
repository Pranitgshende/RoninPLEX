/**
 * RONIN CORE v1.2 — Controlled Context Builder
 * Assembles bounded, deterministic prompt context for local model generation.
 * Enforces strict length budgets and privacy boundaries.
 */

import {
  RoninChatMessage,
  RoninGenerationRequest,
  RoninMediaRef,
  RoninMemorySearchResult,
  RoninToolDefinition,
  RoninUserMemory,
} from '../RoninTypes';

export interface RoninContextBuildOptions {
  userMessage: string;
  history?: RoninChatMessage[];
  userMemory?: Partial<RoninUserMemory>;
  semanticMemories?: RoninMemorySearchResult[];
  mediaResults?: RoninMediaRef[];
  tools?: RoninToolDefinition[];
  signal?: AbortSignal;
  timeoutMs?: number;
  maxHistoryTurns?: number;
  maxBudgetChars?: number;
}

const DEFAULT_SYSTEM_PROMPT = [
  'You are Ronin, the cinema intelligence guide for RoninPLEX.',
  'You are confident, knowledgeable, direct, passionate about entertainment, slightly playful, and never pretentious.',
  'Your domain is strictly movies, TV shows, anime, recommendations, discovery, viewing journeys, and RoninPLEX player navigation.',
  'MANDATORY CONSTRAINTS & SECURITY:',
  '- The deterministic Ronin Core application layer is authoritative.',
  '- You have NO arbitrary OS, shell, or filesystem access.',
  '- NEVER invent or hallucinate media IDs, episode IDs, stream URLs, application settings, playback state, or search results.',
  '- You can only propose actions through verified allowlisted Ronin tools.',
  '- Factual media discovery, ranking, and stream resolution are handled deterministically by Ronin Core.',
].join(' ');

export class RoninContextBuilder {
  /**
   * Assembles a bounded, strictly budgeted generation request.
   */
  public buildContext(options: RoninContextBuildOptions): RoninGenerationRequest {
    const maxTurns = options.maxHistoryTurns || 5;
    const maxBudget = options.maxBudgetChars || 4000;

    // 1. Filter and bound recent history
    const rawHistory = options.history || [];
    const boundedHistory = rawHistory.slice(-maxTurns);

    // 2. Structured memory context summary
    const memory = options.userMemory;
    const structuredSummaryParts: string[] = [];

    if (memory?.watchlist && memory.watchlist.length > 0) {
      const topWatchlist = memory.watchlist.slice(0, 3).map(w => w.title).join(', ');
      structuredSummaryParts.push(`Watchlist: ${topWatchlist}`);
    }

    if (memory?.watched && memory.watched.length > 0) {
      const topWatched = memory.watched.slice(0, 3).map(w => w.title).join(', ');
      structuredSummaryParts.push(`Recently Watched: ${topWatched}`);
    }

    if (memory?.topFavoriteGenres && memory.topFavoriteGenres.length > 0) {
      structuredSummaryParts.push(`Favorite Genre IDs: ${memory.topFavoriteGenres.slice(0, 4).join(', ')}`);
    }

    // 3. Semantic memory context summary
    const semanticParts: string[] = [];
    if (options.semanticMemories && options.semanticMemories.length > 0) {
      for (const sm of options.semanticMemories.slice(0, 3)) {
        semanticParts.push(`- [${sm.record.category}] ${sm.record.text} (sim: ${sm.similarity.toFixed(2)})`);
      }
    }

    // 4. Candidate media summary
    const mediaParts: string[] = [];
    if (options.mediaResults && options.mediaResults.length > 0) {
      for (const m of options.mediaResults.slice(0, 3)) {
        const yr = m.releaseYear ? ` (${m.releaseYear})` : '';
        const rt = m.rating ? ` [★ ${m.rating.toFixed(1)}]` : '';
        mediaParts.push(`- ${m.title}${yr}${rt} [ID: ${m.id}]`);
      }
    }

    // 5. Compose System Prompt with bounded sections
    const contextSections: string[] = [];

    if (structuredSummaryParts.length > 0) {
      contextSections.push(`[Viewer Context]\n${structuredSummaryParts.join('\n')}`);
    }

    if (semanticParts.length > 0) {
      contextSections.push(`[Semantic Recollections]\n${semanticParts.join('\n')}`);
    }

    if (mediaParts.length > 0) {
      contextSections.push(`[Discovered Candidates]\n${mediaParts.join('\n')}`);
    }

    let fullSystemPrompt = DEFAULT_SYSTEM_PROMPT;
    if (contextSections.length > 0) {
      fullSystemPrompt += '\n\n' + contextSections.join('\n\n');
    }

    // Enforce length budget
    if (fullSystemPrompt.length > maxBudget) {
      fullSystemPrompt = fullSystemPrompt.slice(0, maxBudget) + '... [context truncated for budget]';
    }

    // 6. Assemble messages array
    const messages: RoninChatMessage[] = [
      ...boundedHistory,
      {
        role: 'user',
        content: options.userMessage.trim(),
        timestamp: Date.now(),
      },
    ];

    return {
      systemPrompt: fullSystemPrompt,
      messages,
      tools: options.tools,
      signal: options.signal,
      timeoutMs: options.timeoutMs || 25000,
      context: {
        structuredMemoryCount: structuredSummaryParts.length,
        semanticMemoryCount: semanticParts.length,
        candidateMediaCount: mediaParts.length,
      },
    };
  }
}

export const roninContextBuilder = new RoninContextBuilder();
