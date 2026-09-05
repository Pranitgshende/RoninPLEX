import { ScrambleText } from '../../animation/components/ScrambleText';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Info, Bookmark, BookmarkCheck, Volume2, VolumeX, Sparkles, Compass, PlayCircle } from 'lucide-react';
import { Movie, TVShow } from '../../types/tmdb';
import { RatingBadge } from '../common/RatingBadge';
import { AdultBadge } from '../common/AdultBadge';
import { TrailerModal } from '../common/TrailerModal';
import { TonightPicker } from '../decision/TonightPicker';
import { getBackdropUrl, normalizeMedia } from '../../utils/helpers';
import { formatRuntime, formatYear } from '../../utils/formatting';
import { useUser } from '../../context/UserContext';
import { useAppLifecycle } from '../../context/AppLifecycleContext';
import { useTrailer } from '../../hooks/useTrailer';
import { SkeletonHero } from '../common/skeleton/SkeletonHero';

interface HeroBannerProps {
  item?: Movie | TVShow | null;
  recommendationReason?: string;
  poolItems?: (Movie | TVShow)[];
  isIntroComplete?: boolean;
  isLoading?: boolean;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  item,
  recommendationReason = 'Top personalized recommendation for tonight',
  poolItems = [],
  isIntroComplete,
  isLoading,
}) => {
  const navigate = useNavigate();

  if (isLoading || !item) {
    return <SkeletonHero />;
  }

  const normalized = normalizeMedia(item);
  const { canAnimatePage } = useAppLifecycle();
  const { isInWatchlist, toggleWatchlist, preferences } = useUser();
  const [isTrailerModalOpen, setIsTrailerModalOpen] = useState(false);
  const [isTonightPickerOpen, setIsTonightPickerOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [trailerError, setTrailerError] = useState(false);

  const { trailerKey } = useTrailer(normalized.id, normalized.media_type, item.videos?.results);
  const inWatchlist = isInWatchlist(normalized.id, normalized.media_type);
  const showVideoBackground = Boolean(trailerKey && !trailerError && preferences.autoplayTrailer);

  // Single-trailer API/state-based loop and autoplay watchdog
  React.useEffect(() => {
    if (!showVideoBackground) return;

    const handleMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data.event === 'onReady') {
          const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute' }), '*');
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }), '*');
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo' }), '*');
          }
        } else if (data.event === 'infoDelivery' && data.info) {
          // Loop when single trailer ends (playerState === 0)
          if (data.info.playerState === 0) {
            const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
            if (iframe && iframe.contentWindow) {
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }), '*');
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo' }), '*');
            }
          }
          if (typeof data.info.muted === 'boolean') {
            setIsMuted(data.info.muted);
          }
        }
      } catch {}
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [showVideoBackground]);

  const heroRef = React.useRef<HTMLElement>(null);

  // Pause offscreen hero trailer video to save WebView CPU/GPU rendering resources
  React.useEffect(() => {
    if (!showVideoBackground) return;
    const heroEl = heroRef.current;
    if (!heroEl || typeof window === 'undefined' || !window.IntersectionObserver) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
        if (!iframe || !iframe.contentWindow) return;
        if (entry.isIntersecting) {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo' }), '*');
        } else {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo' }), '*');
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(heroEl);
    return () => {
      observer.disconnect();
    };
  }, [showVideoBackground]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
    if (iframe && iframe.contentWindow) {
      if (nextMuted) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'mute' }), '*');
      } else {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute' }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }), '*');
      }
    }
  };

  const handleWatchlistToggle = () => {
    toggleWatchlist({
      id: normalized.id,
      mediaType: normalized.media_type,
      title: normalized.displayTitle,
      posterPath: normalized.poster_path,
      backdropPath: normalized.backdrop_path,
      rating: normalized.vote_average || 0,
      releaseYear: normalized.displayYear,
      genres: normalized.genres?.map(g => g.name) || [],
      addedAt: new Date().toISOString(),
    });
  };

  const handleWatchNow = () => {
    if (normalized.media_type === 'movie') {
      navigate(`/watch/movie/${normalized.id}`);
    } else {
      navigate(`/watch/tv/${normalized.id}/1/1`);
    }
  };

  const detailsUrl = normalized.media_type === 'movie' ? `/movie/${normalized.id}` : `/tv/${normalized.id}`;
  const runtime = (item as Movie).runtime;

  return (
    <>
      <section ref={heroRef} className="relative w-full min-h-[75vh] lg:min-h-[85vh] flex items-center justify-start overflow-hidden bg-background">
        {/* Background Visual: YouTube Iframe or TMDB Backdrop */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          {showVideoBackground ? (
            <div className="hero-video-wrapper">
              <iframe
                id="hero-youtube-iframe"
                src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&mute=${
                  isMuted ? 1 : 0
                }&controls=0&showinfo=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&disablekb=1&fs=0&iv_load_policy=3`}
                title={`${normalized.displayTitle} Trailer Background`}
                className="hero-video-frame pointer-events-none"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                onError={() => setTrailerError(true)}
              />
            </div>
          ) : (
            <img
              src={getBackdropUrl(normalized.backdrop_path, 'original')}
              alt={normalized.displayTitle}
              className="w-full h-full object-cover object-center transform scale-105 transition-transform duration-1000"
            />
          )}

          {/* Cinematic Overlay Scrims */}
          <div className="absolute inset-0 bg-hero-side-gradient z-10" />
          <div className="absolute inset-0 bg-hero-gradient z-10" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-black/40 z-10" />
        </div>

        {/* Content Container */}
        <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-8 md:px-12 py-20 lg:py-28">
          <div className="max-w-2xl space-y-4 sm:space-y-5">
            {/* Top recommendation / "Decide Tonight" launcher */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-brand-500/20 text-brand-300 border border-brand-500/40 backdrop-blur-md">
                <Sparkles className="w-3.5 h-3.5 text-brand-400" />
                <span>{recommendationReason}</span>
              </div>

              <button
                type="button"
                onClick={() => setIsTonightPickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 backdrop-blur-md transition-all group"
              >
                <Compass className="w-3.5 h-3.5 text-amber-400 group-hover:rotate-45 transition-transform" />
                <span>Decide Tonight</span>
              </button>
            </div>

            {/* Title */}
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white font-display tracking-tight leading-tight drop-shadow-2xl">
              <ScrambleText text={normalized.displayTitle} autoStart={canAnimatePage} />
            </h1>

            {/* Metadata Bar */}
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-medium text-slate-300">
              {normalized.adult && <AdultBadge size="md" />}
              <RatingBadge rating={normalized.vote_average} size="md" />
              <span>•</span>
              <span>{formatYear(normalized.displayDate)}</span>
              {runtime ? (
                <>
                  <span>•</span>
                  <span>{formatRuntime(runtime)}</span>
                </>
              ) : null}
              {normalized.genres && normalized.genres.length > 0 && (
                <>
                  <span>•</span>
                  <span className="text-slate-300">{normalized.genres.slice(0, 3).map(g => g.name).join(', ')}</span>
                </>
              )}
            </div>

            {/* Tagline / Overview */}
            {item.tagline && (
              <p className="text-sm sm:text-base font-semibold text-brand-200 italic">
                "{item.tagline}"
              </p>
            )}
            <p className="text-sm sm:text-base text-slate-300 line-clamp-3 leading-relaxed drop-shadow">
              {normalized.overview}
            </p>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {/* Primary Watch Now Button */}
              <button
                type="button"
                onClick={handleWatchNow}
                className="px-7 py-3 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white font-black text-sm shadow-xl shadow-brand-600/30 transition-all flex items-center gap-2 transform hover:scale-[1.03] active:scale-[0.98] focus-ring"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>WATCH NOW</span>
              </button>

              {/* Watch Trailer Button */}
              <button
                type="button"
                onClick={() => setIsTrailerModalOpen(true)}
                className="px-5 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold text-sm backdrop-blur-md border border-white/10 hover:border-white/20 transition-all flex items-center gap-2 active:scale-95 focus-ring"
              >
                <PlayCircle className="w-4 h-4 text-brand-400" />
                <span>WATCH TRAILER</span>
              </button>

              <Link
                to={detailsUrl}
                className="p-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold text-sm backdrop-blur-md border border-white/10 hover:border-white/20 transition-all flex items-center justify-center active:scale-95 focus-ring"
                title="More Information"
              >
                <Info className="w-5 h-5 text-slate-200" />
              </Link>

              {/* Add to My List */}
              <button
                type="button"
                onClick={handleWatchlistToggle}
                className={`p-3 rounded-xl backdrop-blur-md border transition-all active:scale-95 focus-ring ${
                  inWatchlist
                    ? 'bg-brand-500/20 text-brand-300 border-brand-500/50 hover:bg-brand-500/30'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border-white/10 hover:border-white/20'
                }`}
                title={inWatchlist ? 'Remove from My List' : 'Add to My List'}
                aria-label={inWatchlist ? 'Remove from My List' : 'Add to My List'}
              >
                {inWatchlist ? (
                  <BookmarkCheck className="w-5 h-5 text-brand-400 fill-current" />
                ) : (
                  <Bookmark className="w-5 h-5 text-slate-200" />
                )}
              </button>

              {/* Mute / Unmute Button if video is playing in background */}
              {showVideoBackground && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="p-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white backdrop-blur-md border border-white/10 hover:border-white/20 transition-colors ml-auto sm:ml-0 active:scale-95 focus-ring"
                  title={isMuted ? 'Unmute Trailer' : 'Mute Trailer'}
                  aria-label={isMuted ? 'Unmute Trailer' : 'Mute Trailer'}
                >
                  {isMuted ? <VolumeX className="w-5 h-5 text-slate-300" /> : <Volume2 className="w-5 h-5 text-brand-400" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Trailer Modal */}
      <TrailerModal
        isOpen={isTrailerModalOpen}
        onClose={() => setIsTrailerModalOpen(false)}
        trailerKey={trailerKey}
        title={normalized.displayTitle}
      />

      {/* Tonight's Decision Picker Modal */}
      <TonightPicker
        isOpen={isTonightPickerOpen}
        onClose={() => setIsTonightPickerOpen(false)}
        poolItems={poolItems.length > 0 ? poolItems : [item]}
      />
    </>
  );
};
