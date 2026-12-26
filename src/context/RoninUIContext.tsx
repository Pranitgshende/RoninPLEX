/**
 * RONIN CORE v2.1.5 — Ronin UI Context (Phase E)
 * Minimal state management for the global Ronin AI surface and dual-mode presentation.
 *
 * Invariant: UI presentation state ONLY.
 * Core execution, policy, confirmation, and delegate state remain
 * authoritatively owned by RoninCore and typed delegates.
 *
 * Invariant: RoninModal.tsx and RoninHUD.tsx must NEVER import PlaybackContext directly.
 * Playback presentationMode mediation is encapsulated exclusively within this provider.
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { PlaybackContext } from './PlaybackContext';

export type RoninSurfaceMode = 'modal' | 'hud';

export interface RoninUIContextType {
  isOpen: boolean;
  initialQuery?: string;
  surfaceMode: RoninSurfaceMode;
  openRonin: (query?: string, mode?: RoninSurfaceMode) => void;
  closeRonin: () => void;
  toggleRonin: () => void;
  expandToModal: () => void;
}

const RoninUIContext = createContext<RoninUIContextType | undefined>(undefined);

export const RoninUIProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState<string | undefined>(undefined);
  const [forcedMode, setForcedMode] = useState<RoninSurfaceMode | null>(null);

  const location = useLocation();
  const playback = useContext(PlaybackContext);
  const presentationMode = playback?.presentationMode ?? 'CLOSED';

  // Activation condition:
  // Active watch route (e.g. /watch/movie/123) or FULL presentation mode
  // while player is not CLOSED triggers HUD mode.
  // Catalog browsing with PiP (presentationMode === 'PIP') retains 'modal'.
  const isWatchRoute = /^\/watch(\/|$)/.test(location.pathname);
  const isFullWatchActive = presentationMode === 'FULL' || isWatchRoute;
  const shouldActivateHUD = isFullWatchActive && presentationMode !== 'CLOSED';

  const surfaceMode: RoninSurfaceMode = forcedMode || (shouldActivateHUD ? 'hud' : 'modal');

  // Auto-reset forcedMode on route change
  useEffect(() => {
    setForcedMode(null);
  }, [location.key]);

  const openRonin = useCallback((query?: string, mode?: RoninSurfaceMode) => {
    if (query !== undefined) {
      setInitialQuery(query);
    }
    if (mode) {
      setForcedMode(mode);
    }
    setIsOpen(true);
  }, []);

  const closeRonin = useCallback(() => {
    setIsOpen(false);
    setInitialQuery(undefined);
    setForcedMode(null);
  }, []);

  const toggleRonin = useCallback(() => {
    setIsOpen((prev) => {
      if (prev) {
        setInitialQuery(undefined);
        setForcedMode(null);
        return false;
      }
      return true;
    });
  }, []);

  const expandToModal = useCallback(() => {
    setForcedMode('modal');
    setIsOpen(true);
  }, []);

  return (
    <RoninUIContext.Provider
      value={{
        isOpen,
        initialQuery,
        surfaceMode,
        openRonin,
        closeRonin,
        toggleRonin,
        expandToModal,
      }}
    >
      {children}
    </RoninUIContext.Provider>
  );
};

export const useRoninUI = (): RoninUIContextType => {
  const context = useContext(RoninUIContext);
  if (!context) {
    throw new Error('useRoninUI must be used within a RoninUIProvider');
  }
  return context;
};
