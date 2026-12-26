/**
 * RONIN CORE v2.1.3 — Ronin Command Intelligence Types
 * Structured schema definitions for Ronin command parsing, truth resolution,
 * multi-action orchestration, and settings safety policies.
 * STRICTLY LOCAL-FIRST. ZERO ARBITRARY SHELL, OS, OR PROCESS PERMISSIONS.
 */

export type RoninEpisodeReferenceType =
  | 'resume'
  | 'last_watched'
  | 'latest_available'
  | 'specific_episode'
  | 'first_episode';

export interface RoninEpisodeReference {
  type: RoninEpisodeReferenceType;
  season?: number;
  episode?: number;
}

export type RoninPlaybackAction =
  | 'play'
  | 'pause'
  | 'resume'
  | 'stop'
  | 'seek'
  | 'next'
  | 'previous';

export interface RoninPlaybackCommand {
  type: 'playback';
  action: RoninPlaybackAction;
  mediaQuery?: string;
  mediaType?: 'movie' | 'tv' | 'anime' | 'all';
  episodeReference?: RoninEpisodeReference;
  route?: string;
  seconds?: number;
}

export type RoninSettingsSetting =
  | 'subtitles'
  | 'audio'
  | 'quality'
  | 'autoplay'
  | 'preferences'
  | 'clear_history'
  | 'clear_watched'
  | 'reset_preferences';

export interface RoninSettingsCommand {
  type: 'settings';
  setting: RoninSettingsSetting;
  value?: any;
  requiresConfirmation: boolean;
}

export interface RoninSearchCommand {
  type: 'search';
  query: string;
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
}

export interface RoninNavigateCommand {
  type: 'navigate' | 'navigation';
  path: string;
  action?: string;
  mediaQuery?: string;
}

export interface RoninWatchlistCommand {
  type: 'watchlist';
  action: 'add' | 'open' | 'remove';
  mediaQuery?: string;
  path?: string;
}

export interface RoninHelpCommand {
  type: 'help';
  action: 'help';
}

export interface RoninRecommendCommand {
  type: 'recommend';
  mood?: string;
  mediaType?: 'all' | 'movie' | 'tv' | 'anime';
}

export type RoninAction =
  | RoninPlaybackCommand
  | RoninSettingsCommand
  | RoninSearchCommand
  | RoninNavigateCommand
  | RoninWatchlistCommand
  | RoninHelpCommand
  | RoninRecommendCommand;

export interface RoninStructuredCommand {
  rawInput: string;
  actions: RoninAction[];
  confidence: number;
  isMultiAction: boolean;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  isForbidden?: boolean;
  rejectionReason?: string;
}

export interface RoninActionResult {
  actionIndex: number;
  action: RoninAction;
  success: boolean;
  data?: any;
  error?: string;
}

export interface RoninCommandExecutionResult {
  command: RoninStructuredCommand;
  actionResults: RoninActionResult[];
  success: boolean;
  hasPartialFailure: boolean;
  requiresConfirmation?: boolean;
  /**
   * Modality-neutral response text produced by Ronin Core.
   * Consumable directly by typed UI or piped to a TTS adapter by voice session coordinators.
   */
  response: {
    text: string;
  };
}
