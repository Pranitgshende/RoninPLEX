import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Film, Search, Sliders, Menu, X, Settings as SettingsIcon, Bookmark, Download, RefreshCw } from 'lucide-react';
import { useUser } from '../../context/UserContext';
import { useRefresh } from '../../context/RefreshContext';
import { useDebounce } from '../../hooks/useDebounce';
import { roninSearch } from '../../services/ronin';
import { Sparkles } from 'lucide-react';
import { Movie, TVShow } from '../../types/tmdb';
import { normalizeMedia, getPosterUrl } from '../../utils/helpers';
import { RatingBadge } from './RatingBadge';
import { RoninLogo } from './RoninLogo';
import { DownloadCenterModal } from '../downloads/DownloadCenterModal';
import { downloadService } from '../../services/download/downloadService';
import { useRoninUI } from '../../context/RoninUIContext';

export const Navbar: React.FC = () => {
  const { watchlist, openPreferences } = useUser();
  const { isRefreshing, triggerRefresh } = useRefresh();
  const { toggleRonin } = useRoninUI();
  const navigate = useNavigate();
  const location = useLocation();

  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<(Movie | TVShow)[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isDownloadCenterOpen, setIsDownloadCenterOpen] = useState(false);
  const [activeDownloadCount, setActiveDownloadCount] = useState(0);

  // Monitor active downloads
  useEffect(() => {
    const updateActiveCount = async () => {
      const list = await downloadService.getDownloads();
      const count = list.filter(d => d.status === 'downloading' || d.status === 'queued').length;
      setActiveDownloadCount(count);
    };
    updateActiveCount();

    const unsubProg = downloadService.onProgress(() => updateActiveCount());
    const unsubStat = downloadService.onStatusChanged(() => updateActiveCount());
    return () => {
      unsubProg();
      unsubStat();
    };
  }, []);

  const debouncedQuery = useDebounce(searchQuery, 300);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    setMobileMenuOpen(false);
    setIsSearchFocused(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const currentRequestId = ++requestIdRef.current;

    if (!debouncedQuery.trim()) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    let isMounted = true;
    setIsSearching(true);

    roninSearch
      .search({
        query: debouncedQuery.trim(),
        limit: 7,
      })
      .then((searchRes) => {
        if (!isMounted || currentRequestId !== requestIdRef.current) return;
        const items = searchRes.results.map((r) => ({
          ...(r.rawItem || {}),
          id: r.rawId,
          media_type: r.mediaType,
        }));
        setSuggestions(items as any);
        setIsSearching(false);
      })
      .catch((err) => {
        if (!isMounted || currentRequestId !== requestIdRef.current) return;
        setSuggestions([]);
        setIsSearching(false);
      });

    return () => {
      isMounted = false;
      requestIdRef.current++;
    };
  }, [debouncedQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setIsSearchFocused(false);
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const navLinks: { label: string; path?: string; onClick?: () => void }[] = [
    { label: 'Home', path: '/' },
    { label: 'Movies', path: '/movies' },
    { label: 'TV Shows', path: '/tv' },
    { label: 'Anime', path: '/anime' },
    { label: 'Discover', path: '/discover' },
    { label: 'Ronin AI', onClick: toggleRonin },
  ];

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
        isScrolled
          ? 'glass-subtle !border-x-0 !border-t-0 py-3 shadow-xl shadow-black/50'
          : 'bg-gradient-to-b from-black/90 via-black/40 to-transparent py-4 sm:py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 md:px-12 flex items-center justify-between gap-4">
        {/* Brand Logo & Navigation */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5 flex-shrink-0">
            {/* Logo Icon -> Home */}
            <Link to="/" className="group" title="Home">
              <RoninLogo size={36} showText={false} className="group-hover:scale-105 transition-transform" />
            </Link>
            
            {/* Wordmark -> Ronin AI */}
            <button
              type="button"
              onClick={toggleRonin}
              className="flex flex-col group text-left cursor-pointer focus-ring rounded-lg p-0.5"
              title="Ask Ronin AI"
            >
              <span className="text-lg sm:text-xl font-black font-display tracking-tight text-white group-hover:text-brand-400 transition-colors leading-none flex items-center gap-1.5">
                Ronin<span className="text-brand-500">PLEX</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse hidden sm:block" />
              </span>
              <span className="text-[9px] uppercase tracking-widest text-slate-400 font-semibold leading-none mt-0.5 group-hover:text-brand-300 transition-colors">
                Ronin AI
              </span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-1 bg-surface-100/40 backdrop-blur-lg px-3 py-1.5 rounded-full border border-white/[0.08] shadow-sm">
          {navLinks.map((link) => (
            link.path ? (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === '/'}
                className={({ isActive }) =>
                  `relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 focus-ring ${
                    isActive
                      ? 'bg-brand-600/90 text-white shadow-lg shadow-brand-500/25 border border-brand-400/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent'
                  }`
                }
              >
                <span>{link.label}</span>
              </NavLink>
            ) : (
              <button
                key={link.label}
                type="button"
                onClick={link.onClick}
                className="relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 focus-ring text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent"
              >
                <span>{link.label}</span>
              </button>
            )
          ))}
        </nav>

        {/* Search Bar & Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {location.pathname !== '/search' && (
            <div ref={searchContainerRef} className="relative hidden sm:block">
              <form onSubmit={handleSearchSubmit} className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setIsSearchFocused(true)}
                  placeholder="Search movies & shows..."
                  className="w-44 lg:w-56 pl-8 pr-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] text-xs text-white placeholder-slate-400 focus:outline-none focus:w-64 focus:bg-surface-200/95 focus:border-brand-500/60 focus:ring-1 focus:ring-brand-500/40 transition-all duration-300"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </form>

              {isSearchFocused && searchQuery.trim() && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-surface-200/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl shadow-black/80 overflow-hidden z-50 animate-scale-in">
                  <div className="p-2 space-y-1 max-h-96 overflow-y-auto">
                    {isSearching ? (
                      <div className="p-4 text-center text-xs text-slate-400">Searching libraries...</div>
                    ) : suggestions.length > 0 ? (
                      suggestions.map((item) => {
                        const norm = normalizeMedia(item);
                        const link = (norm.media_type as string) === 'anime' ? `/anime/${norm.id}` : norm.media_type === 'movie' ? `/movie/${norm.id}` : `/tv/${norm.id}`;
                        return (
                          <Link
                            key={`${norm.id}-${norm.media_type}`}
                            to={link}
                            onClick={() => setIsSearchFocused(false)}
                            className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/5 transition-colors group"
                          >
                            <img
                              src={getPosterUrl(norm.poster_path, 'small')}
                              alt={norm.displayTitle}
                              className="w-9 h-13 object-cover rounded-lg bg-surface-300 flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <h4 className="text-xs font-semibold text-white truncate group-hover:text-brand-300">
                                {norm.displayTitle}
                              </h4>
                              <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                                <span className="uppercase font-bold text-slate-300">{norm.media_type}</span>
                                <span>•</span>
                                <span>{norm.displayYear || 'TBA'}</span>
                              </div>
                            </div>
                            <RatingBadge rating={norm.vote_average} size="sm" />
                          </Link>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-xs text-slate-400">No matching titles</div>
                    )}
                  </div>
                  <div className="p-2 bg-surface-300/80 border-t border-white/5 text-center">
                    <button
                      type="button"
                      onClick={handleSearchSubmit}
                      className="text-[11px] font-semibold text-brand-400 hover:text-brand-300 transition-colors focus-ring rounded"
                    >
                      View all results for "{searchQuery}" &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Ronin AI Trigger */}
          <button
            type="button"
            id="navbar-ronin-trigger"
            onClick={toggleRonin}
            className="relative p-2 rounded-full bg-white/[0.04] hover:bg-brand-600/20 text-brand-400 hover:text-white border border-brand-500/30 hover:border-brand-500/60 transition-all active:scale-95 focus-ring group"
            title="Ronin AI (Ctrl+K)"
            aria-label="Open Ronin AI assistant (Ctrl+K)"
          >
            <Sparkles className="w-4 h-4 text-brand-400 group-hover:text-brand-300 transition-colors" />
          </button>

          {/* My List / Watchlist */}
          <button
            type="button"
            onClick={() => navigate('/watchlist')}
            className="relative p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white border border-white/[0.08] transition-all active:scale-95 focus-ring"
            title="My List / Watchlist"
            aria-label="My List / Watchlist"
          >
            <Bookmark className="w-4 h-4" />
            {watchlist.length > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4 text-[9px] font-bold rounded-full bg-brand-500 text-white flex items-center justify-center">
                {watchlist.length}
              </span>
            )}
          </button>

          {/* Refresh Screen */}
          <button
            type="button"
            onClick={(e) => triggerRefresh({ hard: e.shiftKey })}
            className="p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white border border-white/[0.08] transition-all active:scale-95 focus-ring"
            title="Refresh screen (F5 / Ctrl+R • Shift+Click for full reload)"
            aria-label="Refresh current screen"
            aria-busy={isRefreshing}
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-brand-400' : ''}`} />
          </button>

          {/* Download Center */}
          <button
            type="button"
            onClick={() => setIsDownloadCenterOpen(true)}
            className="relative p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white border border-white/[0.08] transition-all active:scale-95 focus-ring"
            title="Download Center"
            aria-label="Download Center"
          >
            <Download className="w-4 h-4" />
            {activeDownloadCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4 text-[9px] font-bold rounded-full bg-brand-500 text-white flex items-center justify-center animate-pulse">
                {activeDownloadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white border border-white/[0.08] transition-all active:scale-95 focus-ring"
            title="Application Settings"
            aria-label="Application Settings"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={openPreferences}
            className="p-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 hover:text-white border border-white/[0.08] transition-all active:scale-95 focus-ring"
            title="Recommendation Preferences"
            aria-label="Recommendation Preferences"
          >
            <Sliders className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl bg-surface-100 lg:hidden text-slate-300 hover:text-white border border-white/10 transition-colors"
            aria-label="Toggle mobile menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-surface-300 border-b border-white/10 px-4 py-5 space-y-4 animate-slide-up shadow-2xl">
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search movies & shows..."
              className="w-full pl-9 pr-4 py-2 rounded-xl glass-subtle text-xs text-white placeholder-slate-400 focus:outline-none focus:border-brand-500"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </form>

          <div className="flex flex-col space-y-1">
            {navLinks.map((link) => (
              link.path ? (
                <NavLink
                  key={link.path}
                  to={link.path}
                  end={link.path === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-between ${
                      isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-white/5'
                    }`
                  }
                >
                  <span>{link.label}</span>
                </NavLink>
              ) : (
                <button
                  key={link.label}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    link.onClick?.();
                  }}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-between text-slate-300 hover:bg-white/5 text-left w-full"
                >
                  <span>{link.label}</span>
                </button>
              )
            ))}

            <NavLink
              to="/watchlist"
              className={({ isActive }) =>
                `px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-between ${
                  isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-white/5'
                }`
              }
            >
              <span>My List</span>
              {watchlist.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-brand-400 text-slate-950">
                  {watchlist.length}
                </span>
              )}
            </NavLink>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                toggleRonin();
              }}
              className="w-full px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-between text-brand-300 bg-brand-950/40 hover:bg-brand-900/60 border border-brand-500/30"
              aria-label="Open Ronin AI assistant (Ctrl+K)"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-brand-400" />
                <span>Ask Ronin AI</span>
              </div>
              <span className="text-[10px] uppercase font-mono tracking-wider text-slate-400">Ctrl+K</span>
            </button>
          </div>

          <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
            <Link
              to="/settings"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-1.5 text-brand-300 font-semibold"
            >
              <SettingsIcon className="w-4 h-4" />
              <span>Settings</span>
            </Link>
          </div>
        </div>
      )}

      {/* Download Center Modal */}
      <DownloadCenterModal
        isOpen={isDownloadCenterOpen}
        onClose={() => setIsDownloadCenterOpen(false)}
      />
    </header>
  );
};
