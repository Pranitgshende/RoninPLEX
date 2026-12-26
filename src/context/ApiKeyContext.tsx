import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { tmdb, TMDBErrorReason, TMDBValidationResult } from '../services/tmdb';
import {
  storeTMDBUserCredential,
  removeTMDBUserCredential,
  isTMDBUserCredentialConfigured,
  resolveTMDBCredential,
} from '../services/credentials';
import { storage } from '../services/storage';

interface ApiKeyContextType {
  hasUserKey: boolean;
  isInitialized: boolean;
  isFallbackActive: boolean;
  isConnectionValid: boolean | null;
  lastErrorReason: TMDBErrorReason | null;
  isValidating: boolean;
  isModalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  updateApiKey: (newKey: string) => Promise<boolean>;
  updateApiKeyWithResult: (newKey: string) => Promise<TMDBValidationResult>;
  removeApiKey: () => Promise<void>;
  checkConnectionState: () => Promise<void>;
}

const ApiKeyContext = createContext<ApiKeyContextType | undefined>(undefined);

export const ApiKeyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hasUserKey, setHasUserKey] = useState<boolean>(false);
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const [isFallbackActive, setIsFallbackActive] = useState<boolean>(false);
  const [isConnectionValid, setIsConnectionValid] = useState<boolean | null>(null);
  const [lastErrorReason, setLastErrorReason] = useState<TMDBErrorReason | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const checkSeqRef = useRef<number>(0);

  const checkConnectionState = useCallback(async () => {
    const seq = ++checkSeqRef.current;
    try {
      // Check if user key is configured
      const userConfigured = await isTMDBUserCredentialConfigured();
      if (seq !== checkSeqRef.current) return;
      setHasUserKey(userConfigured);

      // See what the resolver uses
      const cred = await resolveTMDBCredential();
      if (seq !== checkSeqRef.current) return;
      if (cred) {
        setIsFallbackActive(cred.isFallback);

        // Validate in background without blocking initialization
        tmdb.testApiKeyDetailed(cred.key).then((result) => {
          if (seq !== checkSeqRef.current) return;
          setIsConnectionValid(result.ok);
          setLastErrorReason(result.ok ? null : (result.reason ?? 'network_error'));
        });
      } else {
        setIsFallbackActive(false);
        setIsConnectionValid(false);
        setLastErrorReason('invalid_key');
      }
    } finally {
      setIsInitialized(true);
    }
  }, []);

  useEffect(() => {
    checkConnectionState();

    const handleRefresh = () => {
      checkConnectionState();
    };

    window.addEventListener('roninplex_api_key_change', handleRefresh);
    window.addEventListener('roninplex_refresh', handleRefresh);
    return () => {
      window.removeEventListener('roninplex_api_key_change', handleRefresh);
      window.removeEventListener('roninplex_refresh', handleRefresh);
    };
  }, [checkConnectionState]);

  const removeApiKey = useCallback(async () => {
    await removeTMDBUserCredential();
    storage.saveCustomApiKey(''); // cleanup legacy
    window.dispatchEvent(new Event('roninplex_api_key_change'));
  }, []);

  const updateApiKeyWithResult = useCallback(async (newKey: string): Promise<TMDBValidationResult> => {
    const trimmed = newKey.trim();
    if (!trimmed) {
      await removeApiKey();
      return { ok: true };
    }
    setIsValidating(true);
    const result = await tmdb.testApiKeyDetailed(trimmed);
    setIsValidating(false);

    if (result.ok) {
      await storeTMDBUserCredential(trimmed);

      // Clean up legacy keys
      storage.saveCustomApiKey('');

      setIsConnectionValid(true);
      setLastErrorReason(null);
      window.dispatchEvent(new Event('roninplex_api_key_change'));
      return result;
    }

    setIsConnectionValid(false);
    setLastErrorReason(result.reason ?? 'network_error');
    return result;
  }, [removeApiKey]);

  const updateApiKey = useCallback(async (newKey: string): Promise<boolean> => {
    const result = await updateApiKeyWithResult(newKey);
    return result.ok;
  }, [updateApiKeyWithResult]);

  return (
    <ApiKeyContext.Provider
      value={{
        hasUserKey,
        isInitialized,
        isFallbackActive,
        isConnectionValid,
        lastErrorReason,
        isValidating,
        isModalOpen,
        openModal: () => setIsModalOpen(true),
        closeModal: () => setIsModalOpen(false),
        updateApiKey,
        updateApiKeyWithResult,
        removeApiKey,
        checkConnectionState,
      }}
    >
      {children}
    </ApiKeyContext.Provider>
  );
};

export const useApiKey = (): ApiKeyContextType => {
  const context = useContext(ApiKeyContext);
  if (!context) {
    throw new Error('useApiKey must be used within an ApiKeyProvider');
  }
  return context;
};
