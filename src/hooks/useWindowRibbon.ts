import { useState, useEffect, useRef, useCallback } from 'react';

/** Check if running inside actual Tauri desktop runtime */
export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
}

export interface UseWindowRibbonOptions {
  /** Inactivity delay before auto-hiding the ribbon in milliseconds. Default 800ms */
  hideDelayMs?: number;
}

export interface UseWindowRibbonResult {
  /** Whether the window ribbon is currently visible/revealed */
  isVisible: boolean;
  /** Whether the window is currently maximized */
  isMaximized: boolean;
  /** Whether window or cinema playback is currently in fullscreen */
  isFullscreen: boolean;
  /** Whether fullscreen or cinema route is suppressing ribbon appearance */
  isSuppressed: boolean;
  /** Callback to immediately reveal the ribbon */
  revealRibbon: () => void;
  /** Callback to immediately hide the ribbon */
  hideRibbon: () => void;
  /** Callback to schedule auto-hide after hideDelayMs */
  scheduleHide: (delayOverride?: number) => void;
  /** Callback to cancel any scheduled hide */
  cancelHide: () => void;
  /** Minimize the window */
  handleMinimize: () => Promise<void>;
  /** Toggle window between maximized and restored states */
  handleToggleMaximize: () => Promise<void>;
  /** Close the window */
  handleClose: () => Promise<void>;
  /** Initiate native window dragging on pointer down */
  handleStartDragging: (e: React.PointerEvent<HTMLElement>) => void;
  /** Container focus event handlers to keep ribbon visible while focused */
  handleFocus: () => void;
  handleBlur: (e: React.FocusEvent<HTMLElement>) => void;
  /** Container pointer handlers */
  handlePointerEnter: () => void;
  handlePointerLeave: () => void;
}

export function useWindowRibbon(options: UseWindowRibbonOptions = {}): UseWindowRibbonResult {
  const { hideDelayMs = 800 } = options;

  const [isVisible, setIsVisible] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isPointerInsideRef = useRef(false);
  const hasElementFocusRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Suppressed strictly when the actual window is in fullscreen
  const isSuppressed = isFullscreen;

  const cancelHide = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideRibbon = useCallback(() => {
    cancelHide();
    setIsVisible(false);
  }, [cancelHide]);

  const scheduleHide = useCallback((delayOverride?: number) => {
    cancelHide();
    hideTimerRef.current = setTimeout(() => {
      // Only hide if pointer is not inside and no child element has focus
      if (!isPointerInsideRef.current && !hasElementFocusRef.current) {
        setIsVisible(false);
      }
    }, delayOverride ?? hideDelayMs);
  }, [cancelHide, hideDelayMs]);

  const revealRibbon = useCallback(() => {
    if (isSuppressed) return;
    cancelHide();
    setIsVisible(true);
  }, [isSuppressed, cancelHide]);

  // Synchronize Tauri window states (maximized, fullscreen) on mount and resize
  useEffect(() => {
    let unlistenResize: (() => void) | undefined;
    let isMounted = true;

    if (isTauriEnvironment()) {
      import('@tauri-apps/api/window')
        .then(async ({ getCurrentWindow }) => {
          if (!isMounted) return;
          const win = getCurrentWindow();

          try {
            const [maximized, fullscreen] = await Promise.all([
              win.isMaximized().catch(() => false),
              win.isFullscreen().catch(() => false),
            ]);
            if (isMounted) {
              setIsMaximized(Boolean(maximized));
              setIsFullscreen(Boolean(fullscreen));
            }
          } catch {
            // Ignore in dev
          }

          unlistenResize = await win.onResized(async () => {
            if (!isMounted) return;
            try {
              const [maximized, fullscreen] = await Promise.all([
                win.isMaximized().catch(() => false),
                win.isFullscreen().catch(() => false),
              ]);
              if (isMounted) {
                setIsMaximized(Boolean(maximized));
                setIsFullscreen(Boolean(fullscreen));
              }
            } catch {
              // Ignore
            }
          }).catch(() => undefined);
        })
        .catch(() => {});
    }

    return () => {
      isMounted = false;
      if (unlistenResize) unlistenResize();
      cancelHide();
    };
  }, [cancelHide]);

  // When suppressed (e.g. entered fullscreen or /watch), force hide
  useEffect(() => {
    if (isSuppressed && isVisible) {
      hideRibbon();
    }
  }, [isSuppressed, isVisible, hideRibbon]);

  const handleMinimize = useCallback(async () => {
    if (!isTauriEnvironment()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch (err) {
      console.warn('[RoninWindowRibbon] Could not minimize window:', err);
    }
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    if (!isTauriEnvironment()) {
      setIsMaximized(prev => !prev);
      return;
    }
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      await win.toggleMaximize();
      const maximized = await win.isMaximized();
      setIsMaximized(Boolean(maximized));
    } catch (err) {
      console.warn('[RoninWindowRibbon] Could not toggle maximize window:', err);
    }
  }, []);

  const handleClose = useCallback(async () => {
    if (!isTauriEnvironment()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch (err) {
      console.warn('[RoninWindowRibbon] Could not close window:', err);
    }
  }, []);

  const handleStartDragging = useCallback((e: React.PointerEvent<HTMLElement>) => {
    // Only primary (left) button initiates drag
    if (e.button !== 0) return;
    if (!isTauriEnvironment()) return;

    import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => {
        getCurrentWindow().startDragging().catch((err) => {
          console.warn('[RoninWindowRibbon] startDragging failed:', err);
        });
      })
      .catch(() => {});
  }, []);

  const handleFocus = useCallback(() => {
    hasElementFocusRef.current = true;
    revealRibbon();
  }, [revealRibbon]);

  const handleBlur = useCallback((e: React.FocusEvent<HTMLElement>) => {
    // If focus moved outside the ribbon container
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      hasElementFocusRef.current = false;
      scheduleHide(hideDelayMs);
    }
  }, [scheduleHide, hideDelayMs]);

  const handlePointerEnter = useCallback(() => {
    isPointerInsideRef.current = true;
    cancelHide();
  }, [cancelHide]);

  const handlePointerLeave = useCallback(() => {
    isPointerInsideRef.current = false;
    if (!hasElementFocusRef.current) {
      scheduleHide(hideDelayMs);
    }
  }, [scheduleHide, hideDelayMs]);

  return {
    isVisible: isVisible && !isSuppressed,
    isMaximized,
    isFullscreen,
    isSuppressed,
    revealRibbon,
    hideRibbon,
    scheduleHide,
    cancelHide,
    handleMinimize,
    handleToggleMaximize,
    handleClose,
    handleStartDragging,
    handleFocus,
    handleBlur,
    handlePointerEnter,
    handlePointerLeave,
  };
}
