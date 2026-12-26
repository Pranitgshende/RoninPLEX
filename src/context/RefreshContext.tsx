import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { tmdb } from '../services/tmdb';
import { streamingManager } from '../services/streaming/StreamingManager';
import { AnimeCache } from '../services/anime/AnimeCache';

export interface TriggerRefreshOptions {
  hard?: boolean;
  silent?: boolean;
}

interface RefreshContextType {
  refreshKey: number;
  isRefreshing: boolean;
  triggerRefresh: (options?: TriggerRefreshOptions) => void;
}

const RefreshContext = createContext<RefreshContextType | undefined>(undefined);

const REFRESH_DEBOUNCE_MS = 400;
const REFRESH_SPINNER_MS = 600;

export const RefreshProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const refreshKeyRef = useRef<number>(0);
  const lastTriggeredRef = useRef<number>(0);
  const spinnerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (spinnerTimerRef.current !== null) {
        clearTimeout(spinnerTimerRef.current);
      }
    };
  }, []);

  const triggerRefresh = useCallback((options: TriggerRefreshOptions = {}) => {
    if (options.hard) {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
      return;
    }

    const now = Date.now();
    if (now - lastTriggeredRef.current < REFRESH_DEBOUNCE_MS) {
      return;
    }
    lastTriggeredRef.current = now;

    setIsRefreshing(true);
    tmdb.clearCache();
    streamingManager.clearCache();
    AnimeCache.clearAll();

    const nextKey = refreshKeyRef.current + 1;
    refreshKeyRef.current = nextKey;
    setRefreshKey(nextKey);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('roninplex_refresh', {
          detail: { refreshKey: nextKey, silent: Boolean(options.silent) },
        })
      );
    }

    if (spinnerTimerRef.current !== null) {
      clearTimeout(spinnerTimerRef.current);
    }
    spinnerTimerRef.current = setTimeout(() => {
      setIsRefreshing(false);
      spinnerTimerRef.current = null;
    }, REFRESH_SPINNER_MS);
  }, []);

  return (
    <RefreshContext.Provider value={{ refreshKey, isRefreshing, triggerRefresh }}>
      {children}
    </RefreshContext.Provider>
  );
};

export const useRefresh = (): RefreshContextType => {
  const context = useContext(RefreshContext);
  if (!context) {
    throw new Error('useRefresh must be used within a RefreshProvider');
  }
  return context;
};
