import { useAppReadyWhen } from '../hooks/useAppReadyWhen';
import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useGoBack } from '../hooks/useGoBack';
import { Play, Bookmark, BookmarkCheck, Check, ThumbsUp, ThumbsDown, Tv, Calendar, Layers, ChevronLeft, PlayCircle, MonitorPlay, Download, ExternalLink, RotateCcw } from 'lucide-react';
import { tmdb, WatchProvidersData } from '../services/tmdb';
import { TVShow, Season } from '../types/tmdb';
import { RatingBadge } from '../components/common/RatingBadge';
import { TrailerModal } from '../components/common/TrailerModal';
import { MediaRow } from '../components/common/MediaRow';
import { AmbientTrailerHero } from '../components/common/AmbientTrailerHero';
import { getBackdropUrl, getPosterUrl, getProfileUrl, getStillUrl, extractBestTrailerKey } from '../utils/helpers';
import { formatDate, formatYear, formatRuntime } from '../utils/formatting';
import { useUser } from '../context/UserContext';
import { useRefresh } from '../context/RefreshContext';
import { storage } from '../services/storage';
import { streamingManager } from '../services/streaming/StreamingManager';
import { ScrambleText } from '../animation/components/ScrambleText';
import { DownloadResolver } from '../services/download/DownloadResolver';
import { downloadService } from '../services/download/downloadService';
import { DownloadCenterModal } from '../components/downloads/DownloadCenterModal';
import { invoke } from '@tauri-apps/api/core';
import { resolveContinuity, getEpisodeProgress } from '../utils/continuity';

