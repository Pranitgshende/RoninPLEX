/**
 * RONIN CORE v1.1.0 — Central Intelligence Coordinator Facade
 * Canonical application-facing intelligence entry point uniting Intent, Query Analysis,
 * Search, Recommendations, Memory, Allowlisted Tools, Journeys, and Voice boundaries.
 */

import {
  IRoninModelAdapter,
  RoninAvatarState,
  RoninChatMessage,
  RoninChatRequest,
  RoninChatResponse,
  RoninIntent,
  RoninJourney,
  RoninMediaRef,
  RoninModelOutput,
  RoninModelPrompt,
  RoninMode,
  RoninRecommendRequest,
  RoninRecommendResponse,
  RoninSearchQuery,
  RoninSearchRequest,
  RoninSearchResponse,
  RoninSuggestedAction,
  RoninToolCall,
  RoninToolResult,
  RoninUserMemory,
  RoninVoiceState,
} from './RoninTypes';
import { parseSearchQuery, roninIntent } from './RoninIntent';
import { roninMemory } from './RoninMemory';
import { roninSearch } from './RoninSearch';
import { roninRecommendations } from './RoninRecommendations';
import { roninTools } from './RoninTools';
import { roninVoice } from './voice/RoninVoice';
import { roninRuntime, RoninModelRuntimeManager } from './runtime';
import { roninSemanticMemory, RoninSemanticMemoryService } from './semantic';
import { roninContextBuilder } from './context';

/**
 * Built-in deterministic model adapter.
 * Produces structured conversational responses without external model dependencies.
 */
export class DeterministicModelAdapter implements IRoninModelAdapter {
  public readonly id = 'deterministic-core-v1.1';
  public readonly name = 'Ronin Deterministic Engine v1.1';
  public readonly isAvailable = true;

  public async generate(prompt: RoninModelPrompt): Promise<RoninModelOutput> {
    const lastUserMsg = [...prompt.messages].reverse().find(m => m.role === 'user')?.content || '';
    const intent = roninIntent.classify(lastUserMsg);

    let content = '';

    switch (intent.mode) {
      case 'discover':
        content = `Here are curated recommendations aligned with your tastes${intent.entities.mood ? ` for a ${intent.entities.mood} mood` : ''}.`;
        break;
      case 'explore':
        content = `Exploring titles and chronicles related to "${intent.query || lastUserMsg}". Here is factual metadata uncovered across global libraries.`;
        break;
      case 'journey':
        content = `I have mapped out a structured viewing journey for "${intent.query || lastUserMsg}".`;
        break;
      case 'control':
        content = `Playback and navigation command acknowledged.`;
        break;
      case 'help':
        content = `I am Ronin, your intelligence guide for RoninPLEX. I can assist with recommendations, factual media exploration, structured viewing journeys, player commands, and app navigation.`;
        break;
      case 'companion':
      default:
        content = `Reflecting on "${lastUserMsg}". Based on your viewing history, let us walk the cinema path together.`;
        break;
    }

    return {
      content,
      finishReason: 'stop',
    };
  }
}

export class RoninCoreService {
  private modelAdapter: IRoninModelAdapter = new DeterministicModelAdapter();

  /**
   * Registers a custom model adapter (e.g. for future local GGUF/WebLLM or cloud backends).
   */
  public registerModelAdapter(adapter: IRoninModelAdapter): void {
    if (adapter) {
      let isAvail = false;
      if (typeof adapter.isAvailable === 'function') {
        isAvail = (adapter.isAvailable as () => boolean)();
      } else {
        isAvail = Boolean(adapter.isAvailable);
      }
      if (isAvail) {
        this.modelAdapter = adapter;
        roninRuntime.setAdapter(adapter);
      }
    }
  }

  /**
   * Returns the active model adapter.
   */
  public getActiveModelAdapter(): IRoninModelAdapter {
    return this.modelAdapter;
  }

  /**
   * Returns the active model runtime manager.
   */
  public getRuntime(): RoninModelRuntimeManager {
    return roninRuntime;
  }

  /**
   * Returns the semantic memory subsystem coordinator.
   */
  public getSemanticMemory(): RoninSemanticMemoryService {
    return roninSemanticMemory;
  }

