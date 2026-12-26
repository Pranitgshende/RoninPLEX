import React, { useState, useEffect, useRef, useCallback } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  RotateCw,
  FastForward,
  Layers,
  Settings,
  Subtitles,
  AlertCircle,
  RefreshCw,
  X,
  Search,
  Terminal,
  Server,
  PictureInPicture,
} from 'lucide-react';
import { AnimeItem, AnimeEpisode, AnimeStreamSource, ContentLanguage } from '../../../services/anime/AnimeTypes';
import { usePlaybackSession } from '../usePlaybackSession';
import { usePlayback } from '../../../context/PlaybackContext';
import { AnimeSubtitleManager } from './AnimeSubtitleManager';
import { AnimeEpisodeController } from './AnimeEpisodeController';
import { PlayerControlBridge } from '../PersistentPlayerHost';
import { useUser } from '../../../context/UserContext';
import { storage } from '../../../services/storage';
import { ProviderMenu } from '../ProviderMenu';
import { DiagnosticsModal } from '../DiagnosticsModal';
import { streamingManager } from '../../../services/streaming/StreamingManager';
import { AnimeLoadingSpinner } from '../../anime/AnimeLoadingSpinner';
import { roninTools } from '../../../services/ronin/RoninTools';
import type { IRoninSettingsDelegate } from '../../../services/ronin/RoninDelegates';

interface AnimeVideoPlayerProps {
  anime: AnimeItem;
  episodeNumber: number;
  episodes: AnimeEpisode[];
  stream: AnimeStreamSource | null;
  isLoading: boolean;
  onSelectEpisode: (ep: number) => void;
  onSelectRelated?: (mediaId: string) => void;
  onLanguageChange?: (lang: ContentLanguage) => void;
  onBack: () => void;
  onRetry: () => void;
  initialTime?: number;
  initialIsPlaying?: boolean;
  isPiP?: boolean;
  onPlaybackBridge?: (bridge: PlayerControlBridge | null) => void;
}

