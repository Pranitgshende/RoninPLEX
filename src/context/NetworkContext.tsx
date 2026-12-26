import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { tmdb } from '../services/tmdb';
import { useRefresh } from './RefreshContext';

export type NetworkStatus = 'online' | 'offline' | 'api_unreachable';

interface NetworkContextType {
  status: NetworkStatus;
  isChecking: boolean;
  isDismissedOffline: boolean;
  lastCheckedAt: number | null;
  checkConnectivity: () => Promise<NetworkStatus>;
  dismissOffline: () => void;
}

const NetworkContext = createContext<NetworkContextType | undefined>(undefined);

async function probeGeneralConnectivity(timeoutMs: number = 4000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch('https://graphql.anilist.co', {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const NetworkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { triggerRefresh } = useRefresh();

  const [status, setStatus] = useState<NetworkStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [isDismissedOffline, setIsDismissedOffline] = useState<boolean>(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const statusRef = useRef<NetworkStatus>(status);
  const probeSeqRef = useRef<number>(0);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const checkConnectivity = useCallback(async (): Promise<NetworkStatus> => {
    const seq = ++probeSeqRef.current;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      statusRef.current = 'offline';
      setStatus('offline');
      setIsChecking(false);
      setLastCheckedAt(Date.now());
      return 'offline';
    }

    setIsChecking(true);
    try {
      const [tmdbOk, generalOk] = await Promise.all([
        tmdb.checkReachability(5000),
        probeGeneralConnectivity(4000),
      ]);

      if (seq !== probeSeqRef.current) {
        return statusRef.current;
      }

      const prevStatus = statusRef.current;
      const nextStatus: NetworkStatus = tmdbOk
        ? 'online'
        : generalOk
          ? 'api_unreachable'
          : 'offline';

      statusRef.current = nextStatus;
      setStatus(nextStatus);
      setLastCheckedAt(Date.now());

      if (prevStatus === 'offline' && nextStatus === 'online') {
        setIsDismissedOffline(false);
        triggerRefresh({ silent: true });
      } else if (nextStatus === 'online') {
        setIsDismissedOffline(false);
      }

      return nextStatus;
    } finally {
      if (seq === probeSeqRef.current) {
        setIsChecking(false);
      }
    }
  }, [triggerRefresh]);

  const dismissOffline = useCallback(() => {
    setIsDismissedOffline(true);
  }, []);

  useEffect(() => {
    checkConnectivity();

    const handleOnline = () => {
      checkConnectivity();
    };
    const handleOffline = () => {
      probeSeqRef.current++;
      statusRef.current = 'offline';
      setStatus('offline');
      setIsChecking(false);
      setLastCheckedAt(Date.now());
    };
    const handleRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ silent?: boolean }>).detail;
      if (detail?.silent) return;
      checkConnectivity();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('roninplex_refresh', handleRefresh);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('roninplex_refresh', handleRefresh);
    };
  }, [checkConnectivity]);

  return (
    <NetworkContext.Provider
      value={{
        status,
        isChecking,
        isDismissedOffline,
        lastCheckedAt,
        checkConnectivity,
        dismissOffline,
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
};

export const useNetwork = (): NetworkContextType => {
  const context = useContext(NetworkContext);
  if (!context) {
    throw new Error('useNetwork must be used within a NetworkProvider');
  }
  return context;
};