  /**
   * Main conversational and intent orchestration endpoint.
   * Coordinates Intent -> Memory -> Subsystem -> Response.
   */
  public async chat(req: RoninChatRequest): Promise<RoninChatResponse> {
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rawMessage = (req.message || '').trim();

    // 1. Intent Classification & Query Analysis
    const intent: RoninIntent = roninIntent.classify(rawMessage);
    const mode: RoninMode = req.mode || intent.mode;
    const sq: RoninSearchQuery = intent.searchQuery || parseSearchQuery(rawMessage);

    // 2. Fetch User Memory Snapshot
    const memory: RoninUserMemory = roninMemory.getSnapshot();

    // 2.5 Retrieve relevant semantic recollections
    let semanticMemories: any[] = [];
    try {
      semanticMemories = await roninSemanticMemory.search({
        text: rawMessage,
        limit: 3,
        threshold: 0.1,
      });
    } catch {
      semanticMemories = [];
    }

    // 3. Subsystem Coordination
    const suggestedActions: RoninSuggestedAction[] = [];
    let mediaResults: RoninMediaRef[] = [];
    const toolCalls: RoninToolCall[] = [];
    let responseText = '';
    let avatarState: RoninAvatarState = 'idle';
    let voiceState: RoninVoiceState = 'talking';
    let journeyResult: RoninJourney | undefined;

    switch (mode) {
      // ----------------------------------------------------
      // DISCOVER: Recommendations, mood filtering, "what to watch"
      // ----------------------------------------------------
      case 'discover': {
        avatarState = 'recommending';
        voiceState = 'recommending';

        // Check if query is similarity-based (e.g. "like Interstellar")
        if (sq.similarTo) {
          const searchRes = await roninSearch.search({
            query: sq.similarTo,
            searchQuery: sq,
            mediaType: sq.mediaType,
            limit: 6,
          });

          mediaResults = searchRes.results;
          if (mediaResults.length > 0) {
            responseText = `Seeking stories with the spirit of "${sq.similarTo}". Here are top matching chronicles:`;
          } else {
            responseText = `I searched the archives for chronicles reminiscent of "${sq.similarTo}", but found no direct matches.`;
          }
        } else {
          // Standard recommendation flow
          const recResponse = await roninRecommendations.recommend({
            mood: intent.entities.mood,
            mediaType: intent.entities.mediaType,
            limit: 6,
          });

          mediaResults = recResponse.recommendations.map(r => r.media);

          if (recResponse.pickTonight) {
            responseText = `For your ${intent.entities.mood || 'evening'} mood, I recommend **${recResponse.pickTonight.media.title}** (${recResponse.pickTonight.reason}).`;
          } else if (mediaResults.length > 0) {
            const moodFragment = intent.entities.mood ? ` for a ${intent.entities.mood} vibe` : '';
            responseText = `Curated from the archives based on your tastes and history${moodFragment}:`;
          } else {
            responseText = `The archives hold no direct recommendations for this combination. Try broadening your request.`;
          }
        }

        suggestedActions.push({
          label: 'Surprise Me',
          type: 'recommend',
          payload: { mood: 'adrenaline' },
        });
        suggestedActions.push({
          label: 'View Watchlist',
          type: 'navigate',
          payload: { path: '/watchlist' },
        });
        break;
      }

      // ----------------------------------------------------
      // EXPLORE: Title lookup, factual questions, lore, directors
      // ----------------------------------------------------
      case 'explore': {
        avatarState = 'curious';
        voiceState = 'curious';

        const searchTarget = sq.text || intent.query || rawMessage;
        const searchRes = await roninSearch.search({
          query: searchTarget,
          searchQuery: sq,
          mediaType: intent.entities.mediaType,
          limit: 6,
        });

        mediaResults = searchRes.results;

        if (mediaResults.length > 0) {
          const topItem = mediaResults[0];
          const releaseText = topItem.releaseYear ? ` (${topItem.releaseYear})` : '';
          const ratingText = topItem.rating ? ` — TMDB Score: ${topItem.rating.toFixed(1)}/10` : '';
          const overview = topItem.overview ? `\n\n> "${topItem.overview.slice(0, 200)}..."` : '';

          responseText = `**${topItem.title}**${releaseText}${ratingText}${overview}\n\nDiscovered ${searchRes.totalResults} matching chronicles across TMDB and AniList.`;
        } else {
          responseText = `The chronicles hold no records matching "${searchTarget}". Could you refine your title or query?`;
        }

        suggestedActions.push({
          label: 'Search Movies',
          type: 'search',
          payload: { query: searchTarget, mediaType: 'movie' },
        });
        suggestedActions.push({
          label: 'Search Anime',
          type: 'search',
          payload: { query: searchTarget, mediaType: 'anime' },
        });
        break;
      }

      // ----------------------------------------------------
      // JOURNEY: Structured chronological progression & marathons
      // ----------------------------------------------------
      case 'journey': {
        avatarState = 'talking';
        voiceState = 'serious';

        const journeySubject = sq.text || intent.query || 'Cinematic Marathon';
        const searchRes = await roninSearch.search({
          query: journeySubject,
          searchQuery: sq,
          limit: 5,
        });

        mediaResults = searchRes.results;

        if (mediaResults.length > 0) {
          const stages = ['Initiation', 'Rising Tension', 'Climax', 'Deep Lore', 'Mastery'];
          const journeyItems = mediaResults.map((m, idx) => ({
            media: m,
            order: idx + 1,
            stageName: stages[idx] || `Stage ${idx + 1}`,
            reason: `Chronological progression item #${idx + 1} for ${journeySubject}`,
          }));

          journeyResult = {
            id: `journey_${Date.now()}`,
            title: `${journeySubject} Viewing Journey`,
            description: `Curated narrative progression through ${journeySubject}.`,
            theme: journeySubject,
            mediaType: sq.mediaType && sq.mediaType !== 'all' ? sq.mediaType : 'mixed',
            items: journeyItems,
            createdAt: new Date().toISOString(),
          };

          responseText = `I have mapped out a structured viewing journey for **"${journeySubject}"** across ${journeyItems.length} stages:`;
        } else {
          responseText = `Unable to assemble a journey for "${journeySubject}" without matching media in the archives.`;
        }
        break;
      }

      // ----------------------------------------------------
      // CONTROL: Playback, audio/subs, watchlist, navigation
      // ----------------------------------------------------
      case 'control': {
        avatarState = 'idle';
        voiceState = 'talking';

        if (intent.entities.action === 'pause') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_pause`, name: 'pause', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success ? 'Pausing active playback.' : 'Playback pause command not available.';
        } else if (intent.entities.action === 'resume') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_resume`, name: 'resume', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success ? 'Resuming active playback.' : 'Playback resume command not available.';
        } else if (intent.entities.action === 'change_subtitles') {
          const enabled = !rawMessage.toLowerCase().includes('off');
          const toolCall: RoninToolCall = {
            id: `tc_${Date.now()}_sub`,
            name: 'change_subtitles',
            args: { enabled },
          };
          toolCalls.push(toolCall);
          await roninTools.execute(toolCall);
          responseText = enabled ? 'Subtitles enabled for native playback.' : 'Subtitles turned off.';
        } else if (intent.entities.action === 'change_audio') {
          const language = rawMessage.toLowerCase().includes('dub') ? 'dub' : 'sub';
          const toolCall: RoninToolCall = {
            id: `tc_${Date.now()}_audio`,
            name: 'change_audio',
            args: { language },
          };
          toolCalls.push(toolCall);
          await roninTools.execute(toolCall);
          responseText = `Audio stream preference updated to ${language.toUpperCase()}.`;
        } else if (intent.entities.action === 'manage_watchlist') {
          responseText = 'Opening your personal Watchlist.';
          suggestedActions.push({
            label: 'Open Watchlist',
            type: 'navigate',
            payload: { path: '/watchlist' },
          });
        } else {
          responseText = `Control command acknowledged. Ready for player and navigation actions.`;
        }
        break;
      }

      // ----------------------------------------------------
      // HELP: Factual explanation of verified RoninPLEX features
      // ----------------------------------------------------
      case 'help': {
        avatarState = 'curious';
        voiceState = 'greeting';

        responseText = [
          `**RoninPLEX Intelligence Guide:**`,
          `• **Natural Search**: Search across movies, TV, and anime (e.g. *"action movies from 2024"*, *"anime rated above 8"*).`,
          `• **Recommendations**: Ask *"What should I watch tonight?"* or request specific moods (*adrenaline*, *mind-bending*, *feel-good*).`,
          `• **Journeys**: Ask to build structured watch marathons (e.g. *"Star Wars watch order"*).`,
          `• **Fullscreen Mode**: Press **F** or click the fullscreen icon for immersive playback.`,
          `• **Diagnostics**: Press **D** during playback to inspect provider resolution and stream stats.`,
          `• **Player Controls**: Use spacebar to pause/resume, arrow keys to seek, and the provider menu to switch streams.`,
        ].join('\n');
        break;
      }

      // ----------------------------------------------------
      // COMPANION: Entertainment dialogue grounded in memory
      // ----------------------------------------------------
      case 'companion':
      default: {
        avatarState = 'talking';
        voiceState = 'talking';

        const recentWatched = memory.watched.slice(0, 2).map(w => w.title);
        const memoryFragment = recentWatched.length > 0
          ? ` Reflecting on your recent watches of ${recentWatched.join(' and ')}...`
          : '';

        responseText = `I hear you, traveler.${memoryFragment} The cinema path has many turns. What story or universe shall we explore next?`;
        break;
      }
    }

