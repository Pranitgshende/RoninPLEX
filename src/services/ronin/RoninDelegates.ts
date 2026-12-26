/**
 * RONIN CORE v2.1.3 — Ronin Delegates (Phase 6.6A)
 *
 * Minimal, typed, framework-independent boundaries between RoninTools
 * and the running desktop application targets (player host & router).
 */

/**
 * Minimal safe player execution delegate.
 * Connects RoninTools to the active in-app player instance.
 */
export interface IRoninPlayerDelegate {
  /**
   * Explicitly requests playback to start or resume.
   * Returns a Promise that resolves on successful playback start,
   * or rejects if playback fails (e.g. autoplay restriction, stalled stream).
   */
  play(): Promise<void>;

  /**
   * Explicitly pauses media playback synchronously.
   */
  pause(): void;

  /**
   * Seeks relative to current playhead position by signed offset in seconds.
   */
  seekRelative(seconds: number): { success: boolean; error?: string };

  /**
   * Seeks to an absolute time in seconds.
   */
  seekAbsolute?(time: number): { success: boolean; error?: string };

  /**
   * Sets player volume (0.0 to 1.0).
   */
  setVolume?(volume: number): { success: boolean; error?: string };

  /**
   * Toggles player mute state.
   */
  toggleMute?(): { success: boolean; error?: string };

  /**
   * Returns true if the active player instance is mounted and ready for controls.
   */
  isAvailable(): boolean;
}

/**
 * Minimal safe playback orchestration delegate.
 * Connects RoninTools to the application media session & episode context.
 */
export interface IRoninPlaybackDelegate {
  /**
   * Transitions to the next episode in the active TV or Anime media session.
   */
  nextEpisode(): { success: boolean; error?: string };

  /**
   * Transitions to the previous episode in the active TV or Anime media session.
   */
  previousEpisode(): { success: boolean; error?: string };

  /**
   * Changes the current presentation mode (FULL, PIP, CLOSED).
   */
  setPresentationMode?(mode: 'FULL' | 'PIP' | 'CLOSED'): { success: boolean; error?: string };

  /**
   * Returns true if an active media session exists.
   */
  isAvailable(): boolean;
}

/**
 * Minimal safe navigation execution delegate.
 * Connects RoninTools to the application client-side router.
 */
export interface IRoninNavigationDelegate {
  /**
   * Navigates to a canonical application route.
   */
  navigate(path: string): void;
}

import type { RoninMediaRef } from './RoninTypes';

/**
 * Settings delegate to safely handle player-specific operations (e.g. Anime audio, subtitles, quality)
 * without polluting the generic player delegate.
 */
export interface IRoninSettingsDelegate {
  setSubtitles?(enabled: boolean): { success: boolean; error?: string };
  setAudioTrack?(language: 'sub' | 'dub'): { success: boolean; error?: string };
  setQuality?(preset: string): { success: boolean; error?: string };
  isAvailable(): boolean;
}

/**
 * Minimal safe library delegate (Phase D).
 * Connects RoninTools to user library and storage (Watchlist & History).
 */
export interface IRoninLibraryDelegate {
  /**
   * Adds an item to the user's watchlist.
   */
  addToWatchlist(item: RoninMediaRef): Promise<{ success: boolean; alreadyPresent?: boolean; error?: string }>;

  /**
   * Removes an item from the user's watchlist by ID and media type.
   */
  removeFromWatchlist(id: string | number, mediaType: string): Promise<{ success: boolean; error?: string }>;

  /**
   * Checks if an item is already in the watchlist.
   */
  isInWatchlist(id: string | number, mediaType: string): boolean;

  /**
   * Retrieves watchlist items.
   */
  getWatchlist(limit?: number): Promise<RoninMediaRef[]>;

  /**
   * Retrieves watch history items.
   */
  getWatchHistory(limit?: number): Promise<RoninMediaRef[]>;

  /**
   * Returns true if user storage / library delegate is mounted and ready.
   */
  isAvailable(): boolean;
}

