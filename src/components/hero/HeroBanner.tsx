import { ScrambleText } from '../../animation/components/ScrambleText';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Play,
  Info,
  Bookmark,
  BookmarkCheck,
  Volume2,
  VolumeX,
  Sparkles,
  Compass,
  PlayCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Movie, TVShow } from '../../types/tmdb';
import { RatingBadge } from '../common/RatingBadge';
import { AdultBadge } from '../common/AdultBadge';
import { TrailerModal } from '../common/TrailerModal';
import { TonightPicker } from '../decision/TonightPicker';
import { getBackdropUrl, normalizeMedia } from '../../utils/helpers';
import { formatRuntime, formatYear } from '../../utils/formatting';
import { useUser } from '../../context/UserContext';
import { useAppLifecycle } from '../../context/AppLifecycleContext';
import { resolveAnimeTrailerKey, useTrailer } from '../../hooks/useTrailer';
import { SkeletonHero } from '../common/skeleton/SkeletonHero';

const HERO_TRAILER_VOLUME = 20;
const HERO_AUTO_SLIDE_MS = 9000;

interface HeroBannerProps {
  item?: Movie | TVShow | null;
  items?: (Movie | TVShow)[];
  recommendationReason?: string;
  poolItems?: (Movie | TVShow)[];
  isIntroComplete?: boolean;
  isLoading?: boolean;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  item,
  items,
  recommendationReason = 'Trending #1 Today',
  poolItems = [],
  isLoading,
}) => {
  const navigate = useNavigate();
  const { canAnimatePage } = useAppLifecycle();
  const { isInWatchlist, toggleWatchlist, preferences } = useUser();
  const [isTrailerModalOpen, setIsTrailerModalOpen] = useState(false);
  const [isTonightPickerOpen, setIsTonightPickerOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [trailerError, setTrailerError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const heroRef = useRef<HTMLElement>(null);

  const slides = useMemo(() => {
    if (items && items.length > 0) return items.slice(0, 5);
    return item ? [item] : [];
  }, [items, item]);

  const slidesKey = useMemo(
    () =>
      slides
        .map((s) => `${(s as any).media_type || ('title' in s ? 'movie' : 'tv')}-${s.id}`)
        .join(','),
    [slides]
  );

  // Reset slide position when trending list changes
  useEffect(() => {
    setActiveIndex(0);
  }, [slidesKey]);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeItem = slides[safeIndex] || null;
  const normalized = useMemo(() => (activeItem ? normalizeMedia(activeItem) : null), [activeItem]);
  const mediaType = normalized?.media_type as 'movie' | 'tv' | 'anime' | undefined;
  const isAnime = mediaType === 'anime';

  const { trailerKey: tmdbTrailerKey } = useTrailer(
    !isAnime && normalized ? Number(normalized.id) : null,
    isAnime ? 'anime' : mediaType || 'movie',
    activeItem?.videos?.results,
    Boolean(activeItem && !isAnime)
  );

  const trailerKey = isAnime
    ? resolveAnimeTrailerKey((activeItem as any)?.trailer)
    : tmdbTrailerKey;

  // Reset trailer error when changing slides
  useEffect(() => {
    setTrailerError(false);
  }, [safeIndex, slidesKey]);

  const showVideoBackground = Boolean(trailerKey && !trailerError && preferences.autoplayTrailer && activeItem);

  // Auto-slide between top 5 trending items (pauses on hover or open modals)
  useEffect(() => {
    if (slides.length <= 1 || isLoading || isHovered || isTrailerModalOpen || isTonightPickerOpen) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, HERO_AUTO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, isLoading, isHovered, isTrailerModalOpen, isTonightPickerOpen]);

  // Single-trailer API/state-based loop, 20% volume enforcement, and autoplay watchdog
  useEffect(() => {
    if (!showVideoBackground) return;

    const handleMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data.event === 'onReady') {
          const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute' }), '*');
            iframe.contentWindow.postMessage(
              JSON.stringify({ event: 'command', func: 'setVolume', args: [HERO_TRAILER_VOLUME] }),
              '*'
            );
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
  }, [showVideoBackground, trailerKey]);

  // Pause offscreen hero trailer video to save WebView CPU/GPU rendering resources
  useEffect(() => {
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
  }, [showVideoBackground, trailerKey]);

  if (isLoading || !activeItem || !normalized) {
    return <SkeletonHero />;
  }

  const genreNames = (normalized.genres || [])
    .map((g: any) => (typeof g === 'string' ? g : g?.name))
    .filter((name): name is string => Boolean(name));

  const inWatchlist = isInWatchlist(normalized.id, normalized.media_type);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const iframe = document.getElementById('hero-youtube-iframe') as HTMLIFrameElement;
    if (iframe && iframe.contentWindow) {
      if (nextMuted) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'mute' }), '*');
      } else {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute' }), '*');
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setVolume', args: [HERO_TRAILER_VOLUME] }),
          '*'
        );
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
      genres: genreNames,
      addedAt: new Date().toISOString(),
    });
  };

  const handleWatchNow = () => {
    if (mediaType === 'movie') {
      navigate(`/watch/movie/${normalized.id}`);
    } else if (mediaType === 'anime') {
      navigate(`/watch/anime/${normalized.id}/1`);
    } else {
      navigate(`/watch/tv/${normalized.id}/1/1`);
    }
  };

  const handlePrevSlide = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNextSlide = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const detailsUrl =
    mediaType === 'movie'
      ? `/movie/${normalized.id}`
      : mediaType === 'anime'
        ? `/anime/${normalized.id}`
        : `/tv/${normalized.id}`;
  const runtime = (activeItem as Movie).runtime;
  const mediaTypeLabel =
    mediaType === 'movie'
      ? 'Movie'
      : mediaType === 'anime'
        ? 'Anime'
        : 'TV Series';
  const badgeText =
    slides.length > 1
      ? `Trending #${safeIndex + 1} Today • ${mediaTypeLabel}`
      : recommendationReason;

  return (
    <>
      <section
        ref={heroRef}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="relative w-full min-h-[75vh] lg:min-h-[85vh] flex items-center justify-start overflow-hidden bg-background"
      >
        {/* Background Visual: YouTube Iframe or Backdrop */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          {showVideoBackground ? (
            <div className="hero-video-wrapper">
              <iframe
                key={trailerKey}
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
              key={`${normalized.media_type}-${normalized.id}`}
              src={getBackdropUrl(normalized.backdrop_path, 'original')}
              alt={normalized.displayTitle}
              className="w-full h-full object-cover object-center transform scale-105 transition-all duration-700"
            />
          )}

          {/* Cinematic Overlay Scrims */}
          <div className="absolute inset-0 bg-hero-side-gradient z-10" />
          <div className="absolute inset-0 bg-hero-gradient z-10" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-black/40 z-10" />
        </div>

        {/* Carousel Prev / Next Arrows */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrevSlide}
              aria-label="Previous trending title"
              className="hidden sm:flex absolute left-3 lg:left-5 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-black/40 hover:bg-black/70 text-white/80 hover:text-white border border-white/10 backdrop-blur-md transition-all focus-ring"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleNextSlide}
              aria-label="Next trending title"
              className="hidden sm:flex absolute right-3 lg:right-5 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-black/40 hover:bg-black/70 text-white/80 hover:text-white border border-white/10 backdrop-blur-md transition-all focus-ring"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Content Container */}
        <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-8 md:px-12 py-20 lg:py-28">
          <div className="max-w-2xl space-y-4 sm:space-y-5">
            {/* Trending badge / "Decide Tonight" launcher */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-brand-500/20 text-brand-300 border border-brand-500/40 backdrop-blur-md">
                <Sparkles className="w-3.5 h-3.5 text-brand-400" />
                <span>{badgeText}</span>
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
              <ScrambleText
                key={`${normalized.media_type}-${normalized.id}`}
                text={normalized.displayTitle}
                autoStart={canAnimatePage}
              />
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
              {genreNames.length > 0 && (
                <>
                  <span>•</span>
                  <span className="text-slate-300">{genreNames.slice(0, 3).join(', ')}</span>
                </>
              )}
            </div>

            {/* Tagline / Overview */}
            {activeItem.tagline && (
              <p className="text-sm sm:text-base font-semibold text-brand-200 italic">
                "{activeItem.tagline}"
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
                  title={isMuted ? 'Unmute Trailer (20%)' : 'Mute Trailer'}
                  aria-label={isMuted ? 'Unmute Trailer' : 'Mute Trailer'}
                >
                  {isMuted ? <VolumeX className="w-5 h-5 text-slate-300" /> : <Volume2 className="w-5 h-5 text-brand-400" />}
                </button>
              )}
            </div>

            {/* Carousel Dots */}
            {slides.length > 1 && (
              <div className="flex items-center gap-2 pt-3" role="tablist" aria-label="Trending hero slides">
                {slides.map((slide, idx) => {
                  const slideNorm = normalizeMedia(slide);
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={`${slideNorm.media_type}-${slideNorm.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show trending item ${idx + 1}: ${slideNorm.displayTitle}`}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-1.5 rounded-full transition-all focus-ring ${
                        isActive
                          ? 'w-8 bg-brand-400 shadow-sm shadow-brand-400/50'
                          : 'w-2 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>
            )}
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
        poolItems={poolItems.length > 0 ? poolItems : slides}
      />
    </>
  );
};
