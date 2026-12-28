/**
 * RONIN CORE v1.1.0 — Central Intelligence Coordinator Facade
 * Canonical application-facing intelligence entry point uniting Intent, Query Analysis,
 * Search, Recommendations, Memory, Allowlisted Tools, Journeys, and Voice boundaries.
 */

import type {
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
  RoninStructuredCommand,
  RoninCommandExecutionResult,
  RoninActionResult,
  RoninAction,
  RoninAvailabilityStatus,
} from './RoninTypes';
import { parseSearchQuery, roninIntent, generateConciseResponse, parseRelativeSeek } from './RoninIntent';
import { storage } from '../storage';
import { tmdb } from '../tmdb';
import { roninMemory } from './RoninMemory';
import { roninSearch } from './RoninSearch';
import { roninRecommendations } from './RoninRecommendations';
import { roninTools } from './RoninTools';
import { roninContextBuilder } from './context';
import { playerCapabilityService } from '../player/PlayerCapabilityService';
import {
  getLiteSession,
  recordLiteMediaContext,
  resetLiteSession,
  toSpokenText,
  tryHandleRoninLite,
  type RoninLiteSession,
} from './RoninLiteHandlers';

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
  private activeMediaContext: RoninMediaRef[] = [];

  /**
   * Authoritative active media context for multi-turn conversational follow-ups.
   */
  public getActiveMediaContext(): RoninMediaRef[] {
    return [...this.activeMediaContext];
  }

  public setActiveMediaContext(context: RoninMediaRef[]): void {
    this.activeMediaContext = [...context];
  }

  public clearActiveMediaContext(): void {
    this.activeMediaContext = [];
    resetLiteSession();
  }

  public getLiteSession(): RoninLiteSession {
    return getLiteSession();
  }

  public resetLiteSession(): void {
    resetLiteSession();
  }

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

    // Active media context resolution (Priority: explicit request context -> Core's authoritative last context)
    const contextToUse = req.activeMediaContext !== undefined ? req.activeMediaContext : this.activeMediaContext;

    // 2.5 Ronin Lite deterministic handlers (zero-LLM, fast, grounded)
    const liteRes = await tryHandleRoninLite(rawMessage, intent, contextToUse);
    if (liteRes) {
      if (liteRes.mediaResults.length > 0 && !liteRes.preserveActiveContext) {
        this.activeMediaContext = liteRes.mediaResults;
      }
      const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        message: liteRes.message,
        spokenText: liteRes.spokenText,
        mode: liteRes.mode,
        intent,
        suggestedActions: liteRes.suggestedActions,
        mediaResults: liteRes.mediaResults,
        toolCalls: liteRes.toolCalls,
        avatarState: liteRes.avatarState,
        voice: {
          enabled: false,
          state: 'talking',
        },
        modelUsed: 'ronin-lite-deterministic',
        executionTimeMs: Math.round(endTime - startTime),
      };
    }

    // 3. Subsystem Coordination
    const suggestedActions: RoninSuggestedAction[] = [];
    let mediaResults: RoninMediaRef[] = [];
    let availabilityStatus: RoninAvailabilityStatus | undefined;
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

        if (intent.entities.action === 'get_watchlist') {
          const toolCall: RoninToolCall = {
            id: `tc_${Date.now()}_get_wl`,
            name: 'get_watchlist',
            args: {},
          };
          toolCalls.push(toolCall);
          const toolRes = await roninTools.execute(toolCall);
          const items = (toolRes.data as RoninMediaRef[]) || [];
          if (!toolRes.success) {
            if (toolRes.error && toolRes.error.includes('unavailable')) {
              responseText = 'I cannot display your watchlist because the library service is currently unavailable.';
            } else {
              responseText = `Failed to load your watchlist: ${toolRes.error || 'storage error'}.`;
            }
            avatarState = 'error';
            break;
          }

          if (items.length === 0) {
            mediaResults = [];
            responseText = 'Your watchlist is currently empty. No items or chronicles saved yet.';
            avatarState = 'curious';
          } else {
            mediaResults = items;
            const titlesList = items.slice(0, 5).map(i => `**${i.title}**`).join(', ');
            responseText = `Here is your watchlist (${items.length} ${items.length === 1 ? 'chronicle' : 'chronicles'}): ${titlesList}${items.length > 5 ? ', and more' : ''}.`;
            avatarState = 'talking';
          }
          suggestedActions.push({
            label: 'Open Watchlist',
            type: 'navigate',
            payload: { path: '/watchlist' },
          });
          break;
        }

        if (intent.entities.conversationalSubtype === 'boredom') {
          const recResponse = await roninRecommendations.recommend({ limit: 6 });
          mediaResults = recResponse.recommendations.map(r => r.media);
          responseText = 'Boredom is merely a mind waiting for the right spark. Allow me to offer something unexpected from the archives:';
          suggestedActions.push({
            label: 'Surprise Me',
            type: 'recommend',
            payload: { mood: 'adrenaline' },
          });
          suggestedActions.push({
            label: 'Browse Anime',
            type: 'navigate',
            payload: { path: '/anime' },
          });
          break;
        }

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
        } else if (sq.text || sq.genres?.length) {
          const searchTarget = sq.text || sq.genres?.join(' ') || rawMessage;
          const searchRes = await roninSearch.search({
            query: searchTarget,
            searchQuery: sq,
            mediaType: intent.entities.mediaType,
            limit: 6,
          });

          mediaResults = searchRes.results;
          if (mediaResults.length > 0) {
            responseText = `Discovered ${mediaResults.length} chronicles matching "${searchTarget}":`;
          } else {
            responseText = `I searched the archives for "${searchTarget}", but found no direct matches.`;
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

        if (intent.entities.action === 'get_watch_history') {
          const toolCall: RoninToolCall = {
            id: `tc_${Date.now()}_get_wh`,
            name: 'get_watch_history',
            args: {},
          };
          toolCalls.push(toolCall);
          const toolRes = await roninTools.execute(toolCall);
          const items = (toolRes.data as RoninMediaRef[]) || [];
          if (!toolRes.success) {
            if (toolRes.error && toolRes.error.includes('unavailable')) {
              responseText = 'I cannot display your watch history because the library service is currently unavailable.';
            } else {
              responseText = `Failed to load your watch history: ${toolRes.error || 'storage error'}.`;
            }
            avatarState = 'error';
            break;
          }

          if (items.length === 0) {
            mediaResults = [];
            responseText = "Your watch history is currently empty. You haven't watched any chronicles yet, with no viewing history on record.";
            avatarState = 'curious';
          } else {
            mediaResults = items;
            const titlesList = items.slice(0, 5).map(i => `**${i.title}**`).join(', ');
            responseText = `Here is your recent watch history (${items.length} ${items.length === 1 ? 'title' : 'titles'}): ${titlesList}${items.length > 5 ? ', and more' : ''}.`;
            avatarState = 'talking';
          }
          break;
        }

        // 1. Contextual Comparisons (e.g. "Which one is shortest?", "Which is highest rated?")
        if (intent.entities.comparisonType || intent.entities.params?.ambiguousBest) {
          if (!contextToUse || contextToUse.length === 0) {
            responseText = 'There are no active chronicles displayed to compare. Search for a genre, franchise, or title first.';
            avatarState = 'curious';
            break;
          }

          if (intent.entities.params?.ambiguousBest) {
            // Mandatory Correction #3: DO NOT silently map "best" to "highest rated"
            const highestRated = [...contextToUse].sort((a, b) => (b.rating || 0) - (a.rating || 0))[0];
            const title = highestRated.title;
            const score = highestRated.rating ? `${highestRated.rating.toFixed(1)}/10` : 'an unrated score';
            responseText = `"Best" depends on what you seek, traveler. If you mean highest community rating, **${title}** leads with ${score}. If you want a tailored recommendation based on your mood or taste profile, tell me what vibe you seek!`;
            avatarState = 'curious';
            mediaResults = [highestRated];
            break;
          }

          const compType = intent.entities.comparisonType;
          if (compType === 'shortest' || compType === 'longest') {
            const itemsWithRuntime = await Promise.all(
              contextToUse.map(async (m) => {
                let rt = m.runtimeMinutes || (m.metadata?.runtime as number) || (m.rawItem?.runtime as number) || (m.rawItem?.episodeDuration as number);
                if (!rt && m.source === 'tmdb' && m.mediaType === 'movie') {
                  try {
                    const details = await tmdb.getMovieDetails(Number(m.rawId));
                    if (details?.runtime) {
                      rt = details.runtime;
                      m.runtimeMinutes = rt;
                    }
                  } catch {
                    // ignore
                  }
                }
                return { media: m, runtime: rt };
              })
            );

            const validItems = itemsWithRuntime.filter(item => typeof item.runtime === 'number' && item.runtime > 0);
            if (validItems.length === 0) {
              responseText = 'Archive records for the current chronicles do not specify exact running times to compare.';
              break;
            }

            validItems.sort((a, b) => compType === 'shortest' ? (a.runtime! - b.runtime!) : (b.runtime! - a.runtime!));
            const winner = validItems[0];
            const hrs = Math.floor(winner.runtime! / 60);
            const mins = winner.runtime! % 60;
            const durationStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;

            responseText = `Among the current chronicles, **${winner.media.title}** is the ${compType} with a runtime of ${winner.runtime} minutes (${durationStr}).`;
            mediaResults = [winner.media];
            break;
          }

          if (compType === 'highest_rated') {
            const sorted = [...contextToUse].sort((a, b) => (b.rating || 0) - (a.rating || 0));
            const winner = sorted[0];
            responseText = `Among the displayed chronicles, **${winner.title}** holds the highest rating at ${winner.rating ? `${winner.rating.toFixed(1)}/10` : 'unrated'}.`;
            mediaResults = [winner];
            break;
          }

          if (compType === 'lowest_rated') {
            const sorted = [...contextToUse].sort((a, b) => (a.rating || 0) - (b.rating || 0));
            const winner = sorted[0];
            responseText = `Among the displayed chronicles, **${winner.title}** has the lowest rating at ${winner.rating ? `${winner.rating.toFixed(1)}/10` : 'unrated'}.`;
            mediaResults = [winner];
            break;
          }

          if (compType === 'newest') {
            const sorted = [...contextToUse].sort((a, b) => String(b.releaseYear || b.releaseDate || '').localeCompare(String(a.releaseYear || a.releaseDate || '')));
            const winner = sorted[0];
            responseText = `Among the displayed chronicles, **${winner.title}** is the newest (${winner.releaseYear || 'Recent'}).`;
            mediaResults = [winner];
            break;
          }

          if (compType === 'oldest') {
            const sorted = [...contextToUse].sort((a, b) => String(a.releaseYear || a.releaseDate || '').localeCompare(String(b.releaseYear || b.releaseDate || '')));
            const winner = sorted[0];
            responseText = `Among the displayed chronicles, **${winner.title}** is the oldest (${winner.releaseYear || 'Classic'}).`;
            mediaResults = [winner];
            break;
          }
        }

        // 2. Availability Inquiries (e.g. "Is Breaking Bad available?")
        if (intent.entities.isAvailabilityQuery) {
          const targetTitle = intent.entities.title || intent.query || rawMessage;
          const searchRes = await roninSearch.search({
            query: targetTitle,
            searchQuery: sq,
            limit: 6,
          });

          if (searchRes.results.length > 0) {
            const top = searchRes.results[0];
            availabilityStatus = 'STREAMING_AVAILABILITY_UNKNOWN';
            const yearStr = top.releaseYear ? ` (${top.releaseYear})` : '';
            const ratingStr = top.rating ? ` — TMDB Score: ${top.rating.toFixed(1)}/10` : '';
            responseText = `**${top.title}**${yearStr} is cataloged in the authoritative database (${top.mediaType.toUpperCase()}${ratingStr}). Streaming availability will be confirmed upon launching playback.`;
            mediaResults = searchRes.results;
            suggestedActions.push({
              label: `Play ${top.title}`,
              type: 'play',
              payload: { id: top.rawId, mediaType: top.mediaType },
            });
            suggestedActions.push({
              label: 'Details',
              type: 'navigate',
              payload: { path: top.mediaType === 'anime' ? `/anime/${top.rawId}` : `/${top.mediaType}/${top.rawId}` },
            });
          } else {
            availabilityStatus = 'NOT_FOUND_IN_AUTHORITATIVE_CATALOG';
            responseText = `I searched TMDB and AniList archives, but could not locate an authoritative catalog record for **"${targetTitle}"**. While it is not indexed in the primary catalog, alternative titles or spelling variations may exist.`;
          }
          break;
        }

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

        // Contextual Ordinal Action (e.g. "open the second one", "play #1", "download 2nd one")
        if (intent.entities.ordinalIndex !== undefined) {
          const idx = intent.entities.ordinalIndex;
          const targetAction = intent.entities.action;
          const unsupportedAction = intent.entities.unsupportedAction;

          if (!contextToUse || contextToUse.length === 0) {
            responseText = 'No media chronicles are currently in view to select from. Ask me to find movies, shows, or anime first.';
            avatarState = 'curious';
            break;
          }

          if (idx < 0) {
            responseText = `Chronicle index #${idx + 1} is not valid. Please choose a number between 1 and ${contextToUse.length}.`;
            avatarState = 'curious';
            break;
          }

          if (idx >= contextToUse.length) {
            responseText = `Chronicle #${idx + 1} does not exist in the current view. Only ${contextToUse.length} ${contextToUse.length === 1 ? 'chronicle is' : 'chronicles are'} displayed.`;
            avatarState = 'curious';
            break;
          }

          const target = contextToUse[idx];

          // Positive Action Recognition Guard:
          // The ordinal is an ARGUMENT, not an action.
          // Explicitly reject unsupported/unknown actions truthfully without executing any tool.
          const isSupportedOrdinalAction =
            targetAction === 'play' ||
            targetAction === 'open' ||
            targetAction === 'add_to_watchlist' ||
            targetAction === 'remove_from_watchlist';

          if (unsupportedAction || (targetAction && !isSupportedOrdinalAction)) {
            const verbName = unsupportedAction || targetAction;
            responseText = `The action "${verbName}" is not supported in RoninPLEX. You can ask me to "open" or "play" **${target.title}**.`;
            avatarState = 'curious';
            break; // ZERO tool calls, ZERO navigation, ZERO playback
          }

          // If no action was requested (e.g. "second one", "#2"), ask for clarification
          if (!targetAction) {
            responseText = `Chronicle #${idx + 1} is **${target.title}** (${target.releaseYear || target.mediaType.toUpperCase()}). Would you like me to "open" details or "play" it?`;
            avatarState = 'talking';
            mediaResults = [target];
            suggestedActions.push(
              { label: `Play ${target.title}`, type: 'play', payload: { id: target.rawId, mediaType: target.mediaType } },
              { label: 'Details', type: 'navigate', payload: { path: target.mediaType === 'anime' ? `/anime/${target.rawId}` : `/${target.mediaType}/${target.rawId}` } }
            );
            break; // ZERO tool calls
          }

          if (targetAction === 'play') {
            const toolCall: RoninToolCall = {
              id: `tc_${Date.now()}_play`,
              name: 'play',
              args: { id: target.rawId, mediaType: target.mediaType },
            };
            toolCalls.push(toolCall);
            const toolRes = await roninTools.execute(toolCall);
            if (toolRes.success) {
              responseText = `Launching playback for **${target.title}** (${target.releaseYear || target.mediaType.toUpperCase()}).`;
              avatarState = 'celebrating';
              mediaResults = [target];
            } else {
              responseText = `Unable to start playback for **${target.title}**: ${toolRes.error || 'Playback could not be launched.'}`;
              avatarState = 'error';
            }
          } else if (targetAction === 'open') {
            const toolCall: RoninToolCall = {
              id: `tc_${Date.now()}_open`,
              name: 'open_media',
              args: { id: target.rawId, mediaType: target.mediaType },
            };
            toolCalls.push(toolCall);
            const toolRes = await roninTools.execute(toolCall);
            if (toolRes.success) {
              responseText = `Opening details for **${target.title}** (${target.releaseYear || target.mediaType.toUpperCase()}).`;
              avatarState = 'talking';
              mediaResults = [target];
            } else {
              responseText = `Could not open **${target.title}**: ${toolRes.error || 'Navigation failed.'}`;
              avatarState = 'error';
            }
          } else if (targetAction === 'add_to_watchlist') {
            const toolCall: RoninToolCall = {
              id: `tc_${Date.now()}_wl_add`,
              name: 'add_to_watchlist',
              args: { item: target },
            };
            toolCalls.push(toolCall);
            const toolRes = await roninTools.execute(toolCall);
            if (!toolRes.success) {
              if (toolRes.error && toolRes.error.includes('unavailable')) {
                responseText = `I cannot update your watchlist because the library service is currently unavailable.`;
              } else {
                responseText = `Failed to add **${target.title}** to your watchlist: ${toolRes.error || 'storage error'}.`;
              }
              avatarState = 'error';
            } else {
              const resData = toolRes.data as { success: boolean; alreadyPresent?: boolean } | undefined;
              if (resData?.alreadyPresent) {
                responseText = `**${target.title}** is already in your watchlist.`;
                avatarState = 'talking';
              } else {
                responseText = `Added **${target.title}** (${target.releaseYear || target.mediaType.toUpperCase()}) to your watchlist.`;
                avatarState = 'happy';
              }
              mediaResults = [target];
              suggestedActions.push({
                label: 'Open Watchlist',
                type: 'navigate',
                payload: { path: '/watchlist' },
              });
            }
          } else if (targetAction === 'remove_from_watchlist') {
            const toolCall: RoninToolCall = {
              id: `tc_${Date.now()}_wl_rem`,
              name: 'remove_from_watchlist',
              args: { id: target.rawId, mediaType: target.mediaType },
            };
            toolCalls.push(toolCall);
            const toolRes = await roninTools.execute(toolCall);
            if (!toolRes.success) {
              if (toolRes.error && toolRes.error.includes('unavailable')) {
                responseText = `I cannot update your watchlist because the library service is currently unavailable.`;
              } else if (toolRes.error && (toolRes.error.includes('not found') || toolRes.error.includes('Item not found'))) {
                responseText = `**${target.title}** was not found in your watchlist.`;
              } else {
                responseText = `Failed to remove **${target.title}** from your watchlist: ${toolRes.error || 'storage error'}.`;
              }
              avatarState = 'curious';
            } else {
              responseText = `Removed **${target.title}** from your watchlist.`;
              avatarState = 'happy';
              mediaResults = [target];
            }
          }
          break;
        }

        if (intent.command && intent.command.actions.length > 0) {
          const execResult = await this.executeCommand(intent.command);
          responseText = execResult.response.text;

          // Check if any action was ambiguous
          const ambigResult = execResult.actionResults.find(r => r.error === 'Ambiguous title');
          if (ambigResult) {
            intent.entities.isAmbiguous = true;
            if (ambigResult.data?.candidates) {
              mediaResults = ambigResult.data.candidates;
            }
          }

          // Check if any action returned media
          const mediaResult = execResult.actionResults.find(r => r.data?.media);
          if (mediaResult?.data?.media && !ambigResult) {
            mediaResults = [mediaResult.data.media];
          }

          // Mirror executed tool calls into chat response for transparent inspectability
          for (const res of execResult.actionResults) {
            const act = res.action;
            if (act.type === 'watchlist') {
              if (res.success) {
                if (act.action === 'add') {
                  toolCalls.push({ id: `tc_${Date.now()}_wl_add`, name: 'add_to_watchlist', args: { mediaQuery: act.mediaQuery } });
                } else if (act.action === 'remove') {
                  toolCalls.push({ id: `tc_${Date.now()}_wl_rem`, name: 'remove_from_watchlist', args: { mediaQuery: act.mediaQuery } });
                }
              }
            } else if (act.type === 'playback') {
              if (act.action === 'pause') {
                toolCalls.push({ id: `tc_${Date.now()}_pause`, name: 'pause', args: {} });
              } else if (act.action === 'resume') {
                toolCalls.push({ id: `tc_${Date.now()}_resume`, name: 'resume', args: {} });
              } else if (act.action === 'seek') {
                toolCalls.push({ id: `tc_${Date.now()}_seek`, name: 'seek', args: { seconds: act.seconds } });
              } else if (act.action === 'next') {
                toolCalls.push({ id: `tc_${Date.now()}_next_ep`, name: 'next_episode', args: {} });
              } else if (act.action === 'previous') {
                toolCalls.push({ id: `tc_${Date.now()}_prev_ep`, name: 'previous_episode', args: {} });
              } else if (act.action === 'play') {
                toolCalls.push({
                  id: `tc_${Date.now()}_play`,
                  name: 'play',
                  args: {
                    id: res.data?.id,
                    mediaType: res.data?.mediaType,
                    season: res.data?.season,
                    episode: res.data?.episode,
                    mediaQuery: act.mediaQuery,
                  },
                });
              }
            } else if (act.type === 'navigate' || act.type === 'navigation') {
              toolCalls.push({ id: `tc_${Date.now()}_nav`, name: 'navigate_app', args: { path: act.path } });
            } else if (act.type === 'settings') {
              if (act.setting === 'subtitles') {
                toolCalls.push({ id: `tc_${Date.now()}_sub`, name: 'change_subtitles', args: { enabled: act.value?.enabled } });
              } else if (act.setting === 'audio') {
                toolCalls.push({ id: `tc_${Date.now()}_audio`, name: 'change_audio', args: { language: act.value?.language } });
              } else if (act.setting === 'quality') {
                toolCalls.push({ id: `tc_${Date.now()}_qual`, name: 'change_quality', args: { quality: act.value?.quality } });
              }
            } else if (act.type === 'search') {
              toolCalls.push({ id: `tc_${Date.now()}_search`, name: 'search_media', args: { query: act.query } });
            }
          }
        } else if (intent.entities.action === 'pause') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_pause`, name: 'pause', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success
            ? 'Pausing active playback.'
            : (toolResult.error || 'Playback pause command not available.');
        } else if (intent.entities.action === 'stop') {
          responseText = 'Stop playback command is currently unsupported. Say "pause" to pause playback.';
        } else if (intent.entities.action === 'resume') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_resume`, name: 'resume', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success
            ? 'Resuming active playback.'
            : (toolResult.error || 'Playback resume command not available.');
        } else if (intent.entities.action === 'seek') {
          const parsed = parseRelativeSeek(rawMessage);
          if (parsed.success && parsed.seconds !== undefined) {
            const toolCall: RoninToolCall = {
              id: `tc_${Date.now()}_seek`,
              name: 'seek',
              args: { seconds: parsed.seconds },
            };
            toolCalls.push(toolCall);
            const toolResult = await roninTools.execute(toolCall);
            responseText = toolResult.success
              ? generateConciseResponse({ action: 'seek', seconds: parsed.seconds })
              : (toolResult.error || 'Failed to seek playback.');
          } else {
            responseText = parsed.error || 'Invalid seek request. Specify a valid duration and direction.';
          }
        } else if (intent.entities.action === 'next') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_next_ep`, name: 'next_episode', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success
            ? 'Playing next episode.'
            : (toolResult.error || 'Failed to navigate to next episode.');
        } else if (intent.entities.action === 'previous') {
          const toolCall: RoninToolCall = { id: `tc_${Date.now()}_prev_ep`, name: 'previous_episode', args: {} };
          toolCalls.push(toolCall);
          const toolResult = await roninTools.execute(toolCall);
          responseText = toolResult.success
            ? 'Playing previous episode.'
            : (toolResult.error || 'Failed to navigate to previous episode.');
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

        if (intent.entities.unsupportedAction === 'delete_watchlist') {
          responseText = 'Deleting your entire watchlist at once is not supported. You can remove individual titles or manage your list directly in the Watchlist page.';
          avatarState = 'curious';
          break;
        }

        // Playback Diagnostics (e.g. "Why can't this movie play?")
        if (intent.entities.isDiagnosticQuery) {
          const playerState = playerCapabilityService.getPlayerState();
          if (!playerState.hasActiveStream) {
            responseText = 'No movie, TV episode, or anime is currently loaded in the player. Select a title from the catalog to begin playback.';
          } else if (playerState.streamType === 'embed') {
            responseText = 'This title is streaming through an external embed provider. Embed streams can stall due to third-party server load, ad-blocker filtering, or browser restrictions. Try switching to an alternate provider using the provider dropdown beneath the video, or press **D** to inspect stream diagnostics.';
          } else {
            responseText = 'The player is currently active with native streaming. If you are experiencing buffering or video freezes, check your network connection, toggle quality in the controls menu, or press **D** for stream diagnostics.';
          }
          break;
        }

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

        if (intent.entities.conversationalSubtype === 'greeting') {
          avatarState = 'happy';
          responseText = 'Greetings, traveler. I am Ronin, your in-app cinema companion. The archives of film, television, and anime stand ready—what realm shall we venture into today?';
          suggestedActions.push({
            label: 'What should I watch tonight?',
            type: 'recommend',
            payload: { mood: 'tonight' },
          });
          suggestedActions.push({
            label: 'Find psychological thrillers',
            type: 'search',
            payload: { query: 'psychological thrillers' },
          });
          suggestedActions.push({
            label: 'Open Anime',
            type: 'navigate',
            payload: { path: '/anime' },
          });
          break;
        }

        if (intent.entities.conversationalSubtype === 'joke') {
          avatarState = 'happy';
          const jokes = [
            'Why did the ronin refuse to watch movies at 1.5x speed?\n\nBecause a true warrior never rushes their sword—or their cinema.',
            'Why do streaming providers hate ninjas?\n\nBecause they always skip the intro without making a sound.',
            'What is a samurai\'s favorite movie genre?\n\nAnything with sharp cuts and noble direction.',
          ];
          responseText = jokes[Math.floor(Math.random() * jokes.length)];
          break;
        }

        const isUnsupportedTask = /\b(?:pizza|food|burger|taxi|uber|flight|hotel|weather|calendar|alarm|remind|buy|purchase|order)\b/i.test(rawMessage);
        if (isUnsupportedTask) {
          responseText = 'I am Ronin, your media and cinema companion. I cannot assist with tasks outside of RoninPLEX (such as ordering food, ride hailing, or external services), but I stand ready to discover films, explore television series, or guide your viewing journey.';
          avatarState = 'curious';
          break;
        }

        if (sq.text && !intent.entities.conversationalSubtype && !isUnsupportedTask) {
          // Bounded fallback: Attempt to search archives for the title rather than assuming small-talk
          const searchRes = await roninSearch.search({
            query: sq.text,
            searchQuery: sq,
            limit: 6,
          });
          if (searchRes.results.length > 0) {
            mediaResults = searchRes.results;
            responseText = `Discovered ${mediaResults.length} chronicles matching "${sq.text}":`;
            break;
          }
        }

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

    // Update authoritative active media context if fresh media results were produced.
    // For comparison queries and ordinal actions, preserve the broader active context so subsequent selections work.
    if (
      mediaResults.length > 0 &&
      !intent.entities.comparisonType &&
      !intent.entities.params?.ambiguousBest &&
      intent.entities.ordinalIndex === undefined
    ) {
      this.activeMediaContext = mediaResults;
      recordLiteMediaContext(mediaResults);
    }

    // Measure latency
    const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const response: RoninChatResponse = {
      message: finalMessage,
      spokenText: toSpokenText(finalMessage),
      mode,
      intent,
      suggestedActions,
      mediaResults,
      availabilityStatus,
      toolCalls,
      avatarState,
      voice: {
        enabled: false,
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

  /**
   * Deterministic structured command execution.
   * Resolves truth against local data, executes allowlisted actions,
   * enforces safety & confirmation gates, and returns modality-neutral response text.
   * ZERO DEPENDENCY ON TTS.
   */
  public async executeCommand(
    cmd: RoninStructuredCommand,
    options?: { confirmed?: boolean }
  ): Promise<RoninCommandExecutionResult> {
    if (cmd.isForbidden) {
      return {
        command: cmd,
        actionResults: [],
        success: false,
        hasPartialFailure: false,
        response: {
          text: cmd.rejectionReason || 'Command rejected by policy: Unauthorized operation.',
        },
      };
    }

    if (cmd.requiresConfirmation && !options?.confirmed) {
      return {
        command: cmd,
        actionResults: [],
        success: false,
        hasPartialFailure: false,
        requiresConfirmation: true,
        response: {
          text: cmd.confirmationPrompt || 'This action requires confirmation.',
        },
      };
    }

    const actionResults: RoninActionResult[] = [];
    const responseClauses: string[] = [];
    let hasFailure = false;

    for (let i = 0; i < cmd.actions.length; i++) {
      const action = cmd.actions[i];

      try {
        switch (action.type) {
          case 'playback': {
            if (action.action === 'play') {
              const query = (action.mediaQuery || '').trim();
              const epRef = action.episodeReference;

              // 1. Plain "play" without query: resume active playback
              if (!query) {
                const toolRes = await roninTools.execute({
                  id: `tc_${Date.now()}_resume`,
                  name: 'resume',
                  args: {},
                });
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: toolRes.success,
                  error: toolRes.error,
                });
                if (!toolRes.success) hasFailure = true;
                responseClauses.push(
                  toolRes.success
                    ? generateConciseResponse({ action: 'resume' })
                    : (toolRes.error || 'Playback control not available.')
                );
                break;
              }

              // 2. Media Discovery & Identity Resolution via roninSearch
              const searchRes = await roninSearch.search({
                query,
                mediaType: action.mediaType || 'all',
                limit: 5,
              });

              if (!searchRes || !searchRes.results || searchRes.results.length === 0) {
                hasFailure = true;
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: `No matching media found for "${query}".`,
                });
                responseClauses.push(`Could not find "${query}" in the archives.`);
                break;
              }

              const matchedMedia = searchRes.results[0];
              let targetSeason: number | undefined;
              let targetEpisode: number | undefined;

              if (matchedMedia.mediaType === 'movie') {
                targetSeason = undefined;
                targetEpisode = undefined;
              } else {
                // Episodic: TV Show or Anime
                if (epRef?.type === 'resume') {
                  const allProgress = storage.getAllPlaybackProgress();
                  const matched = allProgress.find(item =>
                    item.id === matchedMedia.rawId ||
                    item.title.toLowerCase().includes(query.toLowerCase()) ||
                    matchedMedia.title.toLowerCase().includes(item.title.toLowerCase())
                  );

                  if (matched && matched.currentTime >= 15 && (matched.progressPercent === undefined || matched.progressPercent < 95)) {
                    targetSeason = matched.seasonNumber || 1;
                    targetEpisode = matched.episodeNumber || 1;
                  } else {
                    hasFailure = true;
                    actionResults.push({
                      actionIndex: i,
                      action,
                      success: false,
                      data: { reason: 'no_resume_progress' },
                      error: `No saved progress found for "${matchedMedia.title}".`,
                    });
                    responseClauses.push(`No saved progress found for "${matchedMedia.title}".`);
                    break;
                  }
                } else if (epRef?.type === 'last_watched') {
                  const allProgress = storage.getAllPlaybackProgress();
                  const watched = storage.getWatched();
                  const matchedProg = allProgress.find(item =>
                    item.id === matchedMedia.rawId ||
                    item.title.toLowerCase().includes(query.toLowerCase())
                  );
                  const matchedWatched = watched.find(item =>
                    item.id === matchedMedia.rawId ||
                    item.title.toLowerCase().includes(query.toLowerCase())
                  );

                  targetSeason = matchedProg?.seasonNumber || 1;
                  targetEpisode = matchedProg?.episodeNumber || 1;
                } else if (epRef?.type === 'specific_episode') {
                  targetSeason = epRef.season || 1;
                  targetEpisode = epRef.episode || 1;
                } else if (epRef?.type === 'first_episode') {
                  targetSeason = 1;
                  targetEpisode = 1;
                } else if (epRef?.type === 'latest_available') {
                  targetSeason = 1;
                  targetEpisode = (matchedMedia.metadata as any)?.numberOfEpisodes || 1;
                } else {
                  // Default for episodic media: Episode 1
                  targetSeason = 1;
                  targetEpisode = 1;
                }
              }

              if (matchedMedia.mediaType === 'anime') {
                targetSeason = undefined;
              }

              // 3. Launch playback route via canonical play tool
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_play`,
                name: 'play',
                args: {
                  id: matchedMedia.rawId,
                  mediaType: matchedMedia.mediaType,
                  season: targetSeason,
                  episode: targetEpisode,
                },
              });

              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                data: {
                  id: matchedMedia.rawId,
                  mediaType: matchedMedia.mediaType,
                  title: matchedMedia.title,
                  season: targetSeason,
                  episode: targetEpisode,
                  route: (toolRes.data as any)?.route,
                },
                error: toolRes.error,
              });

              if (!toolRes.success) {
                hasFailure = true;
                responseClauses.push(toolRes.error || `Unable to launch playback for "${matchedMedia.title}".`);
              } else {
                responseClauses.push(
                  generateConciseResponse({
                    action: epRef?.type === 'resume' ? 'resume' : 'play',
                    title: matchedMedia.title,
                    season: targetSeason,
                    episode: targetEpisode,
                  })
                );
              }
            } else if (action.action === 'pause') {
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_pause`,
                name: 'pause',
                args: {},
              });
              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                error: toolRes.error,
              });
              if (!toolRes.success) hasFailure = true;
              responseClauses.push(
                toolRes.success ? generateConciseResponse({ action: 'pause' }) : (toolRes.error || 'Failed to pause playback.')
              );
            } else if (action.action === 'stop') {
              actionResults.push({
                actionIndex: i,
                action,
                success: false,
                error: 'Stop playback command is currently unsupported. Say "pause" to pause playback.',
              });
              hasFailure = true;
              responseClauses.push('Stop playback command is currently unsupported. Say "pause" to pause playback.');
            } else if (action.action === 'resume') {
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_resume`,
                name: 'resume',
                args: {},
              });
              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                error: toolRes.error,
              });
              if (!toolRes.success) hasFailure = true;
              responseClauses.push(
                toolRes.success ? generateConciseResponse({ action: 'resume' }) : (toolRes.error || 'Failed to resume playback.')
              );
            } else if (action.action === 'seek') {
              const seconds = action.seconds;
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_seek`,
                name: 'seek',
                args: { seconds },
              });
              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                data: toolRes.data,
                error: toolRes.error,
              });
              if (!toolRes.success) hasFailure = true;
              responseClauses.push(
                toolRes.success
                  ? generateConciseResponse({ action: 'seek', seconds })
                  : (toolRes.error || 'Failed to seek playback.')
              );
            } else if (action.action === 'next') {
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_next_ep`,
                name: 'next_episode',
                args: {},
              });
              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                data: toolRes.data,
                error: toolRes.error,
              });
              if (!toolRes.success) hasFailure = true;
              responseClauses.push(
                toolRes.success
                  ? generateConciseResponse({ action: 'next' })
                  : (toolRes.error || 'Failed to navigate to next episode.')
              );
            } else if (action.action === 'previous') {
              const toolRes = await roninTools.execute({
                id: `tc_${Date.now()}_prev_ep`,
                name: 'previous_episode',
                args: {},
              });
              actionResults.push({
                actionIndex: i,
                action,
                success: toolRes.success,
                data: toolRes.data,
                error: toolRes.error,
              });
              if (!toolRes.success) hasFailure = true;
              responseClauses.push(
                toolRes.success
                  ? generateConciseResponse({ action: 'previous' })
                  : (toolRes.error || 'Failed to navigate to previous episode.')
              );
            }
            break;
          }

          case 'settings': {
            if (action.setting === 'clear_watched') {
              if (!options?.confirmed) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: 'Confirmation required',
                });
                hasFailure = true;
                responseClauses.push('Confirmation required to clear watch history.');
              } else {
                storage.clearWatched();
                actionResults.push({ actionIndex: i, action, success: true });
                responseClauses.push(generateConciseResponse({ action: 'clear_watched' }));
              }
            } else if (action.setting === 'clear_history') {
              if (!options?.confirmed) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: 'Confirmation required',
                });
                hasFailure = true;
                responseClauses.push('Confirmation required to clear search history.');
              } else {
                storage.clearSearchHistory();
                actionResults.push({ actionIndex: i, action, success: true });
                responseClauses.push(generateConciseResponse({ action: 'clear_history' }));
              }
            } else if (action.setting === 'reset_preferences') {
              if (!options?.confirmed) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: 'Confirmation required',
                });
                hasFailure = true;
                responseClauses.push('Confirmation required to reset preferences.');
              } else {
                storage.resetPreferences();
                actionResults.push({ actionIndex: i, action, success: true });
                responseClauses.push(generateConciseResponse({ action: 'reset_preferences' }));
              }
            } else if (action.setting === 'subtitles') {
              const enabled = Boolean(action.value?.enabled);
              const capCheck = playerCapabilityService.canExecute('subtitles', enabled);
              if (!capCheck.executable) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: capCheck.reason,
                });
                hasFailure = true;
                responseClauses.push(capCheck.honestExplanation || "I can't control subtitles for this provider.");
              } else {
                await roninTools.execute({
                  id: `tc_${Date.now()}_sub`,
                  name: 'change_subtitles',
                  args: { enabled },
                });
                actionResults.push({ actionIndex: i, action, success: true, data: { enabled } });
                responseClauses.push(generateConciseResponse({ action: 'subtitles', enabled }));
              }
            } else if (action.setting === 'audio') {
              const language = action.value?.language || 'sub';
              const capCheck = playerCapabilityService.canExecute('audio', language);
              if (!capCheck.executable) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: capCheck.reason,
                });
                hasFailure = true;
                responseClauses.push(capCheck.honestExplanation || "I can't control audio tracks for this provider.");
              } else {
                await roninTools.execute({
                  id: `tc_${Date.now()}_audio`,
                  name: 'change_audio',
                  args: { language },
                });
                actionResults.push({ actionIndex: i, action, success: true, data: { language } });
                responseClauses.push(generateConciseResponse({ action: 'audio', language }));
              }
            } else if (action.setting === 'quality') {
              const quality = action.value?.quality || 'auto';
              const capCheck = playerCapabilityService.canExecute('quality', quality);
              if (!capCheck.executable) {
                actionResults.push({
                  actionIndex: i,
                  action,
                  success: false,
                  error: capCheck.reason,
                });
                hasFailure = true;
                responseClauses.push(capCheck.honestExplanation || `Could not set quality to ${quality}.`);
              } else {
                await roninTools.execute({
                  id: `tc_${Date.now()}_qual`,
                  name: 'change_quality',
                  args: { quality },
                });
                actionResults.push({ actionIndex: i, action, success: true, data: { quality } });
                responseClauses.push(generateConciseResponse({ action: 'quality', quality }));
              }
            } else if (action.setting === 'autoplay') {
              const enabled = Boolean(action.value?.enabled);
              storage.savePreferences({ autoNextEpisode: enabled });
              actionResults.push({ actionIndex: i, action, success: true, data: { enabled } });
              responseClauses.push(generateConciseResponse({ action: 'autoplay', enabled }));
            }
            break;
          }

          case 'search': {
            const query = action.query || '';
            await roninTools.execute({
              id: `tc_${Date.now()}_search`,
              name: 'search_media',
              args: { query, mediaType: action.mediaType || 'all' },
            });
            actionResults.push({ actionIndex: i, action, success: true, data: { query, mediaType: action.mediaType } });
            responseClauses.push(generateConciseResponse({ action: 'search', query }));
            break;
          }

          case 'navigate':
          case 'navigation': {
            const navPath = action.path || '/';
            await roninTools.execute({
              id: `tc_${Date.now()}_nav`,
              name: 'navigate_app',
              args: { path: navPath },
            });
            actionResults.push({ actionIndex: i, action, success: true, data: { path: navPath, action: action.action } });
            if (action.action === 'media_details') {
              responseClauses.push(`Opening ${action.mediaQuery || 'details'}.`);
            } else if (navPath === '/watchlist' || action.action === 'watchlist') {
              responseClauses.push('Opening your Watchlist.');
            } else if (navPath === '/settings' || action.action === 'settings') {
              responseClauses.push('Opening Settings.');
            } else if (navPath === '/anime' || action.action === 'anime') {
              responseClauses.push('Opening Anime.');
            } else if (navPath === '/movies' || action.action === 'movies') {
              responseClauses.push('Opening Movies.');
            } else if (navPath === '/tv' || action.action === 'tv') {
              responseClauses.push('Opening TV Shows.');
            } else if (navPath === '/' || action.action === 'home') {
              responseClauses.push('Returning home.');
            } else {
              responseClauses.push(`Navigating to ${navPath}.`);
            }
            break;
          }

          case 'watchlist': {
            if (action.action === 'add' || action.action === 'remove') {
              if (action.mediaQuery) {
                // First search to resolve the entity
                const searchRes = await roninSearch.search({ query: action.mediaQuery, limit: 5 });
                if (searchRes.results.length > 0) {
                  const matches = searchRes.results;
                  const queryLower = action.mediaQuery.toLowerCase();
                  const exactMatch = matches.find(m => m.title.toLowerCase() === queryLower);
                  if (!exactMatch && matches.length > 1) {
                    actionResults.push({
                      actionIndex: i,
                      action,
                      success: false,
                      error: 'Ambiguous title',
                      data: { candidates: matches },
                    });
                    responseClauses.push(`I found multiple chronicles matching "${action.mediaQuery}". Which one did you mean?`);
                    break;
                  }

                  const media = exactMatch || matches[0];
                  
                  if (action.action === 'add') {
                    const itemToAdd: RoninMediaRef = {
                      id: media.id,
                      rawId: media.rawId,
                      mediaType: media.mediaType,
                      title: media.title,
                      posterPath: media.posterPath,
                      backdropPath: media.backdropPath,
                      releaseYear: media.releaseYear,
                      rating: media.rating,
                      source: media.source,
                      genres: media.genres,
                      runtimeMinutes: media.runtimeMinutes,
                    };
                    
                    const toolRes = await roninTools.execute({
                      id: `tc_${Date.now()}_wl_add`,
                      name: 'add_to_watchlist',
                      args: { item: itemToAdd },
                    });
                    
                    actionResults.push({
                      actionIndex: i,
                      action,
                      success: toolRes.success,
                      data: { ...(toolRes.data as any), media: itemToAdd },
                      error: toolRes.error,
                    });
                    if (toolRes.success) {
                      const resData = toolRes.data as { alreadyPresent?: boolean } | undefined;
                      if (resData?.alreadyPresent) {
                        responseClauses.push(`**${media.title}** is already in your watchlist.`);
                      } else {
                        responseClauses.push(`Added **${media.title}** to your watchlist.`);
                      }
                    } else {
                      if (toolRes.error && toolRes.error.includes('unavailable')) {
                        responseClauses.push(`I cannot update your watchlist because the library service is currently unavailable.`);
                      } else {
                        responseClauses.push(`Failed to add **${media.title}** to your watchlist: ${toolRes.error || 'storage error'}.`);
                      }
                    }
                  } else {
                    const toolRes = await roninTools.execute({
                      id: `tc_${Date.now()}_wl_rem`,
                      name: 'remove_from_watchlist',
                      args: { id: media.rawId, mediaType: media.mediaType },
                    });
                    
                    actionResults.push({
                      actionIndex: i,
                      action,
                      success: toolRes.success,
                      data: { ...(toolRes.data as any), media },
                      error: toolRes.error,
                    });
                    if (toolRes.success) {
                      responseClauses.push(`Removed **${media.title}** from your watchlist.`);
                    } else {
                      if (toolRes.error && toolRes.error.includes('unavailable')) {
                        responseClauses.push(`I cannot update your watchlist because the library service is currently unavailable.`);
                      } else if (toolRes.error && (toolRes.error.includes('not found') || toolRes.error.includes('Item not found'))) {
                        responseClauses.push(`**${media.title}** was not found in your watchlist.`);
                      } else {
                        responseClauses.push(`Failed to remove **${media.title}** from your watchlist: ${toolRes.error || 'storage error'}.`);
                      }
                    }
                  }
                } else {
                  actionResults.push({ actionIndex: i, action, success: false, error: 'Media not found' });
                  responseClauses.push(`I couldn't find "${action.mediaQuery}" to ${action.action} to your Watchlist.`);
                }
              } else {
                actionResults.push({ actionIndex: i, action, success: false, error: 'Missing media query' });
                responseClauses.push(`I'm not sure which title you want to ${action.action}.`);
              }
            } else {
              const navPath = action.path || '/watchlist';
              await roninTools.execute({
                id: `tc_${Date.now()}_nav_wl`,
                name: 'navigate_app',
                args: { path: navPath },
              });
              actionResults.push({ actionIndex: i, action, success: true, data: { path: navPath, action: action.action } });
              responseClauses.push('Opening your watchlist.');
            }
            break;
          }

          case 'help': {
            actionResults.push({ actionIndex: i, action, success: true, data: { help: true } });
            responseClauses.push(generateConciseResponse({ action: 'help' }));
            break;
          }

          case 'recommend': {
            actionResults.push({ actionIndex: i, action, success: true, data: { mood: action.mood, mediaType: action.mediaType } });
            responseClauses.push(generateConciseResponse({ action: 'recommend', mood: action.mood }));
            break;
          }

          default: {
            actionResults.push({
              actionIndex: i,
              action,
              success: false,
              error: `Unhandled action type: ${(action as any).type}`,
            });
            hasFailure = true;
            break;
          }
        }
      } catch (err) {
        actionResults.push({
          actionIndex: i,
          action,
          success: false,
          error: err instanceof Error ? err.message : String(err),
        });
        hasFailure = true;
      }
    }

    const allSuccessful = actionResults.length > 0 && actionResults.every(r => r.success);
    const hasPartialFailure = hasFailure && actionResults.some(r => r.success);

    return {
      command: cmd,
      actionResults,
      success: allSuccessful,
      hasPartialFailure,
      response: {
        text: responseClauses.join(' ') || 'Command executed.',
      },
    };
  }
}

export const roninCore = new RoninCoreService();
