/**
 * RONIN CORE v1.1.0 — Ronin Tools
 * Strict, allowlisted tool definitions and deterministic execution runtime.
 * Audited against real RoninPLEX application routes, storage APIs, and playback capabilities.
 * ZERO SHELL, ZERO OS, ZERO FILESYSTEM ACCESS.
 */

import { storage } from '../storage';
import { roninSearch } from './RoninSearch';
import {
  RoninJourney,
  RoninJourneyItem,
  RoninMediaRef,
  RoninToolCall,
  RoninToolDefinition,
  RoninToolName,
  RoninToolResult,
} from './RoninTypes';
import { WatchlistItem } from '../../types/user';
import { MediaType } from '../../types/tmdb';

export const RONIN_TOOL_DEFINITIONS: RoninToolDefinition[] = [
  {
    name: 'search_media',
    description: 'Searches across TMDB movies, TV series, and AniList anime with multi-signal ranking.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search term or title' },
        mediaType: { type: 'string', enum: ['all', 'movie', 'tv', 'anime'], description: 'Media category' },
        limit: { type: 'number', description: 'Maximum number of results to return' },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_media',
    description: 'Generates the navigation route and view details for a specific movie, show, or anime.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Media identifier' },
        mediaType: { type: 'string', enum: ['movie', 'tv', 'anime'], description: 'Media category' },
      },
      required: ['id', 'mediaType'],
    },
  },
  {
    name: 'play',
    description: 'Launches media playback using the canonical RoninPLEX playback route.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Media identifier' },
        mediaType: { type: 'string', enum: ['movie', 'tv', 'anime'], description: 'Media category' },
        season: { type: 'number', description: 'Season number for episodic media' },
        episode: { type: 'number', description: 'Episode number for episodic media' },
      },
      required: ['id', 'mediaType'],
    },
  },
  {
    name: 'pause',
    description: 'Dispatches pause command to the active player.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'resume',
    description: 'Dispatches resume command to the active player.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'change_audio',
    description: 'Switches the audio stream language in the player (supported for anime sub/dub).',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: 'Audio language identifier (e.g. "sub", "dub")' },
      },
      required: ['language'],
    },
  },
  {
    name: 'change_subtitles',
    description: 'Toggles or changes the active subtitle track.',
    parameters: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Enable or disable subtitles' },
        language: { type: 'string', description: 'Subtitle language identifier' },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'change_quality',
    description: 'Changes video stream playback quality level for native HLS streams.',
    parameters: {
      type: 'object',
      properties: {
        quality: { type: 'string', description: 'Quality preset (e.g. "auto", "1080p", "720p")' },
      },
      required: ['quality'],
    },
  },
  {
    name: 'manage_watchlist',
    description: 'Adds, removes, or queries titles in the user personal watchlist via storage.ts.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add', 'remove', 'check', 'list'], description: 'Watchlist action' },
        id: { type: 'number', description: 'Numeric item ID' },
        mediaType: { type: 'string', enum: ['movie', 'tv', 'anime'], description: 'Media category' },
        item: { type: 'object', description: 'Item metadata when adding to watchlist' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_library',
    description: 'Inspects or manages watched history and playback progress in user storage.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_watched', 'clear_watched', 'get_progress'], description: 'Library action' },
      },
      required: ['action'],
    },
  },
  {
    name: 'navigate_app',
    description: 'Navigates to a specific screen or section inside RoninPLEX.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Application route (e.g. "/", "/movies", "/tv", "/anime", "/watchlist", "/settings")' },
      },
      required: ['path'],
    },
  },
  {
    name: 'manage_roninplex_settings',
    description: 'Reads or modifies user preferences such as favorite genres or player settings via storage.ts.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'update', 'reset'], description: 'Settings action' },
        preferences: { type: 'object', description: 'Partial preferences to apply' },
      },
      required: ['action'],
    },
  },
  {
    name: 'create_journeys',
    description: 'Creates a structured viewing journey from real media candidates.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Name of the watch journey' },
        description: { type: 'string', description: 'Theme or narrative overview' },
        items: {
          type: 'array',
          description: 'Ordered sequence of media items in the journey',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              mediaType: { type: 'string' },
              title: { type: 'string' },
            },
          },
        },
      },
      required: ['title', 'items'],
    },
  },
];

