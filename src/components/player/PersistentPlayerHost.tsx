import React, { useRef, useEffect, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { usePlayback } from '../../context/PlaybackContext';
import { useGoBack } from '../../hooks/useGoBack';
import { VideoPlayer } from './VideoPlayer';
import { AnimeVideoPlayer } from './anime/AnimeVideoPlayer';
import { PlayerErrorBoundary } from './PlayerErrorBoundary';
import { playerCapabilityService } from '../../services/player/PlayerCapabilityService';
import { X, Maximize2, Play, Pause, RefreshCw, GripHorizontal, SkipBack, SkipForward, RotateCcw, RotateCw, Volume2, VolumeX, ExternalLink } from 'lucide-react';

import { EpisodeDrawer } from './EpisodeDrawer';
import { AnimeLoadingSpinner } from '../anime/AnimeLoadingSpinner';
import { MovieTvLoadingScreen } from './MovieTvLoadingScreen';
import { roninTools, IRoninPlayerDelegate, IRoninPlaybackDelegate } from '../../services/ronin';

export interface PlayerControlBridge {
  isNative: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isMuted: boolean;
  volume: number;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => void;
  seekRelative: (seconds: number) => void;
  seekTo: (time: number) => void;
  toggleMute: () => void;
  setVolume: (volume: number) => void;
}

export const PersistentPlayerHost: React.FC = () => {
  const playback = usePlayback();
  const navigate = useNavigate();
  const location = useLocation();
  const goBackFallback = playback.mediaType === 'anime' ? '/anime' : '/';
  const goBack = useGoBack(goBackFallback);
  const handlePlayerBack = () => {
    playback.closePlayer();
    goBack();
  };
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    presentationMode, mediaId, mediaType, streamResult, animeStreamSource,
    isLoading, movie, tvShow, currentEpisode, seasonNumber, episodeNumber,
    animeItem, animeEpisodes, retryCount,
    restoreSnapshot, clearRestoreSnapshot
  } = playback;

  const isAnime = mediaType === 'anime';
  const isTV = mediaType === 'tv';
  const isMovie = mediaType === 'movie';

  // PiP geometry and interaction state
  const [size, setSize] = useState<{ width: number; height: number }>(() => {
    const defaultW = Math.min(420, typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 48) : 420);
    const defaultH = Math.round((defaultW * 9) / 16);
    return { width: defaultW, height: defaultH };
  });

  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    const defaultW = Math.min(420, typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 48) : 420);
    const defaultH = Math.round((defaultW * 9) / 16);
    const posX = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - defaultW - 24) : 100;
    const posY = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - defaultH - 24) : 100;
    return { x: posX, y: posY };
  });

  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [playerBridge, setPlayerBridge] = useState<PlayerControlBridge | null>(null);
  const [scrubbingTime, setScrubbingTime] = useState<number | null>(null);

  useEffect(() => {
    if (presentationMode === 'CLOSED') {
      setPlayerBridge(null);
      setScrubbingTime(null);
    }
  }, [presentationMode]);

  // Register Ronin AI Player Delegate with active bridge
  useEffect(() => {
    if (!playerBridge) {
      roninTools.setPlayerDelegate(null);
      return;
    }

    const delegate: IRoninPlayerDelegate = {
      play: async () => {
        if (!playerBridge.isNative) {
          throw new Error('Playback control is not supported for external embed streams.');
        }
        await playerBridge.play();
      },
      pause: () => {
        if (!playerBridge.isNative) {
          throw new Error('Playback control is not supported for external embed streams.');
        }
        playerBridge.pause();
      },
      seekRelative: (seconds: number) => {
        if (!playerBridge.isNative) {
          return { success: false, error: 'Seeking is not supported for external embed streams.' };
        }
        if (!playerBridge.duration || isNaN(playerBridge.duration) || playerBridge.duration <= 0) {
          return { success: false, error: 'Media duration is unavailable for seeking.' };
        }
        try {
          playerBridge.seekRelative(seconds);
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to execute seek.' };
        }
      },
      seekAbsolute: (time: number) => {
        if (!playerBridge.isNative) {
          return { success: false, error: 'Seeking is not supported for external embed streams.' };
        }
        if (!playerBridge.duration || isNaN(playerBridge.duration) || playerBridge.duration <= 0) {
          return { success: false, error: 'Media duration is unavailable for seeking.' };
        }
        try {
          playerBridge.seekTo(time);
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to execute absolute seek.' };
        }
      },
      setVolume: (volume: number) => {
        if (!playerBridge.isNative) {
          return { success: false, error: 'Volume control is not supported for external embed streams.' };
        }
        try {
          playerBridge.setVolume(volume);
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to set volume.' };
        }
      },
      toggleMute: () => {
        if (!playerBridge.isNative) {
          return { success: false, error: 'Mute control is not supported for external embed streams.' };
        }
        try {
          playerBridge.toggleMute();
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to toggle mute.' };
        }
      },
      isAvailable: () => Boolean(playerBridge),
    };

    roninTools.setPlayerDelegate(delegate);

    return () => {
      roninTools.setPlayerDelegate(null);
    };
  }, [playerBridge]);

  // Register Ronin AI Playback (Episode Navigation) Delegate
  useEffect(() => {
    if (presentationMode === 'CLOSED' || !playback.mediaType) {
      roninTools.setPlaybackDelegate(null);
      return;
    }

    const playbackDelegate: IRoninPlaybackDelegate = {
      nextEpisode: () => {
        if (playback.presentationMode === 'CLOSED' || !playback.mediaType) {
          return { success: false, error: 'No active playback session available.' };
        }
        if (playback.mediaType === 'movie') {
          return { success: false, error: 'Episode navigation is not available for movies.' };
        }
        if (!playback.hasNextEpisode) {
          return { success: false, error: 'No next episode available.' };
        }
        try {
          playback.handleNextEpisode();
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to navigate to next episode.' };
        }
      },
      previousEpisode: () => {
        if (playback.presentationMode === 'CLOSED' || !playback.mediaType) {
          return { success: false, error: 'No active playback session available.' };
        }
        if (playback.mediaType === 'movie') {
          return { success: false, error: 'Episode navigation is not available for movies.' };
        }
        if (!playback.hasPrevEpisode) {
          return { success: false, error: 'No previous episode available.' };
        }
        try {
          playback.handlePrevEpisode();
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to navigate to previous episode.' };
        }
      },
      setPresentationMode: (mode: 'FULL' | 'PIP' | 'CLOSED') => {
        try {
          if (mode === 'PIP') {
            playback.enterPiP();
          } else if (mode === 'FULL') {
            playback.setPresentationMode('FULL');
          } else if (mode === 'CLOSED') {
            playback.closePlayer();
          }
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message || 'Failed to change presentation mode.' };
        }
      },
      isAvailable: () => playback.presentationMode !== 'CLOSED' && playback.mediaType !== null,
    };

    roninTools.setPlaybackDelegate(playbackDelegate);

    return () => {
      roninTools.setPlaybackDelegate(null);
    };
  }, [
    presentationMode,
    playback.mediaType,
    playback.hasNextEpisode,
    playback.hasPrevEpisode,
    playback.handleNextEpisode,
    playback.handlePrevEpisode,
  ]);

  // Synchronize PlayerCapabilityService with the active stream state
  useEffect(() => {
    const hasStream = Boolean(streamResult?.url || animeStreamSource?.sourceUrl);
    const isEmbed = animeStreamSource?.isEmbed || streamResult?.isEmbed;
    
    playerCapabilityService.setPlayerState({
      hasActiveStream: hasStream && presentationMode !== 'CLOSED',
      streamType: isEmbed ? 'embed' : 'hls',
      providerId: playback.activeProviderId || (animeStreamSource?.isEmbed ? 'vidlink' : 'anime-sdk'),
      isNativePlayer: playerBridge?.isNative ?? false,
    });
  }, [
    streamResult, 
    animeStreamSource, 
    playerBridge?.isNative, 
    presentationMode, 
    playback.activeProviderId
  ]);

  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || seconds < 0) return '00:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const dragStartRef = useRef<{ mouseX: number; mouseY: number; posX: number; posY: number }>({
    mouseX: 0,
    mouseY: 0,
    posX: 0,
    posY: 0,
  });

  const resizeStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    startWidth: number;
    startHeight: number;
    startX: number;
    startY: number;
    corner: 'br' | 'tl';
  }>({
    mouseX: 0,
    mouseY: 0,
    startWidth: 0,
    startHeight: 0,
    startX: 0,
    startY: 0,
    corner: 'br',
  });

  // Clamp helper keeping PiP strictly inside viewport
  const clampX = useCallback((x: number, w: number) => {
    if (typeof window === 'undefined') return x;
    return Math.max(12, Math.min(x, Math.max(12, window.innerWidth - w - 12)));
  }, []);

  const clampY = useCallback((y: number, h: number) => {
    if (typeof window === 'undefined') return y;
    return Math.max(12, Math.min(y, Math.max(12, window.innerHeight - h - 12)));
  }, []);

  // Window resize handler: keeps PiP within bounds if application window shrinks
  useEffect(() => {
    const handleWindowResize = () => {
      setSize(prev => {
        const maxW = Math.min(800, window.innerWidth - 32);
        const clampedW = Math.max(300, Math.min(prev.width, maxW));
        const clampedH = Math.round((clampedW * 9) / 16);
        return { width: clampedW, height: clampedH };
      });
      setPosition(prev => {
        const nextX = clampX(prev.x, size.width);
        const nextY = clampY(prev.y, size.height);
        return { x: nextX, y: nextY };
      });
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [clampX, clampY, size.width, size.height]);

  useEffect(() => {
    return () => {
      clearRestoreSnapshot();
    };
  }, [clearRestoreSnapshot]);

  const handleRestore = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    playback.exitPiP();
  };

  // Pointer drag event handlers
  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      posX: position.x,
      posY: position.y,
    };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const deltaX = e.clientX - dragStartRef.current.mouseX;
    const deltaY = e.clientY - dragStartRef.current.mouseY;
    const nextX = clampX(dragStartRef.current.posX + deltaX, size.width);
    const nextY = clampY(dragStartRef.current.posY + deltaY, size.height);
    setPosition({ x: nextX, y: nextY });
  };

  const handleDragPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    setIsDragging(false);
  };

  // Pointer resize event handlers
  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    corner: 'br' | 'tl'
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    setIsResizing(true);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startWidth: size.width,
      startHeight: size.height,
      startX: position.x,
      startY: position.y,
      corner,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isResizing) return;
    const { mouseX, mouseY, startWidth, startHeight, startX, startY, corner } = resizeStartRef.current;
    const minW = 300;
    const minH = 169;
    const maxW = Math.min(800, window.innerWidth - 32);

    if (corner === 'br') {
      const deltaX = e.clientX - mouseX;
      let newW = Math.max(minW, Math.min(startWidth + deltaX, maxW));
      if (startX + newW > window.innerWidth - 12) {
        newW = window.innerWidth - 12 - startX;
      }
      let newH = Math.round((newW * 9) / 16);
      if (startY + newH > window.innerHeight - 12) {
        newH = window.innerHeight - 12 - startY;
        newW = Math.round((newH * 16) / 9);
      }
      newW = Math.max(minW, newW);
      newH = Math.max(minH, newH);
      setSize({ width: newW, height: newH });
    } else if (corner === 'tl') {
      const deltaX = mouseX - e.clientX;
      let newW = Math.max(minW, Math.min(startWidth + deltaX, maxW));
      let newH = Math.round((newW * 9) / 16);
      let newX = startX - (newW - startWidth);
      let newY = startY - (newH - startHeight);

      if (newX < 12) {
        const diff = 12 - newX;
        newX = 12;
        newW -= diff;
        newH = Math.round((newW * 9) / 16);
      }
      if (newY < 12) {
        const diff = 12 - newY;
        newY = 12;
        newH -= diff;
        newW = Math.round((newH * 16) / 9);
      }
      if (newW >= minW && newH >= minH) {
        setSize({ width: newW, height: newH });
        setPosition({ x: newX, y: newY });
      }
    }
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isResizing) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    setIsResizing(false);
  };

  // Window pointer listeners ensure smooth dragging and resizing even if pointer leaves handle
  useEffect(() => {
    if (!isDragging) return;
    const handleWindowPointerMove = (e: PointerEvent) => {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      const nextX = clampX(dragStartRef.current.posX + deltaX, size.width);
      const nextY = clampY(dragStartRef.current.posY + deltaY, size.height);
      setPosition({ x: nextX, y: nextY });
    };
    const handleWindowPointerUp = () => {
      setIsDragging(false);
    };
    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
    };
  }, [isDragging, clampX, clampY, size.width, size.height]);

  useEffect(() => {
    if (!isResizing) return;
    const handleWindowPointerMove = (e: PointerEvent) => {
      const { mouseX, mouseY, startWidth, startHeight, startX, startY, corner } = resizeStartRef.current;
      const minW = 300;
      const minH = 169;
      const maxW = Math.min(800, window.innerWidth - 32);

      if (corner === 'br') {
        const deltaX = e.clientX - mouseX;
        let newW = Math.max(minW, Math.min(startWidth + deltaX, maxW));
        if (startX + newW > window.innerWidth - 12) {
          newW = window.innerWidth - 12 - startX;
        }
        let newH = Math.round((newW * 9) / 16);
        if (startY + newH > window.innerHeight - 12) {
          newH = window.innerHeight - 12 - startY;
          newW = Math.round((newH * 16) / 9);
        }
        newW = Math.max(minW, newW);
        newH = Math.max(minH, newH);
        setSize({ width: newW, height: newH });
      } else if (corner === 'tl') {
        const deltaX = mouseX - e.clientX;
        let newW = Math.max(minW, Math.min(startWidth + deltaX, maxW));
        let newH = Math.round((newW * 9) / 16);
        let newX = startX - (newW - startWidth);
        let newY = startY - (newH - startHeight);

        if (newX < 12) {
          const diff = 12 - newX;
          newX = 12;
          newW -= diff;
          newH = Math.round((newW * 9) / 16);
        }
        if (newY < 12) {
          const diff = 12 - newY;
          newY = 12;
          newH -= diff;
          newW = Math.round((newH * 16) / 9);
        }
        if (newW >= minW && newH >= minH) {
          setSize({ width: newW, height: newH });
          setPosition({ x: newX, y: newY });
        }
      }
    };
    const handleWindowPointerUp = () => {
      setIsResizing(false);
    };
    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
    };
  }, [isResizing]);

  if (presentationMode === 'CLOSED') return null;

  // Route awareness: When not on /watch route or when PIP presentationMode is set,
  // the player persists in a floating, draggable, resizable in-app overlay.
  // Boundary-aware regex guarantees /watchlist is not mistaken for /watch.
  const isOnWatchRoute = /^\/watch(\/|$)/.test(location.pathname);
  const isPiP = presentationMode === 'PIP' || !isOnWatchRoute;

  const renderPlayer = () => {
    if ((isLoading || playback.isResolvingStream) && !isAnime && !streamResult) {
      return (
        <MovieTvLoadingScreen
          message={playback.isResolvingStream ? 'Switching Provider...' : 'Connecting to Stream...'}
          provider={playback.isResolvingStream ? (playback.resolvingProviderId || playback.activeProviderName) : playback.activeProviderName}
        />
      );
    }

    if (isAnime && (isLoading || playback.isResolvingStream) && !animeItem) {
      return (
        <div className="w-full h-full bg-black flex flex-col items-center justify-center">
          <AnimeLoadingSpinner message="Preparing Anime..." />
        </div>
      );
    }

    if (isAnime && animeItem) {
      return (
        <PlayerErrorBoundary>
          <AnimeVideoPlayer
            key={`anime-${mediaId}-${episodeNumber}-${retryCount}`}
            anime={animeItem}
            episodeNumber={episodeNumber!}
            episodes={animeEpisodes}
            stream={animeStreamSource}
            isPiP={isPiP}
            initialTime={restoreSnapshot?.currentTime}
            initialIsPlaying={restoreSnapshot?.isPlaying}
            isLoading={isLoading}
            onSelectEpisode={playback.onSelectEpisode}
            onSelectRelated={playback.onSelectRelated}
            onLanguageChange={playback.setAnimeLanguage}
            onBack={handlePlayerBack}
            onRetry={playback.triggerRetry}
            onPlaybackBridge={setPlayerBridge}
          />
        </PlayerErrorBoundary>
      );
    }

    if (streamResult && streamResult.url) {
      return (
        <PlayerErrorBoundary>
          <VideoPlayer
            key={`${streamResult.url}-${retryCount}`}
            stream={streamResult}
            isPiP={isPiP}
            title={isTV ? (tvShow?.name || 'TV Series') : (movie?.title || 'Movie')}
            mediaType={isTV ? 'tv' : 'movie'}
            mediaId={mediaId!}
            seasonNumber={isTV ? seasonNumber : undefined}
            episodeNumber={isTV ? episodeNumber : undefined}
            episodeTitle={currentEpisode?.name}
            posterPath={isTV ? tvShow?.poster_path : movie?.poster_path}
            backdropPath={isTV ? tvShow?.backdrop_path : movie?.backdrop_path}
            initialTime={restoreSnapshot?.currentTime}
            initialIsPlaying={restoreSnapshot?.isPlaying}
            onBack={handlePlayerBack}
            onPrevEpisode={playback.handlePrevEpisode}
            hasPrevEpisode={playback.hasPrevEpisode}
            onNextEpisode={playback.handleNextEpisode}
            hasNextEpisode={playback.hasNextEpisode}
            onOpenEpisodeDrawer={isTV ? () => playback.setIsEpisodeDrawerOpen(true) : undefined}
            onPlaybackBridge={setPlayerBridge}
          />
        </PlayerErrorBoundary>
      );
    }

    return (
      <div className="w-full h-full bg-black flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400">
          <Play className="w-8 h-8 opacity-40" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white">
            {playback.resolutionError || 'Stream Currently Unavailable'}
          </h3>
          <p className="text-xs text-slate-400 max-w-sm">
            We couldn't connect to a working streaming source for this title. You can try a fallback provider or return to details.
          </p>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button
            onClick={() => playback.handleTryNextProvider()}
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold shadow-lg shadow-brand-600/30 transition-all flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Fallback Provider</span>
          </button>
          <button
            onClick={() => playback.triggerRetry()}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
          >
            Try Again
          </button>
          <button
            onClick={handlePlayerBack}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white text-xs font-semibold border border-white/10 transition-colors"
          >
            Return to Details
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className={
        isPiP
          ? 'fixed z-50 rounded-2xl shadow-2xl border border-white/10 group bg-black overflow-hidden select-none'
          : 'fixed z-60 bg-black overflow-hidden shadow-2xl inset-0 w-full h-full'
      }
      style={
        isPiP
          ? {
              /* Fallback docked class: fixed bottom-6 right-6 */
              left: `${position.x}px`,
              top: `${position.y}px`,
              width: `${size.width}px`,
              height: `${size.height}px`,
            }
          : undefined
      }
    >
      {/* Floating PiP Header & Controls (visible on hover, z-50 ensures physical click priority) */}
      {isPiP && (
        <div
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerUp}
          className={`absolute top-0 inset-x-0 h-11 bg-gradient-to-b from-black/90 via-black/70 to-transparent z-50 flex items-center justify-between px-3 cursor-move transition-opacity duration-200 ${
            isDragging || isResizing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
          title="Drag to reposition PiP"
        >
          <div className="flex items-center gap-2 min-w-0 pr-2 pointer-events-none">
            <GripHorizontal className="w-3.5 h-3.5 text-white/50 shrink-0" />
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-white truncate drop-shadow">
                {isAnime ? animeItem?.title : isTV ? tvShow?.name : movie?.title || 'Playing'}
              </span>
              <span className="text-[10px] text-brand-300 font-medium">Active Playback</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pointer-events-auto">
            <button
              onClick={handleRestore}
              className="px-2 py-1 rounded-lg bg-brand-600/90 hover:bg-brand-500 text-white text-[11px] font-semibold flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
              title="Expand"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand</span>
            </button>
            <button
              onClick={() => playback.closePlayer()}
              className="p-1 rounded-lg bg-white/10 hover:bg-red-600/80 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Stop Playback"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* The player: ALWAYS remains mounted in the exact same DOM position to prevent iframe unmounting */}
      <div className="w-full h-full relative">
        {renderPlayer()}
        {/* Transparent overlay during drag/resize to prevent cross-origin iframe from capturing pointer events */}
        {isPiP && (isDragging || isResizing) && (
          <div className="absolute inset-0 z-50 cursor-grabbing pointer-events-auto bg-transparent" />
        )}
      </div>

      {/* Floating PiP Bottom Control Surface (visible on hover / focus-within) */}
      {isPiP && (
        <div
          role="region"
          aria-label="Picture in picture playback controls"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-0 inset-x-0 z-50 transition-opacity duration-200 pointer-events-auto select-none opacity-0 group-hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none bg-gradient-to-t from-black/95 via-black/80 to-transparent pt-3 pb-2 px-3 pr-8 flex flex-col gap-1"
        >
          {/* Native Seekbar & Time readout */}
          {playerBridge?.isNative ? (
            <div className="flex items-center gap-2 w-full">
              <input
                type="range"
                min={0}
                max={playerBridge.duration > 0 ? playerBridge.duration : 100}
                step={0.5}
                value={scrubbingTime !== null ? scrubbingTime : (playerBridge.duration > 0 ? playerBridge.currentTime : 0)}
                disabled={!playerBridge.duration || playerBridge.duration <= 0}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setScrubbingTime(playerBridge.currentTime);
                }}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setScrubbingTime(val);
                  playerBridge.seekTo(val);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setScrubbingTime(null);
                }}
                className="flex-1 accent-brand-500 h-1 bg-white/20 rounded-lg cursor-pointer hover:h-1.5 transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
                aria-label="Seek time"
                aria-valuemin={0}
                aria-valuemax={playerBridge.duration > 0 ? Math.round(playerBridge.duration) : 0}
                aria-valuenow={Math.round(scrubbingTime !== null ? scrubbingTime : playerBridge.currentTime)}
                aria-valuetext={`${formatTime(scrubbingTime !== null ? scrubbingTime : playerBridge.currentTime)} of ${formatTime(playerBridge.duration)}`}
              />
              <span className="text-[10px] font-mono text-slate-300 shrink-0 select-none">
                {formatTime(scrubbingTime !== null ? scrubbingTime : playerBridge.currentTime)} / {formatTime(playerBridge.duration)}
              </span>
            </div>
          ) : null}

          {/* Control Buttons Row */}
          <div className="flex items-center justify-between w-full h-7">
            {/* Left Actions */}
            <div className="flex items-center gap-1">
              {playback.hasPrevEpisode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playback.handlePrevEpisode();
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label="Previous Episode"
                  title="Previous Episode (P)"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
              )}
              {playerBridge?.isNative && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playerBridge.seekRelative(-10);
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label="Rewind 10 seconds"
                  title="Rewind 10s"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Center Actions */}
            <div className="flex items-center gap-1.5">
              {playerBridge?.isNative ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playerBridge.togglePlay();
                  }}
                  className="w-7 h-7 rounded-full bg-brand-600/90 hover:bg-brand-500 text-white flex items-center justify-center transition-all shadow-md focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label={playerBridge.isPlaying ? 'Pause' : 'Play'}
                  title={playerBridge.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {playerBridge.isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
              ) : (
                <div
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-[10px] text-slate-300 border border-white/5 select-none"
                  title="Playback controls are located inside the embedded stream player"
                >
                  <ExternalLink className="w-2.5 h-2.5 text-brand-400" />
                  <span>External Stream</span>
                </div>
              )}
            </div>

            {/* Right Actions */}
            <div className="flex items-center gap-1">
              {playerBridge?.isNative && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playerBridge.seekRelative(10);
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label="Forward 10 seconds"
                  title="Forward 10s"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              )}
              {playback.hasNextEpisode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playback.handleNextEpisode();
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label="Next Episode"
                  title="Next Episode (N)"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              )}
              {playerBridge?.isNative && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playerBridge.toggleMute();
                  }}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none cursor-pointer"
                  aria-label={playerBridge.isMuted ? 'Unmute audio' : 'Mute audio'}
                  title={playerBridge.isMuted ? 'Unmute (M)' : 'Mute (M)'}
                >
                  {playerBridge.isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Corner Resize Handles */}
      {isPiP && (
        <>
          {/* Bottom-right handle */}
          <div
            onPointerDown={(e) => handleResizePointerDown(e, 'br')}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            className="absolute bottom-0 right-0 w-6 h-6 z-60 cursor-nwse-resize flex items-end justify-end p-1 select-none text-white/50 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
            title="Resize"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <path d="M9 1v8H1" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            </svg>
          </div>

          {/* Top-left handle */}
          <div
            onPointerDown={(e) => handleResizePointerDown(e, 'tl')}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            className="absolute top-0 left-0 w-6 h-6 z-40 cursor-nwse-resize flex items-start justify-start p-1 select-none text-white/50 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
            title="Resize"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <path d="M1 9V1h8" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            </svg>
          </div>
        </>
      )}

      {/* Fullscreen TV Episode Drawer */}
      {!isPiP && isTV && (
        <EpisodeDrawer
          isOpen={playback.isEpisodeDrawerOpen}
          onClose={() => playback.setIsEpisodeDrawerOpen(false)}
          tvShow={tvShow}
          currentSeasonNumber={seasonNumber || 1}
          currentEpisodeNumber={episodeNumber || 1}
          selectedSeasonNumber={playback.drawerSeasonNumber}
          onSelectSeason={playback.setDrawerSeasonNumber}
          episodes={playback.drawerSeasonEpisodes}
          isLoading={playback.isDrawerLoading}
          onSelectEpisode={(sNum, epNum) => {
            playback.onSelectEpisode(epNum, sNum);
          }}
        />
      )}
    </div>
  );
};