import { useState, useEffect } from 'react';

type ImageStatus = 'idle' | 'loading' | 'loaded' | 'error';

class MediaImageCacheService {
  private statusMap = new Map<string, ImageStatus>();
  private pendingPromises = new Map<string, Promise<boolean>>();
  private maxEntries = 1000;

  /**
   * Check if a URL has already been verified as loaded.
   */
  isLoaded(url: string): boolean {
    return this.statusMap.get(url) === 'loaded';
  }

  /**
   * Check if a URL failed to load.
   */
  isError(url: string): boolean {
    return this.statusMap.get(url) === 'error';
  }

  /**
   * Get current status of a URL.
   */
  getStatus(url: string): ImageStatus {
    return this.statusMap.get(url) || 'idle';
  }

  /**
   * Preload an image URL with deduplication and a timeout watchdog.
   */
  preload(url: string, timeoutMs = 15000): Promise<boolean> {
    if (!url) return Promise.resolve(false);

    // If already resolved, return immediately
    const existingStatus = this.statusMap.get(url);
    if (existingStatus === 'loaded') return Promise.resolve(true);
    if (existingStatus === 'error') return Promise.resolve(false);

    // If already in flight, return the existing promise
    const inFlight = this.pendingPromises.get(url);
    if (inFlight) return inFlight;

    // Guard for environments where Image is not available (e.g. Node test suites)
    if (typeof Image === 'undefined') {
      this.setStatus(url, 'loaded');
      return Promise.resolve(true);
    }

    const promise = new Promise<boolean>((resolve) => {
      this.setStatus(url, 'loading');

      let resolved = false;
      const img = new Image();

      const cleanup = () => {
        img.onload = null;
        img.onerror = null;
        this.pendingPromises.delete(url);
      };

      const timer = window.setTimeout(() => {
        if (!resolved) {
          resolved = true;
          cleanup();
          // Do not lock as permanent error on timeout; allow native img or retry
          this.setStatus(url, 'idle');
          resolve(false);
        }
      }, timeoutMs);

      img.onload = () => {
        if (!resolved) {
          resolved = true;
          window.clearTimeout(timer);
          cleanup();
          this.setStatus(url, 'loaded');
          resolve(true);
        }
      };

      img.onerror = () => {
        if (!resolved) {
          resolved = true;
          window.clearTimeout(timer);
          cleanup();
          this.setStatus(url, 'error');
          resolve(false);
        }
      };

      img.src = url;
    });

    this.pendingPromises.set(url, promise);
    return promise;
  }

  /**
   * Preload multiple image URLs with bounded concurrency.
   */
  async preloadMany(urls: (string | null | undefined)[], maxConcurrent = 6): Promise<void> {
    const validUrls = urls.filter((u): u is string => Boolean(u));
    for (let i = 0; i < validUrls.length; i += maxConcurrent) {
      const batch = validUrls.slice(i, i + maxConcurrent);
      await Promise.allSettled(batch.map(u => this.preload(u)));
    }
  }

  private setStatus(url: string, status: ImageStatus) {
    // Basic LRU eviction if size grows beyond maxEntries
    if (this.statusMap.size >= this.maxEntries) {
      const oldestKey = this.statusMap.keys().next().value;
      if (oldestKey) this.statusMap.delete(oldestKey);
    }
    this.statusMap.set(url, status);
  }

  clear() {
    this.statusMap.clear();
    this.pendingPromises.clear();
  }
}

export const mediaImageCache = new MediaImageCacheService();

/**
 * React hook to observe and preload media images.
 * Guarantees zero flash of skeleton for already-cached images,
 * deduplicated prefetching, and fast failure fallback.
 */
export function useMediaImage(url: string | null | undefined, shouldLoad = true) {
  const [status, setStatus] = useState<ImageStatus>(() => {
    if (!url) return 'idle';
    return mediaImageCache.getStatus(url);
  });

  useEffect(() => {
    if (!url || !shouldLoad) return;

    const currentStatus = mediaImageCache.getStatus(url);
    if (currentStatus === 'loaded' || currentStatus === 'error') {
      setStatus(currentStatus);
      return;
    }

    let isMounted = true;
    mediaImageCache.preload(url).then((success) => {
      if (isMounted) {
        setStatus(success ? 'loaded' : 'error');
      }
    });

    return () => {
      isMounted = false;
    };
  }, [url, shouldLoad]);

  return {
    isLoaded: status === 'loaded',
    isError: status === 'error',
    isLoading: status === 'loading',
    status,
  };
}