const ALLOWED_TOOL_NAMES: Set<RoninToolName> = new Set(
  RONIN_TOOL_DEFINITIONS.map(d => d.name)
);

// Canonical verified routes from App.tsx
const ALLOWED_APPLICATION_ROUTES = [
  '/',
  '/movies',
  '/tv',
  '/anime',
  '/discover',
  '/decision',
  '/watchlist',
  '/library', // Supported alias -> /watchlist
  '/settings',
  '/search',
  '/watch',
];

export class RoninToolsRegistry {
  public isAllowedTool(name: string): name is RoninToolName {
    return ALLOWED_TOOL_NAMES.has(name as RoninToolName);
  }

  public getDefinitions(): RoninToolDefinition[] {
    return [...RONIN_TOOL_DEFINITIONS];
  }

  /**
   * Dispatches an event to the browser window safely.
   */
  private dispatchWindowEvent(eventName: string, detail: unknown): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(eventName, { detail }));
    }
  }

  /**
   * Executes an allowlisted tool deterministically.
   * NEVER throws — always returns structured RoninToolResult.
   */
  public async execute(call: RoninToolCall): Promise<RoninToolResult> {
    const { id, name, args } = call;

    if (!this.isAllowedTool(name)) {
      return {
        toolCallId: id,
        name,
        success: false,
        error: `Execution rejected: Tool '${name}' is not in the Ronin Core allowlist.`,
      };
    }

    try {
      switch (name) {
        case 'search_media': {
          const query = String(args.query || '');
          const mediaType = (args.mediaType as any) || 'all';
          const limit = typeof args.limit === 'number' ? args.limit : 20;
          const searchRes = await roninSearch.search({ query, mediaType, limit });
          return {
            toolCallId: id,
            name,
            success: true,
            data: searchRes,
          };
        }

        case 'open_media': {
          const rawId = args.id;
          const mediaType = String(args.mediaType || 'movie');
          const route = mediaType === 'anime' ? `/anime/${rawId}` : `/${mediaType}/${rawId}`;
          this.dispatchWindowEvent('roninplex_navigate', { path: route });
          return {
            toolCallId: id,
            name,
            success: true,
            data: { route, navigated: true },
          };
        }

        case 'play': {
          const rawId = args.id;
          const mediaType = String(args.mediaType || 'movie');
          let route = `/watch/${mediaType}/${rawId}`;
          if (mediaType === 'tv') {
            const season = args.season || 1;
            const episode = args.episode || 1;
            route = `/watch/tv/${rawId}/${season}/${episode}`;
          } else if (mediaType === 'anime') {
            const episode = args.episode || 1;
            route = `/watch/anime/${rawId}/${episode}`;
          }
          this.dispatchWindowEvent('roninplex_navigate', { path: route });
          return {
            toolCallId: id,
            name,
            success: true,
            data: { route, playbackStarted: true },
          };
        }

        case 'pause':
        case 'resume': {
          this.dispatchWindowEvent('roninplex_player_command', { action: name });
          return {
            toolCallId: id,
            name,
            success: true,
            data: {
              commandDispatched: name,
              note: 'Dispatched command to active player. When playing via cross-origin embed iframe, internal controls are restricted by browser security policies.',
            },
          };
        }

        case 'change_audio': {
          const language = String(args.language || 'sub').toLowerCase();
          this.dispatchWindowEvent('roninplex_player_command', { action: 'change_audio', language });
          return {
            toolCallId: id,
            name,
            success: true,
            data: {
              languageUpdated: language,
              supported: language === 'sub' || language === 'dub',
              note: 'Audio language switching is supported for native Anime playback (SUB/DUB). Movie/TV stream tracks depend on the selected provider.',
            },
          };
        }

        case 'change_subtitles': {
          const enabled = Boolean(args.enabled);
          const language = args.language ? String(args.language) : undefined;
          this.dispatchWindowEvent('roninplex_player_command', { action: 'change_subtitles', enabled, language });
          return {
            toolCallId: id,
            name,
            success: true,
            data: {
              enabled,
              language,
              note: 'Subtitle commands apply to native player instances. Cross-origin iframe embeds manage subtitles independently.',
            },
          };
        }

        case 'change_quality': {
          const quality = String(args.quality || 'auto');
          this.dispatchWindowEvent('roninplex_player_command', { action: 'change_quality', quality });
          return {
            toolCallId: id,
            name,
            success: true,
            data: {
              qualityUpdated: quality,
              note: 'Quality switching applies to native HLS streams. Embed providers manage resolution adaptively.',
            },
          };
        }

        case 'manage_watchlist': {
          const action = String(args.action || 'list');
          if (action === 'add' && args.item) {
            const success = storage.addToWatchlist(args.item as WatchlistItem);
            return { toolCallId: id, name, success, data: { added: success } };
          }
          if (action === 'remove' && args.id && args.mediaType) {
            const success = storage.removeFromWatchlist(Number(args.id), args.mediaType as MediaType);
            return { toolCallId: id, name, success, data: { removed: success } };
          }
          if (action === 'check' && args.id && args.mediaType) {
            const present = storage.isInWatchlist(Number(args.id), args.mediaType as MediaType);
            return { toolCallId: id, name, success: true, data: { isInWatchlist: present } };
          }
          const currentWatchlist = storage.getWatchlist();
          return { toolCallId: id, name, success: true, data: currentWatchlist };
        }

        case 'manage_library': {
          const action = String(args.action || 'list_watched');
          if (action === 'clear_watched') {
            const success = storage.clearWatched();
            return { toolCallId: id, name, success, data: { cleared: success } };
          }
          if (action === 'get_progress') {
            const progress = storage.getAllPlaybackProgress();
            return { toolCallId: id, name, success: true, data: progress };
          }
          const watched = storage.getWatched();
          return { toolCallId: id, name, success: true, data: watched };
        }

        case 'navigate_app': {
          const rawPath = String(args.path || '/');
          const normalizedPath = rawPath === '/library' ? '/watchlist' : rawPath;

          const isValidPath = ALLOWED_APPLICATION_ROUTES.some(
            r => normalizedPath === r || normalizedPath.startsWith(`${r}/`) || normalizedPath.startsWith(`${r}?`)
          );

          if (!isValidPath) {
            return {
              toolCallId: id,
              name,
              success: false,
              error: `Navigation rejected: Target path '${rawPath}' is outside verified application routes.`,
            };
          }

          this.dispatchWindowEvent('roninplex_navigate', { path: normalizedPath });
          return {
            toolCallId: id,
            name,
            success: true,
            data: { path: normalizedPath, navigated: true },
          };
        }

        case 'manage_roninplex_settings': {
          const action = String(args.action || 'get');
          if (action === 'reset') {
            const resetPrefs = storage.resetPreferences();
            return { toolCallId: id, name, success: true, data: resetPrefs };
          }
          if (action === 'update' && args.preferences) {
            const updated = storage.savePreferences(args.preferences);
            return { toolCallId: id, name, success: true, data: updated };
          }
          const currentPrefs = storage.getPreferences();
          return { toolCallId: id, name, success: true, data: currentPrefs };
        }

        case 'create_journeys': {
          const title = String(args.title || 'Curated Viewing Journey');
          const description = args.description ? String(args.description) : 'Curated chronological progression across real titles.';
          const rawItems = Array.isArray(args.items) ? args.items : [];

          const journeyItems: RoninJourneyItem[] = rawItems.map((item: any, index: number) => {
            const stageNames = ['Initiation', 'Rising Action', 'Climax', 'Deep Lore', 'Mastery'];
            const stageName = stageNames[index] || `Chapter ${index + 1}`;
            return {
              media: item as RoninMediaRef,
              order: index + 1,
              stageName,
              reason: item.reason || `Stage ${index + 1} progression in ${title}`,
            };
          });

          const journey: RoninJourney = {
            id: `journey_${Date.now()}`,
            title,
            description,
            theme: String(args.theme || 'Thematic Marathon'),
            mediaType: (args.mediaType as any) || 'mixed',
            items: journeyItems,
            createdAt: new Date().toISOString(),
          };

          this.dispatchWindowEvent('roninplex_journey_created', journey);
          return {
            toolCallId: id,
            name,
            success: true,
            data: journey,
          };
        }

        default:
          return {
            toolCallId: id,
            name,
            success: false,
            error: `Unimplemented handler for tool '${name}'.`,
          };
      }
    } catch (error) {
      return {
        toolCallId: id,
        name,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

export const roninTools = new RoninToolsRegistry();
