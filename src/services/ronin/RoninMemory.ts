/**
 * RONIN CORE v1.0.0 — Ronin Memory
 * Real-time, zero-duplication memory projection over storage.ts.
 * Listens to storage events and provides typed user context and memory snapshots.
 */

import { storage } from '../storage';
import {
  RoninUserMemory,
  RoninMediaNamespace,
  toRoninMediaId,
} from './RoninTypes';
import { WatchlistItem, WatchedItem, PlaybackProgress } from '../../types/user';

type MemoryListener = (memory: RoninUserMemory) => void;

class RoninMemoryService {
  private cachedSnapshot: RoninUserMemory | null = null;
  private listeners: Set<MemoryListener> = new Set();
  private isListeningToEvents: boolean = false;

  constructor() {
    this.initEventListeners();
  }

  private initEventListeners(): void {
    if (typeof window === 'undefined' || this.isListeningToEvents) return;

    const handleStorageChange = () => {
      this.invalidate();
    };

    window.addEventListener('roninplex_storage_change', handleStorageChange);
    window.addEventListener('roninplex_preferences_change', handleStorageChange);
    window.addEventListener('roninplex_home_layout_change', handleStorageChange);
    window.addEventListener('roninplex_search_history_change', handleStorageChange);
    this.isListeningToEvents = true;
  }

  /**
   * Invalidates cached snapshot and notifies registered subscribers.
   */
  public invalidate(): void {
    this.cachedSnapshot = null;
    if (this.listeners.size > 0) {
      const fresh = this.getSnapshot();
      this.listeners.forEach(listener => {
        try {
          listener(fresh);
        } catch (e) {
          console.error('[RoninMemory] Error in memory subscriber callback:', e);
        }
      });
    }
  }

  /**
   * Subscribes to changes in Ronin user memory.
   * Returns an unsubscribe function.
   */
  public subscribe(listener: MemoryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Returns a complete, current snapshot of Ronin user memory derived strictly from storage.ts.
   */
  public getSnapshot(): RoninUserMemory {
    if (this.cachedSnapshot) {
      return this.cachedSnapshot;
    }

    const preferences = storage.getPreferences();
    const watchlist = storage.getWatchlist();
    const watched = storage.getWatched();
    const continueWatching = storage.getContinueWatchingList();

    const normalizeNamespace = (mt: string): RoninMediaNamespace => {
      if (mt === 'tv') return 'tv';
      if (mt === 'anime') return 'anime';
      return 'movie';
    };

    const watchlistNamespacedIds = watchlist.map(item =>
      toRoninMediaId(normalizeNamespace(item.mediaType), item.id)
    );

    const watchedNamespacedIds = watched.map(item =>
      toRoninMediaId(normalizeNamespace(item.mediaType), item.id)
    );

    const likedMediaIds = watched
      .filter(item => Boolean(item.userLiked))
      .map(item => toRoninMediaId(normalizeNamespace(item.mediaType), item.id));

    const dislikedMediaIds = watched
      .filter(item => Boolean(item.userDisliked))
      .map(item => toRoninMediaId(normalizeNamespace(item.mediaType), item.id));

    const snapshot: RoninUserMemory = {
      timestamp: Date.now(),
      preferences,
      watchlist,
      watchlistNamespacedIds,
      watched,
      watchedNamespacedIds,
      continueWatching,
      likedMediaIds,
      dislikedMediaIds,
      topFavoriteGenres: preferences.favoriteGenreIds || [],
      searchHistory: storage.getSearchHistory(),
    };

    this.cachedSnapshot = snapshot;
    return snapshot;
  }

  // --- Fast Predicate & Lookup Helpers ---

  public getSearchHistory() {
    return storage.getSearchHistory();
  }

  public isInWatchlist(namespace: RoninMediaNamespace, rawId: string | number): boolean {
    const namespacedId = toRoninMediaId(namespace, rawId);
    const snapshot = this.getSnapshot();
    return snapshot.watchlistNamespacedIds.includes(namespacedId);
  }

  public isWatched(namespace: RoninMediaNamespace, rawId: string | number): boolean {
    const namespacedId = toRoninMediaId(namespace, rawId);
    const snapshot = this.getSnapshot();
    return snapshot.watchedNamespacedIds.includes(namespacedId);
  }

  public isLiked(namespace: RoninMediaNamespace, rawId: string | number): boolean {
    const namespacedId = toRoninMediaId(namespace, rawId);
    const snapshot = this.getSnapshot();
    return snapshot.likedMediaIds.includes(namespacedId);
  }

  public isDisliked(namespace: RoninMediaNamespace, rawId: string | number): boolean {
    const namespacedId = toRoninMediaId(namespace, rawId);
    const snapshot = this.getSnapshot();
    return snapshot.dislikedMediaIds.includes(namespacedId);
  }

  public getRecentWatched(limit: number = 10): WatchedItem[] {
    const snapshot = this.getSnapshot();
    return snapshot.watched.slice(0, limit);
  }

  public getContinueWatching(limit: number = 10): PlaybackProgress[] {
    const snapshot = this.getSnapshot();
    return snapshot.continueWatching.slice(0, limit);
  }
}

export const roninMemory = new RoninMemoryService();