export const TvDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const tvId = id ? parseInt(id, 10) : null;

  const [tvShow, setTvShow] = useState<TVShow | null>(null);
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number>(1);
  const [seasonData, setSeasonData] = useState<Season | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingSeason, setIsLoadingSeason] = useState<boolean>(false);
  const [isTrailerModalOpen, setIsTrailerModalOpen] = useState<boolean>(false);
  const [isStreamAvailable, setIsStreamAvailable] = useState<boolean>(false);
  const [isDownloadCenterOpen, setIsDownloadCenterOpen] = useState<boolean>(false);
  const [resolvingEpisodeId, setResolvingEpisodeId] = useState<number | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<{ message: string; browserUrl?: string } | null>(null);
  const [watchProviders, setWatchProviders] = useState<WatchProvidersData | null>(null);

  const openSafeUrl = async (url?: string) => {
    if (!url) return;
    try {
      await invoke('open_in_browser', { url });
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const { isInWatchlist, toggleWatchlist, isWatched, toggleWatched, toggleLike, toggleDislike, watched, continueWatching } = useUser();
  const { refreshKey } = useRefresh();
  useAppReadyWhen(!isLoading);


  useEffect(() => {
    if (!tvId) return;

    let isMounted = true;
    setIsLoading(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    Promise.all([
      tmdb.getTVDetails(tvId),
      streamingManager.checkAvailability(tvId, 'tv'),
      tmdb.getWatchProviders('tv', tvId),
    ]).then(([data, avail, wp]) => {
      if (isMounted) {
        setTvShow(data);
        setIsStreamAvailable(avail);
        setWatchProviders(wp);
        setIsLoading(false);
        if (data?.seasons && data.seasons.length > 0) {
          const currentProgress = continueWatching.find(i => i.id === data.id && i.mediaType === 'tv');
          const savedSeason = currentProgress && currentProgress.seasonNumber ? currentProgress.seasonNumber : null;
          const matchingSeason = savedSeason ? data.seasons.find(s => s.season_number === savedSeason) : null;
          if (matchingSeason) {
            setSelectedSeasonNumber(matchingSeason.season_number);
          } else {
            const firstValidSeason = data.seasons.find(s => s.season_number > 0) || data.seasons[0];
            setSelectedSeasonNumber(firstValidSeason.season_number);
          }
        }
      }
    });

    return () => {
      isMounted = false;
    };
  }, [tvId, refreshKey]);

  useEffect(() => {
    if (!tvId || selectedSeasonNumber === undefined) return;

    let isMounted = true;
    setIsLoadingSeason(true);

    tmdb.getTVSeason(tvId, selectedSeasonNumber).then(season => {
      if (isMounted) {
        setSeasonData(season);
        setIsLoadingSeason(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [tvId, selectedSeasonNumber, refreshKey]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center pt-20">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-brand-500/30 border-t-brand-500 rounded-full animate-spin" />
          <p className="text-xs text-slate-400">Loading series details...</p>
        </div>
      </div>
    );
  }

  if (!tvShow) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center pt-20 px-4">
        <div className="text-center space-y-4 max-w-md">
          <Tv className="w-12 h-12 text-slate-500 mx-auto" />
          <h2 className="text-xl font-bold text-white">Show Not Found</h2>
          <p className="text-xs text-slate-400">
            We couldn't retrieve the details for this series. It may have been removed or TMDB is temporarily unavailable.
          </p>
          <button
            onClick={goBack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Return to Home</span>
          </button>
        </div>
      </div>
    );
  }

  const trailerKey = extractBestTrailerKey(tvShow.videos?.results);
  const inWatchlist = isInWatchlist(tvShow.id, 'tv');
  const isWatchedItem = isWatched(tvShow.id, 'tv');
  const watchedRecord = watched.find(w => w.id === tvShow.id && w.mediaType === 'tv');
  const isLiked = watchedRecord?.userLiked ?? false;
  const isDisliked = watchedRecord?.userDisliked ?? false;

  const creators = tvShow.credits?.crew.filter(c => c.job === 'Creator' || c.job === 'Executive Producer').slice(0, 2) || [];
  const cast = tvShow.credits?.cast.slice(0, 10) || [];
  const similarShows = tvShow.similar?.results || [];

  const handleWatchlistClick = () => {
    toggleWatchlist({
      id: tvShow.id,
      mediaType: 'tv',
      title: tvShow.name,
      posterPath: tvShow.poster_path,
      backdropPath: tvShow.backdrop_path,
      rating: tvShow.vote_average,
      releaseYear: formatYear(tvShow.first_air_date),
      genres: tvShow.genres?.map(g => g.name) || [],
      addedAt: new Date().toISOString(),
    });
  };

  const handleWatchedClick = () => {
    toggleWatched({
      id: tvShow.id,
      mediaType: 'tv',
      title: tvShow.name,
      posterPath: tvShow.poster_path,
      backdropPath: tvShow.backdrop_path,
      rating: tvShow.vote_average,
      releaseYear: formatYear(tvShow.first_air_date),
      genres: tvShow.genres?.map(g => g.name) || [],
      watchedAt: new Date().toISOString(),
    });
  };

  const handleDownloadEpisode = async (episodeNumber: number, episodeTitle: string, episodeId: number) => {
    if (!tvShow) return;
    setResolvingEpisodeId(episodeId);
    setDownloadNotice(null);
    try {
      const fullTitle = `${tvShow.name} - S${String(selectedSeasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')} - ${episodeTitle}`;
      const targetUrl = DownloadResolver.getRiveDownloadUrl('tv', tvShow.id, selectedSeasonNumber, episodeNumber);
      const res = await DownloadResolver.resolveDownload(targetUrl, fullTitle, 'tv');
      if (res.status === 'direct_media' && res.directUrl && res.fileName) {
        await downloadService.startDownload({
          title: fullTitle,
          media_type: 'tv',
          direct_url: res.directUrl,
          file_name: res.fileName,
          safe_extension: res.extension,
        });
        setIsDownloadCenterOpen(true);
      } else if (res.status === 'requires_browser') {
        setDownloadNotice({
          message: res.message || 'Interactive browser resolution required.',
          browserUrl: res.redirectUrl || targetUrl,
        });
      } else {
        setDownloadNotice({
          message: res.message || 'Download resolution failed.',
        });
      }
    } catch (err: any) {
      setDownloadNotice({
        message: err?.message || 'Download resolution failed.',
      });
    } finally {
      setResolvingEpisodeId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-slate-100 pb-20">
      <AmbientTrailerHero
        backdropPath={tvShow.backdrop_path}
        trailerKey={trailerKey}
        title={tvShow.name}
      >
        <div className="absolute top-24 left-4 sm:left-8 md:left-12 z-20">
          <button
            onClick={goBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white text-xs font-semibold backdrop-blur-md border border-white/10 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>
      </AmbientTrailerHero>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 md:px-12 -mt-36 sm:-mt-48 relative z-30 space-y-10">
        <div className="flex flex-col md:flex-row gap-6 sm:gap-8 items-start">
          <div className="w-44 sm:w-60 md:w-72 flex-shrink-0 rounded-2xl overflow-hidden glass-standard aspect-[2/3] mx-auto md:mx-0">
            <img
              src={getPosterUrl(tvShow.poster_path, 'large')}
              alt={tvShow.name}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 space-y-4 text-left">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider bg-cyan-950 text-cyan-300 border border-cyan-500/40">
                TV Series
              </span>
              <RatingBadge rating={tvShow.vote_average} size="lg" />
              {tvShow.number_of_seasons && (
                <span className="text-xs text-slate-300 font-semibold px-2.5 py-1 rounded-md glass-subtle flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-slate-400" />
                  {tvShow.number_of_seasons} {tvShow.number_of_seasons === 1 ? 'Season' : 'Seasons'}
                </span>
              )}
              {tvShow.first_air_date && (
                <span className="text-xs text-slate-300 font-semibold px-2.5 py-1 rounded-md glass-subtle flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  {formatDate(tvShow.first_air_date)}
                </span>
              )}
              {isStreamAvailable && (
                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-md flex items-center gap-1">
                  <MonitorPlay className="w-3.5 h-3.5" />
                  <span>Series Stream Available</span>
                </span>
              )}
            </div>

            <div>
              <h1 className="text-2xl sm:text-4xl md:text-5xl font-black text-white font-display tracking-tight leading-tight">
                <ScrambleText text={tvShow.name} />
              </h1>
              {tvShow.tagline && (
                <p className="text-sm sm:text-base font-semibold text-brand-300 italic mt-1">
                  "{tvShow.tagline}"
                </p>
              )}
            </div>

            {tvShow.genres && tvShow.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tvShow.genres.map(g => (
                  <Link
                    key={g.id}
                    to={`/discover?genre=${g.id}&type=tv`}
                    className="px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 hover:bg-cyan-500/20 transition-colors"
                  >
                    {g.name}
                  </Link>
                ))}
              </div>
            )}

            <div className="space-y-1.5 pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Overview</h3>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-3xl">
                {tvShow.overview || 'No synopsis provided.'}
              </p>
            </div>

            {creators.length > 0 && (
              <div className="pt-2 text-xs">
                <span className="text-slate-400 font-medium">Created by: </span>
                <span className="text-white font-semibold">{creators.map(c => c.name).join(', ')}</span>
              </div>
            )}

            {/* Active Playback Progress Bar */}
            {(() => {
              const continuity = resolveContinuity(tvShow?.id || 0, 'tv', continueWatching);
              if (!continuity.hasResumeState) return null;
              return (
                <div className="w-full max-w-md pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
                    <span>Progress ({continuity.progressPercent}%)</span>
                    {continuity.formattedRemaining && <span>{continuity.formattedRemaining}</span>}
                  </div>
                  <div className="h-1.5 w-full bg-surface-200/80 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-500 rounded-full transition-all duration-300"
                      style={{ width: `${continuity.progressPercent}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-3 pt-4">
              {/* PRIMARY CTA: RESUME or WATCH EPISODE 1 */}
              {(() => {
                const continuity = resolveContinuity(tvShow?.id || 0, 'tv', continueWatching);
                return (
                  <button
                    type="button"
                    onClick={() => navigate(continuity.resumeRoute)}
                    className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white font-black text-sm shadow-xl shadow-brand-600/30 transition-all flex items-center gap-2 transform hover:scale-[1.02] active:scale-[0.98] focus-ring"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {continuity.hasResumeState
                        ? `${continuity.resumeLabel}${continuity.episodeTitle ? ` — ${continuity.episodeTitle}` : ''}`
                        : `WATCH EPISODE 1`}
                    </span>
                  </button>
                );
              })()}

              {/* SECONDARY CTA: START FROM EPISODE 1 (Only if resuming and not already on S1E1) */}
              {(() => {
                const continuity = resolveContinuity(tvShow?.id || 0, 'tv', continueWatching);
                if (!continuity.hasResumeState || (continuity.seasonNumber === 1 && continuity.episodeNumber === 1)) {
                  return null;
                }
                return (
                  <button
                    type="button"
                    onClick={() => navigate(`/watch/tv/${tvShow.id}/1/1`)}
                    className="px-4 py-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-slate-300 hover:text-white font-semibold text-xs border border-white/10 hover:border-white/20 transition-all flex items-center gap-2 active:scale-95 focus-ring"
                    title="Watch from Season 1 Episode 1 without losing saved progress"
                  >
                    <RotateCcw className="w-4 h-4 text-slate-400" />
                    <span>Episode 1</span>
                  </button>
                );
              })()}

              {trailerKey && (
                <button
                  type="button"
                  onClick={() => setIsTrailerModalOpen(true)}
                  className="px-5 py-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold text-xs border border-white/10 hover:border-white/20 transition-all flex items-center gap-2 active:scale-95 focus-ring"
                >
                  <PlayCircle className="w-4 h-4 text-brand-400" />
                  <span>Watch Trailer</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleWatchlistClick}
                className={`px-4 py-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-all border flex items-center gap-2 active:scale-95 focus-ring ${
                  inWatchlist
                    ? 'bg-brand-500/20 text-brand-300 border-brand-500/50 hover:bg-brand-500/30'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border-white/10 hover:border-white/20'
                }`}
              >
                {inWatchlist ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 text-brand-400 fill-current" />
                    <span>In Watchlist</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4 text-slate-300" />
                    <span>Add to Watchlist</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleWatchedClick}
                className={`px-4 py-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-all border flex items-center gap-2 active:scale-95 focus-ring ${
                  isWatchedItem
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 hover:bg-emerald-500/30'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border-white/10 hover:border-white/20'
                }`}
              >
                <Check className={`w-4 h-4 ${isWatchedItem ? 'text-emerald-400 font-bold' : 'text-slate-300'}`} />
                <span>{isWatchedItem ? 'Watched' : 'Mark Watched'}</span>
              </button>

              <div className="flex items-center gap-1 bg-surface-100/60 p-1.5 rounded-xl border border-white/10 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => toggleLike(tvShow.id, 'tv', {
                    title: tvShow.name,
                    posterPath: tvShow.poster_path,
                    backdropPath: tvShow.backdrop_path,
                    rating: tvShow.vote_average,
                    releaseYear: formatYear(tvShow.first_air_date),
                  })}
                  className={`p-2 rounded-lg transition-all active:scale-95 focus-ring ${
                    isLiked
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                  title="Thumbs Up"
                >
                  <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-current text-rose-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => toggleDislike(tvShow.id, 'tv', {
                    title: tvShow.name,
                    posterPath: tvShow.poster_path,
                    backdropPath: tvShow.backdrop_path,
                    rating: tvShow.vote_average,
                    releaseYear: formatYear(tvShow.first_air_date),
                  })}
                  className={`p-2 rounded-lg transition-all active:scale-95 focus-ring ${
                    isDisliked
                      ? 'bg-slate-700 text-slate-300'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                  title="Thumbs Down"
                >
                  <ThumbsDown className={`w-4 h-4 ${isDisliked ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Where to Watch / Legal Streaming Options */}
        {watchProviders && (watchProviders.flatrate?.length || watchProviders.rent?.length || watchProviders.buy?.length) && (
          <div className="p-4 sm:p-5 rounded-2xl glass-subtle border border-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ExternalLink className="w-4 h-4 text-brand-400" />
                <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
                  Where to Watch • Legal Streaming & Purchase
                </h3>
              </div>
              {watchProviders.link && (
                <button
                  type="button"
                  onClick={() => openSafeUrl(watchProviders.link)}
                  className="text-[11px] text-brand-400 hover:text-brand-300 flex items-center gap-1 transition-colors"
                >
                  <span>Provided by JustWatch / TMDB</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs">
              {watchProviders.flatrate && watchProviders.flatrate.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Stream</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {watchProviders.flatrate.map((provider) => (
                      <div
                        key={provider.provider_id}
                        onClick={() => openSafeUrl(watchProviders.link)}
                        className="group relative cursor-pointer"
                        title={provider.provider_name}
                      >
                        <img
                          src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                          alt={provider.provider_name}
                          className="w-8 h-8 rounded-lg shadow-md border border-white/10 group-hover:scale-110 transition-transform"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {watchProviders.rent && watchProviders.rent.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Rent</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {watchProviders.rent.slice(0, 6).map((provider) => (
                      <div
                        key={provider.provider_id}
                        onClick={() => openSafeUrl(watchProviders.link)}
                        className="group relative cursor-pointer"
                        title={provider.provider_name}
                      >
                        <img
                          src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                          alt={provider.provider_name}
                          className="w-8 h-8 rounded-lg shadow-md border border-white/10 group-hover:scale-110 transition-transform"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {watchProviders.buy && watchProviders.buy.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Buy</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {watchProviders.buy.slice(0, 6).map((provider) => (
                      <div
                        key={provider.provider_id}
                        onClick={() => openSafeUrl(watchProviders.link)}
                        className="group relative cursor-pointer"
                        title={provider.provider_name}
                      >
                        <img
                          src={`https://image.tmdb.org/t/p/w92${provider.logo_path}`}
                          alt={provider.provider_name}
                          className="w-8 h-8 rounded-lg shadow-md border border-white/10 group-hover:scale-110 transition-transform"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tvShow.seasons && tvShow.seasons.length > 0 && (
          <div className="space-y-6 pt-6 border-t border-white/5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold font-display text-white">
                  Seasons & Episodes
                </h2>
                <p className="text-xs text-slate-400">Click any episode to stream immediately</p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Season:</span>
                <select
                  value={selectedSeasonNumber}
                  onChange={(e) => setSelectedSeasonNumber(parseInt(e.target.value, 10))}
                  className="px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold text-white focus:outline-none focus:border-brand-500"
                >
                  {tvShow.seasons.map(s => (
                    <option key={s.id} value={s.season_number}>
                      {s.name || `Season ${s.season_number}`} ({s.episode_count} eps)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {isLoadingSeason ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading episodes...</div>
            ) : seasonData?.episodes && seasonData.episodes.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(() => {
                  const allProgress = storage.getAllPlaybackProgress();
                  return seasonData.episodes.map(ep => {
                    const epProgress = getEpisodeProgress(tvShow.id, 'tv', selectedSeasonNumber, ep.episode_number, allProgress);
                    return (
                      <div
                        key={ep.id}
                        className="flex flex-col sm:flex-row gap-3.5 p-3.5 rounded-xl glass-subtle hover:border-brand-500/40 transition-all group"
                      >
                        <div
                          onClick={() => navigate(`/watch/tv/${tvShow.id}/${selectedSeasonNumber}/${ep.episode_number}`)}
                          className="w-full sm:w-40 aspect-video rounded-lg overflow-hidden bg-surface-300 flex-shrink-0 relative cursor-pointer"
                        >
                          <img
                            src={getStillUrl(ep.still_path, 'medium')}
                            alt={ep.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/40 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <div className="w-10 h-10 rounded-full bg-brand-600/90 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </div>
                          </div>
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-black/70 text-white">
                            Ep {ep.episode_number}
                          </span>
                          {epProgress.isInProgress && (
                            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                              <div
                                className="h-full bg-brand-500"
                                style={{ width: `${epProgress.progressPercent}%` }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4
                              onClick={() => navigate(`/watch/tv/${tvShow.id}/${selectedSeasonNumber}/${ep.episode_number}`)}
                              className="text-sm font-semibold text-white truncate cursor-pointer hover:text-brand-300 transition-colors"
                            >
                              {ep.name}
                            </h4>
                            {ep.vote_average > 0 && (
                              <span className="text-[11px] font-bold text-amber-400 flex-shrink-0">
                                ★ {ep.vote_average.toFixed(1)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <span>{formatDate(ep.air_date)}</span>
                            {ep.runtime && <span>• {formatRuntime(ep.runtime)}</span>}
                            {epProgress.isInProgress && (
                              <span className="text-brand-400 font-semibold">• {epProgress.progressPercent}% watched</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                            {ep.overview || 'No episode description available.'}
                          </p>

                          <div className="pt-1 flex items-center gap-3">
                            <button
                              onClick={() => navigate(`/watch/tv/${tvShow.id}/${selectedSeasonNumber}/${ep.episode_number}`)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-brand-400 hover:text-brand-300"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Watch Episode</span>
                            </button>
                            <button
                              onClick={() => handleDownloadEpisode(ep.episode_number, ep.name, ep.id)}
                              disabled={resolvingEpisodeId === ep.id}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
                              title="Download Episode"
                            >
                              <Download className={`w-3 h-3 text-brand-400 ${resolvingEpisodeId === ep.id ? 'animate-bounce' : ''}`} />
                              <span>{resolvingEpisodeId === ep.id ? 'Resolving...' : 'Download'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                Detailed episode guides for this season are coming soon.
              </div>
            )}
          </div>
        )}

        {cast.length > 0 && (
          <div className="space-y-4 pt-6 border-t border-white/5">
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white">Key Cast</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
              {cast.map(person => (
                <div
                  key={person.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl glass-subtle"
                >
                  <img
                    src={getProfileUrl(person.profile_path, 'medium')}
                    alt={person.name}
                    className="w-12 h-12 rounded-full object-cover bg-surface-300 flex-shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-white truncate">{person.name}</h4>
                    <p className="text-[11px] text-slate-400 truncate">{person.character}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {similarShows.length > 0 && (
          <MediaRow
            title="Similar TV Shows"
            subtitle="Series with similar themes and audiences"
            items={similarShows}
            mediaType="tv"
          />
        )}
      </div>

      <TrailerModal
        isOpen={isTrailerModalOpen}
        onClose={() => setIsTrailerModalOpen(false)}
        trailerKey={trailerKey}
        title={tvShow.name}
      />

      {/* Download Resolution Notice Modal */}
      {downloadNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-surface-200 border border-brand-500/30 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-brand-400" />
              <span>Download Resolution Notice</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">{downloadNotice.message}</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              {downloadNotice.browserUrl && (
                <button
                  onClick={async () => {
                    try {
                      await invoke('open_in_browser', { url: downloadNotice.browserUrl });
                    } catch {}
                    setDownloadNotice(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <span>Open in Browser</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={() => setDownloadNotice(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 text-xs font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Download Center Modal */}
      <DownloadCenterModal
        isOpen={isDownloadCenterOpen}
        onClose={() => setIsDownloadCenterOpen(false)}
      />
    </div>
  );
};
