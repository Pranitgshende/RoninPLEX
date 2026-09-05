import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { getBackdropUrl } from '../../utils/helpers';

interface AmbientTrailerHeroProps {
  backdropPath: string | null;
  trailerKey: string | null;
  title: string;
  children?: React.ReactNode;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export const AmbientTrailerHero: React.FC<AmbientTrailerHeroProps> = ({
  backdropPath,
  trailerKey,
  title,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const [isApiLoaded, setIsApiLoaded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [isVisible, setIsVisible] = useState(true);

  // Lazy load trigger
  useEffect(() => {
    if (!trailerKey) return;
    const timer = setTimeout(() => {
      setShouldLoad(true);
    }, 1500); // Wait for page transition and initial render
    return () => clearTimeout(timer);
  }, [trailerKey]);

  // Intersection Observer for pausing when out of view
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0 }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, []);

  // Load YT API
  useEffect(() => {
    if (!shouldLoad || !trailerKey || isApiLoaded) return;

    if (window.YT && window.YT.Player) {
      setIsApiLoaded(true);
      return;
    }

    const scriptId = 'youtube-iframe-api';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.body.appendChild(script);

      window.onYouTubeIframeAPIReady = () => {
        setIsApiLoaded(true);
      };
    } else {
      // Script is loading but not ready, poll or rely on another component's callback
      // For safety, just set a timeout fallback
      const check = setInterval(() => {
        if (window.YT && window.YT.Player) {
          setIsApiLoaded(true);
          clearInterval(check);
        }
      }, 500);
      return () => clearInterval(check);
    }
  }, [shouldLoad, trailerKey, isApiLoaded]);

  // Initialize Player
  useEffect(() => {
    if (!isApiLoaded || !shouldLoad || !trailerKey) return;
    if (playerRef.current) return;

    const playerElementId = 'ambient-trailer-player';
    
    // We create a div dynamically to hold the player so React doesn't complain about YT mutating DOM
    const playerContainer = document.getElementById(playerElementId);
    if (!playerContainer) return;

    let autoplayFallbackTimer: any = null;

    playerRef.current = new window.YT.Player(playerElementId, {
      videoId: trailerKey,
      host: 'https://www.youtube-nocookie.com',
      playerVars: {
        autoplay: 1,
        mute: 0,
        controls: 0,
        modestbranding: 1,
        rel: 0,
        playsinline: 1,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3
      },
      events: {
        onReady: (event: any) => {
          // Attempt unmuted autoplay first
          try {
            event.target.unMute();
            event.target.setVolume(100);
            if (typeof event.target.isMuted === 'function') {
              setIsMuted(event.target.isMuted());
            }
            if (isVisible) {
              const playPromise = event.target.playVideo();
              if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                  // Fall back gracefully to muted autoplay if browser autoplay policy blocks unmuted
                  try {
                    event.target.mute();
                    setIsMuted(true);
                    event.target.playVideo();
                  } catch {}
                });
              }
            }
          } catch {
            try {
              event.target.mute();
              setIsMuted(true);
              if (isVisible) {
                event.target.playVideo();
              }
            } catch {}
          }

          // Autoplay policy watchdog: if unmuted play was silently suspended by browser policy
          autoplayFallbackTimer = setTimeout(() => {
            try {
              if (event.target && typeof event.target.getPlayerState === 'function') {
                const state = event.target.getPlayerState();
                if (state !== 1 && state !== 3 && isVisible) {
                  event.target.mute();
                  setIsMuted(true);
                  event.target.playVideo();
                }
              }
            } catch {}
          }, 1800);
        },
        onStateChange: (event: any) => {
          // 0 = YT.PlayerState.ENDED: API/state-based looping for the single trailer
          if (event.data === 0) {
            try {
              event.target.seekTo(0);
              event.target.playVideo();
            } catch {}
            return;
          }

          // 1 = YT.PlayerState.PLAYING
          if (event.data === 1) {
            if (autoplayFallbackTimer) {
              clearTimeout(autoplayFallbackTimer);
            }
            setIsPlaying(true);
            try {
              if (typeof event.target.isMuted === 'function') {
                setIsMuted(event.target.isMuted());
              }
            } catch {}
          }
        },
        onError: () => {
          // Fallback handled by keeping isPlaying = false
        }
      }
    });

    return () => {
      if (autoplayFallbackTimer) {
        clearTimeout(autoplayFallbackTimer);
      }
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
      setIsPlaying(false);
    };
  }, [isApiLoaded, shouldLoad, trailerKey]); // We intentionally do not include isVisible here to avoid recreating

  // Play/Pause based on visibility
  useEffect(() => {
    if (playerRef.current && typeof playerRef.current.playVideo === 'function') {
      if (isVisible) {
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
      }
    }
  }, [isVisible]);

  return (
    <div ref={containerRef} className="relative w-full h-[60vh] lg:h-[70vh] overflow-hidden bg-background">
      {/* Fallback / Initial Poster */}
      <img
        src={getBackdropUrl(backdropPath, 'original')}
        alt={title}
        className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-1000 motion-reduce:transition-none motion-reduce:duration-0 ${isPlaying ? 'opacity-0' : 'opacity-100'}`}
      />
      
      {/* Trailer Container */}
      {shouldLoad && trailerKey && (
        <div className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-1000 motion-reduce:transition-none motion-reduce:duration-0 ${isPlaying ? 'opacity-100' : 'opacity-0'}`}>
          {/* 
            YT Player needs to act like object-cover. 
            We make it massive enough to bleed out of the edges.
          */}
          <div className="absolute top-1/2 left-1/2 w-[300vw] h-[168.75vw] md:w-[150vw] md:h-[84.375vw] xl:w-[120vw] xl:h-[67.5vw] -translate-x-1/2 -translate-y-1/2">
            <div id="ambient-trailer-player" className="w-full h-full" />
          </div>
        </div>
      )}

      {/* Gradients */}
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-black/30 pointer-events-none" />
      <div className="absolute inset-0 bg-hero-side-gradient opacity-80 pointer-events-none" />

      {/* Audio Toggle Button */}
      {isPlaying && (
        <div className="absolute bottom-6 right-6 z-30">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (playerRef.current) {
                if (isMuted) {
                  try {
                    playerRef.current.unMute();
                    playerRef.current.setVolume(100);
                    setIsMuted(false);
                  } catch {}
                } else {
                  try {
                    playerRef.current.mute();
                    setIsMuted(true);
                  } catch {}
                }
              }
            }}
            className="p-3 rounded-full bg-black/70 hover:bg-black/90 text-white backdrop-blur-md border border-white/10 shadow-xl transition-all group pointer-events-auto"
            title={isMuted ? "Unmute Trailer" : "Mute Trailer"}
          >
            {isMuted ? (
              <VolumeX className="w-5 h-5 text-slate-300 group-hover:text-white" />
            ) : (
              <Volume2 className="w-5 h-5 text-brand-400 group-hover:text-brand-300" />
            )}
          </button>
        </div>
      )}

      {/* Passed Children (Back button, etc) */}
      {children}
    </div>
  );
};