export const AnimeVideoPlayer: React.FC<AnimeVideoPlayerProps> = ({
  anime,
  episodeNumber,
  episodes,
  stream,
  isLoading,
  onSelectEpisode,
  onSelectRelated,
  onLanguageChange = () => {},
  onBack,
  onRetry,
  initialTime,
  initialIsPlaying,
  isPiP = false,
  onPlaybackBridge,
}) => {
  const playbackContext = usePlayback();
  const { setPresentationMode } = playbackContext;
  
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hasAutoEnteredFullscreenRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);

  const {
    getActiveSessionId,
    setSessionState,
    setSessionInterval,
    setSessionTimeout,
    clearSessionTimeout,
    clearSessionInterval,
    disposeCurrentSession
  } = usePlaybackSession(parseInt(anime.id as string, 10) || 0, 'anime', 1, episodeNumber, null, stream?.isHLS ? 'hls' : 'mp4', stream?.sourceUrl || '');

  const { savePlaybackProgress, preferences } = useUser();
  const playback = usePlayback();
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isMediaReady, setIsMediaReady] = useState(false);

  // Subtitles & Audio
  const [subtitleManager, setSubtitleManager] = useState<AnimeSubtitleManager>(new AnimeSubtitleManager());
  const [activeSubtitle, setActiveSubtitle] = useState<string | null>('en');
  const [activeLanguage, setActiveLanguage] = useState<ContentLanguage>(stream?.language || ContentLanguage.SUB);
  const [activeQuality, setActiveQuality] = useState<string>(stream?.quality || 'auto');
  const [activeMenu, setActiveMenu] = useState<'none' | 'quality' | 'subtitle' | 'audio'>('none');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [isProviderMenuOpen, setIsProviderMenuOpen] = useState(false);

  const handleQualityChange = (q: string) => {
    setActiveQuality(q);
    setActiveMenu('none');

    if (hlsRef.current && hlsRef.current.levels && hlsRef.current.levels.length > 0) {
      if (q === 'auto') {
        hlsRef.current.currentLevel = -1;
        return;
      }
      const heightMatch = q.match(/(\d+)p/i);
      if (heightMatch) {
        const targetHeight = parseInt(heightMatch[1], 10);
        const levelIndex = hlsRef.current.levels.findIndex(l => l.height === targetHeight);
        if (levelIndex !== -1) {
          hlsRef.current.currentLevel = levelIndex;
        }
      }
    }
  };


  // Episode chunking & search for 1100+ episodes
  const [chunkIndex, setChunkIndex] = useState(0);
  const [episodeSearch, setEpisodeSearch] = useState('');
  const CHUNK_SIZE = 100;

  const totalEpCount = anime.episodeCount || episodes.length || 12;
  const navState = AnimeEpisodeController.getNavigationState(episodeNumber, episodes, totalEpCount);

  // Auto-hide controls timer
  const controlsTimeoutRef = useRef<any>(null);
  const triggerActivity = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearSessionTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setSessionTimeout(getActiveSessionId(), () => {
      if (isPlaying) {
        setShowControls(false);
        setActiveMenu('none');
      }
    }, 3500);
  };

  // Initialize stream / Hls.js
  useEffect(() => {
    setHasError(false);
    setIsBuffering(false);
    setIsMediaReady(false);
    if (autoNextTimerRef.current) {
      clearSessionInterval(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    setAutoNextCountdown(null);

    const video = videoRef.current;

    if (!isLoading && !stream) {
      setHasError(true);
      return;
    }

    if (!video || !stream) return;

    if (stream.language && stream.language !== activeLanguage) {
      setActiveLanguage(stream.language);
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    // Initialize subtitles
    const sm = new AnimeSubtitleManager(stream.subtitles || []);
    setSubtitleManager(sm);
    const active = sm.getActiveTrack();
    setActiveSubtitle(active ? active.language : null);

    const progress = storage.getPlaybackProgress(parseInt(anime.id as string, 10) || 0, 'anime', 1, episodeNumber);
    let resumeTime = progress?.currentTime || 0;
    if (initialTime !== undefined) {
      resumeTime = initialTime;
    } else if (resumeTime > 15 && progress && progress.duration - resumeTime > 60) {
      // Valid resume
    } else {
      resumeTime = 0;
    }

    if (stream.isHLS && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hlsRef.current = hls;
      hls.loadSource(stream.sourceUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (resumeTime > 0) video.currentTime = resumeTime;
        if (initialIsPlaying !== false) video.play().catch(() => setIsPlaying(false));
      });

      const retryCountRef = { current: 0 };
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (retryCountRef.current < 3) {
            retryCountRef.current += 1;
            hls.recoverMediaError();
          } else {
            setHasError(true);
          }
        }
      });
    } else if (stream.sourceUrl) {
      video.src = stream.sourceUrl;
      if (resumeTime > 0) video.currentTime = resumeTime;
      if (initialIsPlaying !== false) video.play().catch(() => setIsPlaying(false));
    }

    return () => {
      const sessionId = getActiveSessionId();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
      disposeCurrentSession(sessionId);
    };
  }, [stream, anime.id, episodeNumber, disposeCurrentSession, getActiveSessionId, isLoading]);

  // Synchronize HTML5 video textTracks mode when activeSubtitle changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    for (let i = 0; i < video.textTracks.length; i++) {
      const track = video.textTracks[i];
      if (!activeSubtitle || activeSubtitle === 'off') {
        track.mode = 'disabled';
      } else if (track.language?.toLowerCase() === activeSubtitle.toLowerCase()) {
        track.mode = 'showing';
      } else {
        track.mode = 'disabled';
      }
    }
  }, [activeSubtitle]);

  const flushProgress = useCallback((silent = true) => {
    const current = videoRef.current?.currentTime || 0;
    const dur = videoRef.current?.duration || 0;
    if (dur > 0 && current > 15) {
      savePlaybackProgress({
        id: parseInt(anime.id as string, 10) || 0,
        mediaType: 'anime',
        title: anime.title,
        posterPath: anime.poster,
        backdropPath: anime.banner || anime.poster,
        seasonNumber: 1,
        episodeNumber: episodeNumber,
        episodeTitle: `Episode ${episodeNumber}`,
        currentTime: current,
        duration: dur,
        progressPercent: (current / dur) * 100,
        lastWatchedAt: new Date().toISOString()
      }, silent);
    }
  }, [anime.id, anime.title, anime.poster, anime.banner, episodeNumber, savePlaybackProgress]);

  // Periodic progress saving (every 5 seconds)
  useEffect(() => {
    const interval = setSessionInterval(getActiveSessionId(), () => flushProgress(true), 5000);

    return () => {
      if (interval !== null) clearSessionInterval(interval);
      flushProgress(false);
    };
  }, [flushProgress, getActiveSessionId, setSessionInterval, clearSessionInterval]);

  // Video event handlers
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const cur = videoRef.current.currentTime;
    const dur = videoRef.current.duration || 0;
    setCurrentTime(cur);
    setDuration(dur);

    // Auto next countdown in last 10 seconds
    if (dur > 60 && dur - cur <= 10 && navState.hasNext && !hasStartedAutoNextRef.current && preferences.autoNextEpisode !== false) {
      hasStartedAutoNextRef.current = true;
      startAutoNextCountdown();
    }
  };

  const autoNextTimerRef = useRef<any>(null);
  const hasStartedAutoNextRef = useRef(false);

  useEffect(() => {
    hasStartedAutoNextRef.current = false;
  }, [episodeNumber]);

  const startAutoNextCountdown = () => {
    if (autoNextTimerRef.current) clearSessionInterval(autoNextTimerRef.current);
    let count = 8;
    setAutoNextCountdown(count);
    autoNextTimerRef.current = setSessionInterval(getActiveSessionId(), () => {
      count -= 1;
      if (count <= 0) {
        if (autoNextTimerRef.current) clearSessionInterval(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
        setAutoNextCountdown(null);
        handleNextEpisode();
      } else {
        setAutoNextCountdown(count);
      }
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) {
        clearSessionInterval(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
    };
  }, [episodeNumber]);

  const handleNextEpisode = () => {
    const next = AnimeEpisodeController.getNextEpisodeNumber(episodeNumber, totalEpCount);
    if (next) onSelectEpisode(next);
  };

  const handlePrevEpisode = () => {
    const prev = AnimeEpisodeController.getPrevEpisodeNumber(episodeNumber);
    if (prev) onSelectEpisode(prev);
  };

  const isNative = !stream?.isEmbed && Boolean(stream?.isHLS || stream?.sourceUrl?.endsWith('.mp4'));

  const togglePlay = useCallback(() => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }, []);

  const play = useCallback(async (): Promise<void> => {
    if (!videoRef.current) throw new Error('No media element mounted');
    if (videoRef.current.paused) {
      await videoRef.current.play();
      setIsPlaying(true);
    }
  }, []);

  const pause = useCallback((): void => {
    if (!videoRef.current) return;
    if (!videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }, []);

  const handleSeek = useCallback((time: number) => {
    if (!videoRef.current) return;
    let safeTime = time;
    if (isNaN(safeTime) || safeTime < 0) safeTime = 0;
    if (duration && safeTime > duration) safeTime = duration;

    videoRef.current.currentTime = safeTime;
    setCurrentTime(safeTime);

    if (duration && safeTime < duration - 10) {
      if (autoNextTimerRef.current) {
        clearSessionInterval(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
      setAutoNextCountdown(null);
      hasStartedAutoNextRef.current = false;
    }
  }, [duration, clearSessionInterval]);

  const toggleMute = useCallback(() => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    if (videoRef.current) videoRef.current.muted = newMuted;
  }, [isMuted]);

  const handleVolumeChange = useCallback((v: number) => {
    setVolume(v);
    if (videoRef.current) {
      videoRef.current.volume = v;
      if (v > 0 && isMuted) {
        setIsMuted(false);
        videoRef.current.muted = false;
      } else if (v === 0 && !isMuted) {
        setIsMuted(true);
        videoRef.current.muted = true;
      }
    }
  }, [isMuted]);

  // Publish authoritative control bridge to PersistentPlayerHost
  useEffect(() => {
    if (!onPlaybackBridge) return;

    if (!isNative) {
      onPlaybackBridge({
        isNative: false,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        isMuted: false,
        volume: 1,
        play: async () => { throw new Error('Playback control is not supported for external embed streams'); },
        pause: () => {},
        togglePlay: () => {},
        seekRelative: () => {},
        seekTo: () => {},
        toggleMute: () => {},
        setVolume: () => {},
      });
      return;
    }

    onPlaybackBridge({
      isNative: true,
      isPlaying,
      currentTime,
      duration,
      isMuted,
      volume,
      play: play,
      pause: pause,
      togglePlay,
      seekRelative: (sec: number) => handleSeek(currentTime + sec),
      seekTo: handleSeek,
      toggleMute,
      setVolume: handleVolumeChange,
    });
  }, [
    onPlaybackBridge,
    isNative,
    isPlaying,
    currentTime,
    duration,
    isMuted,
    volume,
    play,
    pause,
    togglePlay,
    handleSeek,
    toggleMute,
    handleVolumeChange,
  ]);

  useEffect(() => {
    return () => {
      onPlaybackBridge?.(null);
    };
  }, [onPlaybackBridge]);

  // Register settings delegate for Ronin AI capabilities
  useEffect(() => {
    const delegate: IRoninSettingsDelegate = {
      setSubtitles: (enabled: boolean) => {
        try {
          if (!enabled) {
            subtitleManager.setTrack('off');
            setActiveSubtitle(null);
          } else {
            const tracks = subtitleManager.getTracks();
            if (tracks.length > 0) {
              const enTrack = tracks.find(t => t.language.toLowerCase().startsWith('en')) || tracks[0];
              subtitleManager.setTrack(enTrack.language);
              setActiveSubtitle(enTrack.language);
            }
          }
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message };
        }
      },
      setAudioTrack: (language: 'sub' | 'dub') => {
        if (onLanguageChange) {
          onLanguageChange(language === 'sub' ? ContentLanguage.SUB : ContentLanguage.DUB);
          return { success: true };
        }
        return { success: false, error: 'Audio track switching unavailable.' };
      },
      setQuality: (preset: string) => {
        try {
          handleQualityChange(preset);
          return { success: true };
        } catch (err: any) {
          return { success: false, error: err?.message };
        }
      },
      isAvailable: () => true
    };
    
    roninTools.setSettingsDelegate(delegate);
    return () => {
      roninTools.setSettingsDelegate(null);
    };
  }, [subtitleManager, onLanguageChange]);

  const skipIntro = () => {
    if (!videoRef.current) return;
    videoRef.current.currentTime += 85;
  };

  const skipOutro = () => {
    if (!videoRef.current) return;
    videoRef.current.currentTime += 90;
  };

  useEffect(() => {
    let unmounted = false;
    import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      // Auto-enter fullscreen only on initial mount in FULL watch mode
      if (!isPiP && !hasAutoEnteredFullscreenRef.current) {
        hasAutoEnteredFullscreenRef.current = true;
        getCurrentWindow().setFullscreen(true).then(() => {
          if (!unmounted) setIsFullscreen(true);
        }).catch(err => console.warn('Could not enter window fullscreen:', err));
      } else if (isPiP) {
        // Leaving to PiP must release fullscreen
        getCurrentWindow().setFullscreen(false).then(() => {
          if (!unmounted) setIsFullscreen(false);
        }).catch(err => console.warn('Could not exit window fullscreen:', err));
      }
    }).catch(() => {});

    return () => {
      unmounted = true;
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
        getCurrentWindow().setFullscreen(false).catch(err => console.warn('Could not exit window fullscreen:', err));
      }).catch(() => {});
    };
  }, [isPiP]);

  const toggleFullscreen = () => {
    import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      win.isFullscreen().then(isFs => {
        win.setFullscreen(!isFs);
        setIsFullscreen(!isFs);
      }).catch(err => console.warn('Could not toggle fullscreen:', err));
    }).catch(() => {});
  };

  // Subtitles selection effect
  useEffect(() => {
    if (videoRef.current && videoRef.current.textTracks) {
      const tracks = videoRef.current.textTracks;
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        if (activeSubtitle === track.language) {
          track.mode = 'showing';
        } else {
          track.mode = 'hidden';
        }
      }
    }
  }, [activeSubtitle, subtitleManager]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;

      triggerActivity();
      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          break;
        case 'arrowright':
          e.preventDefault();
          handleSeek(currentTime + (preferences.seekAmount || 10));
          break;
        case 'arrowleft':
          e.preventDefault();
          handleSeek(currentTime - (preferences.seekAmount || 10));
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 'm':
          e.preventDefault();
          setIsMuted(!isMuted);
          break;
        case 'n':
          e.preventDefault();
          handleNextEpisode();
          break;
        case 'p':
          e.preventDefault();
          handlePrevEpisode();
          break;
        case 'd':
          e.preventDefault();
          setShowDiagnostics(prev => !prev);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Calculate episode chunks for 1100+ episodes
  const totalChunks = Math.ceil(totalEpCount / CHUNK_SIZE);
  const currentChunkEpisodes = React.useMemo(() => {
    const start = chunkIndex * CHUNK_SIZE + 1;
    const end = Math.min((chunkIndex + 1) * CHUNK_SIZE, totalEpCount);
    const list: number[] = [];
    for (let i = start; i <= end; i++) list.push(i);
    return list;
  }, [chunkIndex, totalEpCount]);

  // Set initial chunk to match current episode
  useEffect(() => {
    const initialChunk = Math.floor((episodeNumber - 1) / CHUNK_SIZE);
    setChunkIndex(initialChunk);
  }, [episodeNumber]);

  const showLoader = (isLoading || playbackContext.isResolvingStream || (!isMediaReady && Boolean(stream))) && !hasError;

  return (
    <div
      ref={containerRef}
      onMouseMove={triggerActivity}
      className={`relative w-full ${isPiP ? 'h-full' : 'h-screen'} bg-black overflow-hidden flex flex-col justify-center items-center select-none`}
    >
      {/* Video Element or Embed Fallback */}
      {!stream?.isEmbed && (stream?.isHLS || stream?.sourceUrl.endsWith('.mp4')) ? (
        <video
          key={stream.sourceUrl}
          ref={videoRef}
          className="w-full h-full object-contain cursor-pointer"
          onClick={togglePlay}
          onTimeUpdate={handleTimeUpdate}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setIsBuffering(false);
            setIsMediaReady(true);
          }}
          onCanPlay={() => setIsMediaReady(true)}
          onLoadedData={() => setIsMediaReady(true)}
          onError={() => setHasError(true)}
          muted={isMuted}
          playsInline
        >
          {subtitleManager.getTracks().map(track => (
            <track
              key={track.language}
              kind="subtitles"
              src={track.url}
              srcLang={track.language}
              label={track.label}
              default={activeSubtitle === track.language}
            />
          ))}
        </video>
      ) : stream?.sourceUrl ? (
        <iframe
          key={stream.sourceUrl}
          src={stream.sourceUrl}
          className="w-full h-full border-0"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          onLoad={() => setIsMediaReady(true)}
          sandbox={
            (stream.providerId === 'vidlink' || stream.sourceUrl.includes('vidlink.pro'))
              ? undefined
              : 'allow-scripts allow-same-origin allow-forms allow-presentation'
          }
        />
      ) : null}

      {/* Loading Overlay */}
      {showLoader && (
        <div 
          className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center gap-6 z-40"
          role="status"
          aria-live="polite"
        >
          <AnimeLoadingSpinner 
            message={
              playbackContext.isResolvingStream
                ? (playbackContext.resolvingProviderId ? `Connecting to ${playbackContext.resolvingProviderId}...` : 'Switching provider...')
                : (!stream ? 'Preparing Anime...' : 'Loading episode stream...')
            }
            size={isFullscreen ? 'lg' : 'md'}
          />
        </div>
      )}

      {/* Error Overlay */}
      {hasError && !showLoader && (
        <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center gap-4 z-40 p-6 text-center">
          <AlertCircle className="w-12 h-12 text-rose-500" />
          <h3 className="text-xl font-bold text-white">Playback Error</h3>
          <p className="text-xs text-slate-400 max-w-md">The selected stream provider failed to deliver the video. You may retry or switch to a secondary source.</p>
          <div className="flex gap-3">
            <button
              onClick={onRetry}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Stream</span>
            </button>
            <button
              onClick={onBack}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
            >
              Return to Anime
            </button>
          </div>
        </div>
      )}

      {/* Auto Next Countdown Banner */}
      {autoNextCountdown !== null && !isPiP && (
        <div className="absolute bottom-24 right-8 z-30 p-4 rounded-2xl bg-surface-100/90 border border-rose-500/40 text-white backdrop-blur-md shadow-2xl flex items-center gap-4 animate-fade-in">
          <div>
            <p className="text-xs font-bold text-rose-400 uppercase tracking-wider">Next Episode</p>
            <p className="text-sm font-bold text-white">Starting in {autoNextCountdown}s</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleNextEpisode}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              Play Now
            </button>
            <button
              onClick={() => {
                if (autoNextTimerRef.current) {
                  clearSessionInterval(autoNextTimerRef.current);
                  autoNextTimerRef.current = null;
                }
                setAutoNextCountdown(null);
              }}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top Header Bar */}
      <div
        className={`absolute top-0 left-0 right-0 p-6 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent transition-opacity duration-300 z-30 ${
          showControls && !isPiP ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 max-w-[65%] sm:max-w-[75%] bg-black/85 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-white/10 shadow-2xl">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
            title="Exit Player"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          <div className="min-w-0 flex flex-col justify-center">
            <h2 className="text-xs sm:text-sm font-bold text-white truncate" title={anime.title}>
              {anime.title}
            </h2>
            <p className="text-[11px] text-rose-400 font-semibold truncate" title={`Episode ${episodeNumber} of ${totalEpCount}`}>
              Episode {episodeNumber} of {totalEpCount}
            </p>
          </div>
        </div>

        {/* Action Pills */}
        <div className="flex items-center gap-2 bg-black/85 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/10 shadow-2xl shrink-0">
          <div className="relative">
            <button
              onClick={() => setIsProviderMenuOpen(prev => !prev)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Select Streaming Provider"
            >
              <Server className="w-4 h-4 text-rose-400" />
              <span className="hidden sm:inline">{playbackContext.activeProviderName || (stream?.isEmbed ? 'VidLink Anime' : 'Anime SDK')}</span>
            </button>
            {isProviderMenuOpen && (
              <ProviderMenu
                activeProviderId={playbackContext.activeProviderId || (stream?.isEmbed ? 'vidlink' : 'anime-sdk')}
                activeProviderName={playbackContext.activeProviderName || (stream?.isEmbed ? 'VidLink Anime' : 'Anime SDK')}
                mediaType="anime"
                onSelectProvider={async (pId) => {
                  setIsProviderMenuOpen(false);
                  await playbackContext.switchProvider(pId);
                }}
                isResolving={playbackContext.isResolvingStream}
                resolvingProviderId={playbackContext.resolvingProviderId}
                resolutionError={playbackContext.resolutionError}
                onClose={() => setIsProviderMenuOpen(false)}
                align="right"
              />
            )}
          </div>
          <button
            onClick={() => setShowDiagnostics(true)}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Stream Diagnostics (D)"
          >
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Diagnostics</span>
          </button>
          <button
            onClick={() => setIsDrawerOpen(true)}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Select Episode"
          >
            <Layers className="w-4 h-4 text-rose-400" />
            <span className="hidden sm:inline">Episodes</span>
          </button>
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/90 via-black/50 to-transparent transition-opacity duration-300 z-30 ${
          showControls && !isPiP ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Progress Scrubber */}
        <div className="flex items-center gap-3 mb-4">
          <span className="text-[11px] text-slate-300 font-mono">
            {Math.floor(currentTime / 60)}:{(Math.floor(currentTime % 60)).toString().padStart(2, '0')}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 100}
            value={currentTime}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="flex-1 accent-rose-500 h-1.5 bg-white/20 rounded-lg cursor-pointer"
          />
          <span className="text-[11px] text-slate-300 font-mono">
            {Math.floor(duration / 60)}:{(Math.floor(duration % 60)).toString().padStart(2, '0')}
          </span>
        </div>

          {/* Buttons Row */}
          <div className="flex items-center justify-between relative">
            {/* Left Controls */}
            <div className="flex items-center gap-3">
              <button onClick={togglePlay} className="p-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-lg mr-2">
                {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
              </button>

              <button onClick={() => handleSeek(currentTime - (preferences.seekAmount || 10))} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white" title={`-${preferences.seekAmount || 10}s`}>
                <RotateCcw className="w-5 h-5" />
              </button>

              <button onClick={() => handleSeek(currentTime + (preferences.seekAmount || 10))} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white mr-2" title={`+${preferences.seekAmount || 10}s`}>
                <RotateCw className="w-5 h-5" />
              </button>

              <button onClick={skipIntro} className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/10" title="Skip 85s Intro">
                +85s Intro
              </button>

              <button onClick={skipOutro} className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/10 mr-2" title="Skip 90s Outro">
                +90s Outro
              </button>

              <div className="flex items-center gap-2 group relative">
                <button onClick={() => {
                  const newMuted = !isMuted;
                  setIsMuted(newMuted);
                  if (videoRef.current) videoRef.current.muted = newMuted;
                }} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  type="range"
                  min={0} max={1} step={0.01}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setVolume(v);
                    if (videoRef.current) {
                      videoRef.current.volume = v;
                      if (v > 0 && isMuted) {
                        setIsMuted(false);
                        videoRef.current.muted = false;
                      } else if (v === 0 && !isMuted) {
                        setIsMuted(true);
                        videoRef.current.muted = true;
                      }
                    }
                  }}
                  className="w-20 opacity-0 group-hover:opacity-100 transition-opacity accent-rose-500 cursor-pointer h-1.5 bg-white/20 rounded-lg absolute left-12"
                />
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-3 relative">

              {/* Quality Menu */}
              {stream?.qualities && stream.qualities.length > 1 && (
                <div className="relative">
                  <button
                    onClick={() => setActiveMenu(activeMenu === 'quality' ? 'none' : 'quality')}
                    className={`px-3 py-1.5 rounded-xl border border-white/10 text-xs font-semibold transition-colors ${activeMenu === 'quality' ? 'bg-white/30 text-white' : 'bg-white/10 hover:bg-white/20 text-slate-200'}`}
                  >
                    {activeQuality === 'auto' ? 'Auto' : activeQuality}
                  </button>
                  {activeMenu === 'quality' && (
                    <div className="absolute bottom-full right-0 mb-2 w-32 bg-surface-200 border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col py-1">
                      {stream.qualities.map(q => (
                        <button
                          key={q.quality}
                          onClick={() => handleQualityChange(q.quality)}
                          className={`px-4 py-2 text-xs font-semibold text-left transition-colors ${activeQuality === q.quality ? 'bg-rose-600/30 text-rose-300' : 'text-slate-300 hover:bg-surface-300'}`}
                        >
                          {q.quality === 'auto' ? 'Auto' : q.quality}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Audio Language Menu */}
              {onLanguageChange && (
                (() => {
                  const currentEp = episodes.find(e => {
                    const epNum = typeof e.number === 'string' ? parseInt(e.number, 10) : e.number;
                    return epNum === episodeNumber;
                  });
                  const supportsDub = currentEp?.availableLanguages ? currentEp.availableLanguages.includes(ContentLanguage.DUB) : true;
                  if (!supportsDub && currentEp?.availableLanguages) return null;
                  // Better: Just don't render the Dub button if not supported.
                  return (
                    <div className="relative">
                      <button
                        onClick={() => setActiveMenu(activeMenu === 'audio' ? 'none' : 'audio')}
                        className={`px-3 py-1.5 rounded-xl border border-white/10 text-xs font-semibold transition-colors ${activeMenu === 'audio' ? 'bg-white/30 text-white' : 'bg-white/10 hover:bg-white/20 text-slate-200'}`}
                      >
                        {activeLanguage === ContentLanguage.SUB ? 'Sub' : 'Dub'}
                      </button>
                      {activeMenu === 'audio' && (
                        <div className="absolute bottom-full right-0 mb-2 w-32 bg-surface-200 border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col py-1">
                          <button
                            onClick={() => {
                              flushProgress(true);
                              setActiveLanguage(ContentLanguage.SUB);
                              onLanguageChange(ContentLanguage.SUB);
                              setActiveMenu('none');
                            }}
                            className={`px-4 py-2 text-xs font-semibold text-left transition-colors ${activeLanguage === ContentLanguage.SUB ? 'bg-rose-600/30 text-rose-300' : 'text-slate-300 hover:bg-surface-300'}`}
                          >
                            Sub
                          </button>
                          {supportsDub !== false && (
                            <button
                              onClick={() => {
                                flushProgress(true);
                                setActiveLanguage(ContentLanguage.DUB);
                                onLanguageChange(ContentLanguage.DUB);
                                setActiveMenu('none');
                              }}
                              className={`px-4 py-2 text-xs font-semibold text-left transition-colors ${activeLanguage === ContentLanguage.DUB ? 'bg-rose-600/30 text-rose-300' : 'text-slate-300 hover:bg-surface-300'}`}
                            >
                              Dub
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              )}

              {/* Subtitles Menu */}
              {(subtitleManager.getTracks().length > 0 || stream?.isEmbed) && (
                <div className="relative">
                  <button
                    onClick={() => setActiveMenu(activeMenu === 'subtitle' ? 'none' : 'subtitle')}
                    className={`p-2 rounded-xl transition-colors ${activeMenu === 'subtitle' || Boolean(activeSubtitle) ? 'text-white' : 'text-slate-400 hover:text-white'} ${activeMenu === 'subtitle' ? 'bg-white/20' : 'bg-white/10'}`}
                    title={stream?.isEmbed ? "Embed Subtitles (SOP)" : "Subtitles"}
                  >
                    <Subtitles className="w-5 h-5" />
                  </button>
                  {activeMenu === 'subtitle' && (
                    stream?.isEmbed ? (
                      <div className="absolute bottom-full right-0 mb-3 w-64 bg-surface-200/95 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col p-3 z-50 text-left space-y-2">
                        <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Embed Subtitles</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            SOP Protected
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {stream.subtitleNote || 'Subtitles are rendered internally by the embed player. Use the CC/subtitle button directly within the player controls above.'}
                        </p>
                        <div className="text-[10px] text-slate-400 bg-surface-300/50 p-2 rounded-lg border border-white/5 space-y-1">
                          <div><strong className="text-slate-300">Audio:</strong> {activeLanguage === ContentLanguage.SUB ? 'Japanese (Original)' : 'English Dub'}</div>
                          <div><strong className="text-slate-300">Captions:</strong> {activeLanguage === ContentLanguage.SUB ? 'Managed inside embed frame' : 'Disabled (Dubbed audio)'}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="absolute bottom-full right-0 mb-3 w-48 bg-surface-200/95 backdrop-blur-xl border border-white/10 rounded-xl overflow-hidden shadow-2xl flex flex-col py-1 max-h-64 overflow-y-auto z-50">
                        <div className="px-3 py-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-white/5">Captions</div>
                        <button
                          onClick={() => {
                            subtitleManager.setTrack('off');
                            setActiveSubtitle(null);
                            setActiveMenu('none');
                          }}
                          className={`px-4 py-2 text-xs font-semibold text-left transition-colors ${!activeSubtitle ? 'bg-rose-600/30 text-rose-300' : 'text-slate-300 hover:bg-surface-300'}`}
                        >
                          Off
                        </button>
                        {subtitleManager.getTracks().map(t => (
                          <button
                            key={t.language}
                            onClick={() => {
                              subtitleManager.setTrack(t.language);
                              setActiveSubtitle(t.language);
                              setActiveMenu('none');
                            }}
                            className={`px-4 py-2 text-xs font-semibold text-left transition-colors ${activeSubtitle === t.language ? 'bg-rose-600/30 text-rose-300' : 'text-slate-300 hover:bg-surface-300'}`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    )
                  )}
                </div>
              )}

              <button onClick={() => setIsDrawerOpen(true)} className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md border border-white/10">
                <Layers className="w-4 h-4 text-rose-400" />
                <span>Episodes</span>
              </button>

              <button
                onClick={() => playback.enterPiP()}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Picture-in-Picture"
              >
                <PictureInPicture className="w-5 h-5" />
              </button>

              <button onClick={toggleFullscreen} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">
                {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
              </button>
            </div>
          </div>
      </div>

      {/* Episode Drawer Modal with Chunked Pagination for 1100+ Episodes */}
      {isDrawerOpen && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-50 flex justify-end animate-fade-in">
          <div className="w-full sm:w-96 md:w-[480px] h-full bg-surface-100/95 border-l border-white/10 p-6 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div>
                <h3 className="text-lg font-bold text-white font-display">Episodes</h3>
                <p className="text-xs text-rose-400 font-semibold">{totalEpCount} Episodes Total</p>
              </div>
              <button
                onClick={() => setIsDrawerOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Seasons / Related Anime */}
            {anime.relations && anime.relations.filter(r => r.format === 'TV' || r.format === 'TV_SHORT' || r.format === 'MOVIE' || r.format === 'ONA' || r.format === 'OVA').length > 0 && (
              <div className="py-4 border-b border-white/5">
                <select
                  onChange={(e) => {
                    if (e.target.value !== anime.id && onSelectRelated) {
                      onSelectRelated(e.target.value);
                    }
                  }}
                  value={anime.id}
                  className="w-full bg-surface-200 border border-white/10 rounded-lg p-2.5 text-sm text-white font-semibold outline-none focus:border-rose-500"
                >
                  <option value={anime.id}>
                    {anime.title} (Current)
                  </option>
                  {anime.relations
                    .filter(r => r.format === 'TV' || r.format === 'TV_SHORT' || r.format === 'MOVIE' || r.format === 'ONA' || r.format === 'OVA')
                    .map(r => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.relationType ? r.relationType.replace(/_/g, ' ') : r.format})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Search & Jump Input */}
            <div className="py-4">
              <input
                type="number"
                min={1}
                max={totalEpCount}
                placeholder={`Jump to episode (1 - ${totalEpCount})...`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = parseInt((e.target as HTMLInputElement).value, 10);
                    if (val >= 1 && val <= totalEpCount) {
                      onSelectEpisode(val);
                      setIsDrawerOpen(false);
                    }
                  }
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-surface-200 border border-white/10 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Chunk Pills (e.g. 1-100, 101-200, ..., 1101+) */}
            {totalChunks > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-3 border-b border-white/5">
                {Array.from({ length: totalChunks }, (_, i) => {
                  const s = i * CHUNK_SIZE + 1;
                  const e = Math.min((i + 1) * CHUNK_SIZE, totalEpCount);
                  return (
                    <button
                      key={i}
                      onClick={() => setChunkIndex(i)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                        chunkIndex === i
                          ? 'bg-rose-600 text-white shadow-md'
                          : 'bg-surface-200 text-slate-400 hover:text-white'
                      }`}
                    >
                      {s}–{e}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Episode Grid for Selected Chunk */}
            <div className="flex-1 overflow-y-auto py-4 space-y-2 pr-1">
              {currentChunkEpisodes.map((epNum) => {
                const isCurrent = epNum === episodeNumber;
                return (
                  <button
                    key={epNum}
                    onClick={() => {
                      onSelectEpisode(epNum);
                      setIsDrawerOpen(false);
                    }}
                    className={`w-full p-3 rounded-xl text-left text-xs font-semibold flex items-center justify-between border transition-all ${
                      isCurrent
                        ? 'bg-rose-600/30 border-rose-500/50 text-white shadow-md'
                        : 'bg-surface-200/60 hover:bg-surface-200 border-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>Episode {epNum}</span>
                    {isCurrent && <span className="text-[10px] text-rose-400 font-bold uppercase">Now Playing</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* Diagnostics Modal */}
      <DiagnosticsModal
        isOpen={showDiagnostics}
        onClose={() => setShowDiagnostics(false)}
        streamType={stream?.isEmbed ? 'embed' : (stream?.isHLS ? 'hls' : 'mp4')}
        providerName={playbackContext.activeProviderName || (stream?.isEmbed ? 'VidLink Anime' : 'Anime SDK')}
        providerId={playbackContext.activeProviderId || (stream?.isEmbed ? 'vidlink' : 'anime-sdk')}
        streamUrl={stream?.sourceUrl}
        videoDimensions={videoRef.current ? { width: videoRef.current.videoWidth, height: videoRef.current.videoHeight } : null}
        currentTime={videoRef.current?.currentTime ?? currentTime}
        duration={videoRef.current?.duration ?? duration}
        bufferedSeconds={videoRef.current && videoRef.current.buffered.length > 0 ? (videoRef.current.buffered.end(videoRef.current.buffered.length - 1) - videoRef.current.currentTime) : null}
        playbackState={isBuffering ? 'buffering' : (isPlaying ? 'playing' : 'paused')}
        playbackRate={videoRef.current?.playbackRate ?? 1}
        volume={videoRef.current?.volume ?? volume}
        isMuted={isMuted}
        subtitlesAvailable={stream?.subtitlesAvailable ?? (subtitleManager.getTracks().length > 0)}
        subtitleInspectionStatus={stream?.subtitleInspectionStatus}
        subtitleNote={stream?.subtitleNote}
        activeSubtitleTrack={activeSubtitle}
        subtitleCount={subtitleManager.getTracks().length}
        isIframeLoading={showLoader}
        sandboxPolicy="allow-scripts allow-same-origin allow-forms allow-presentation"
        allowPolicy="autoplay; encrypted-media; fullscreen"
        error={hasError ? 'Stream playback error' : null}
        onReloadStream={onRetry}
      />
    </div>
  );
};