    // 4. Model Generation & Prompt Context
    let finalMessage = responseText;
    let modelUsed = this.modelAdapter.name;

    const isCustomModel = this.modelAdapter.id !== 'deterministic-core-v1.1';
    let isModelAvail = false;
    if (typeof this.modelAdapter.isAvailable === 'function') {
      isModelAvail = (this.modelAdapter.isAvailable as () => boolean)();
    } else {
      isModelAvail = Boolean(this.modelAdapter.isAvailable);
    }

    if (isCustomModel && isModelAvail) {
      try {
        const genReq = roninContextBuilder.buildContext({
          userMessage: rawMessage,
          history: req.history,
          userMemory: memory,
          semanticMemories,
          mediaResults,
          tools: roninTools.getDefinitions(),
        });

        const genResult = await this.modelAdapter.generate(genReq);

        if (genResult.content && genResult.finishReason !== 'error' && genResult.finishReason !== 'cancelled') {
          finalMessage = genResult.content;
        }

        // Validate and execute any model-proposed tool calls against strict allowlist
        if (genResult.toolCalls && Array.isArray(genResult.toolCalls)) {
          for (const tc of genResult.toolCalls) {
            if (roninTools.isAllowedTool(tc.name)) {
              toolCalls.push(tc);
              await roninTools.execute(tc);
            } else {
              console.warn(`[RoninCore] Rejected unauthorized tool call '${tc.name}' proposed by model.`);
            }
          }
        }
      } catch (err) {
        console.warn('[RoninCore] Model adapter generation failed, using deterministic fallback:', err);
        modelUsed = `${this.modelAdapter.name} (fallback: deterministic)`;
      }
    }

    // Measure latency
    const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const response: RoninChatResponse = {
      message: finalMessage,
      mode,
      intent,
      suggestedActions,
      mediaResults,
      toolCalls,
      avatarState,
      voice: {
        enabled: roninVoice.isEnabled(),
        state: voiceState,
      },
      journey: journeyResult,
      modelUsed,
      executionTimeMs: Math.round(endTime - startTime),
    };

    return response;
  }

  /**
   * Unified search endpoint with multi-signal ranking.
   */
  public async search(req: RoninSearchRequest): Promise<RoninSearchResponse> {
    return roninSearch.search(req);
  }

  /**
   * Unified recommendation endpoint.
   */
  public async recommend(req: RoninRecommendRequest): Promise<RoninRecommendResponse> {
    return roninRecommendations.recommend(req);
  }

  /**
   * Returns real-time user memory snapshot.
   */
  public getMemory(): RoninUserMemory {
    return roninMemory.getSnapshot();
  }

  /**
   * Deterministic allowlisted tool execution.
   */
  public async execute(toolCall: RoninToolCall): Promise<RoninToolResult> {
    return roninTools.execute(toolCall);
  }
}

export const roninCore = new RoninCoreService();
