import { useAppReadyWhen } from '../hooks/useAppReadyWhen';
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, Film, Tv, Sparkles, X, AlertCircle, History, Trash2, ArrowUpRight } from 'lucide-react';
import { roninSearch } from '../services/ronin';
import { Movie, TVShow } from '../types/tmdb';
import { MovieCard } from '../components/common/MovieCard';
import { SkeletonCard } from '../components/common/SkeletonCard';
import { useDebounce } from '../hooks/useDebounce';
import { useUser } from '../context/UserContext';
import { useRefresh } from '../context/RefreshContext';
import { storage } from '../services/storage';
import { SearchHistoryItem } from '../types/user';

type SearchMediaType = 'all' | 'movie' | 'tv' | 'anime';

interface SearchResultItem {
  id: string | number;
  mediaType: 'movie' | 'tv' | 'anime';
  raw: Movie | TVShow | any;
}

export const Search: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const { preferences } = useUser();
  const { refreshKey } = useRefresh();
  const showAdult = preferences.showAdultRecommendations ?? false;

  const [query, setQuery] = useState<string>(initialQuery);
  const [activeType, setActiveType] = useState<SearchMediaType>('all');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [searchedQuery, setSearchedQuery] = useState<string>(initialQuery);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>(() => storage.getSearchHistory());
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);
  const inputContainerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef<number>(0);

  const debouncedQuery = useDebounce(query, 350);
  useAppReadyWhen(!isLoading);

  // Synchronize search history on storage events
  useEffect(() => {
    const handleHistoryChange = (e: Event) => {
      const custom = e as CustomEvent<SearchHistoryItem[]>;
      if (custom.detail) {
        setSearchHistory(custom.detail);
      } else {
        setSearchHistory(storage.getSearchHistory());
      }
    };
    window.addEventListener('roninplex_search_history_change', handleHistoryChange);
    return () => {
      window.removeEventListener('roninplex_search_history_change', handleHistoryChange);
    };
  }, []);

  // Dismiss search history tray on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (inputContainerRef.current && !inputContainerRef.current.contains(e.target as Node)) {
        setIsInputFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleExplicitSearch = (targetQuery: string) => {
    const trimmed = targetQuery.trim();
    if (trimmed) {
      storage.addSearchHistory(trimmed);
      setQuery(trimmed);
      setIsInputFocused(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleExplicitSearch(query);
    }
  };

  useEffect(() => {
    const currentRequestId = ++requestIdRef.current;

    if (!debouncedQuery.trim()) {
      setResults([]);
      setIsLoading(false);
      setSearchedQuery('');
      setSearchParams({});
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setSearchedQuery(debouncedQuery.trim());
    setSearchParams({ q: debouncedQuery.trim(), type: activeType });

    const performSearch = async () => {
      try {
        const searchRes = await roninSearch.search({
          query: debouncedQuery.trim(),
          mediaType: activeType,
          allowAdult: showAdult,
        });

        if (!isMounted || currentRequestId !== requestIdRef.current) return;

        const items: SearchResultItem[] = searchRes.results.map((r) => ({
          id: r.rawId,
          mediaType: r.mediaType,
          raw: r.rawItem || r,
        }));
        setResults(items);
      } catch (err) {
        if (!isMounted || currentRequestId !== requestIdRef.current) return;
        import('../services/diagnostics').then(({ diagnostics }) => diagnostics.error('network', 'Search failed', { error: err }));
        setResults([]);
      } finally {
        if (isMounted && currentRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    };

    performSearch();

    return () => {
      isMounted = false;
      requestIdRef.current++;
    };
  }, [debouncedQuery, activeType, showAdult, refreshKey]);

  return (
    <div className="min-h-screen bg-background text-slate-100 pt-24 pb-20 px-4 sm:px-8 md:px-12 max-w-7xl mx-auto space-y-8">
      {/* Search Header */}
      <div className="space-y-4 max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-black font-display tracking-tight text-white">
          Universal Search
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Find movies, television series, and anime series across global libraries with intelligent matching.
        </p>

        {/* Search Input Bar & History Tray */}
        <div ref={inputContainerRef} className="relative z-30">
          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setIsInputFocused(true)}
              onKeyDown={handleKeyDown}
              placeholder="Search by title, director, romaji, or keyword..."
              autoFocus
              className="w-full pl-12 pr-20 py-3.5 rounded-2xl bg-surface-100/80 border border-white/10 text-sm text-white placeholder-slate-400 focus:outline-none focus:bg-surface-200 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-all shadow-xl"
            />
            <SearchIcon className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setResults([]);
                  }}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                  title="Clear input"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleExplicitSearch(query)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
                title="Search"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search History Dropdown Tray */}
          {isInputFocused && !query.trim() && searchHistory.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-surface-100/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-xl p-3 space-y-2 z-50 animate-fade-in">
              <div className="flex items-center justify-between px-2 pt-1 pb-2 border-b border-white/5 text-xs text-slate-400">
                <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                  <History className="w-3.5 h-3.5 text-brand-400" />
                  <span>Recent Searches</span>
                </div>
                <button
                  type="button"
                  onClick={() => storage.clearSearchHistory()}
                  className="text-[11px] text-slate-400 hover:text-rose-400 transition-colors flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                {searchHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/5 text-slate-300 hover:text-white text-xs cursor-pointer group transition-colors"
                    onClick={() => handleExplicitSearch(item.query)}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <History className="w-3.5 h-3.5 text-slate-500 group-hover:text-brand-400 transition-colors shrink-0" />
                      <span className="truncate font-medium">{item.query}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        storage.removeSearchHistory(item.id);
                      }}
                      className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-all"
                      title="Remove from history"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filter Tabs: ALL | MOVIES | TV | ANIME */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface-100/80 border border-white/5 w-fit overflow-x-auto no-scrollbar">
        {[
          { id: 'all', label: 'All Media', icon: null },
          { id: 'movie', label: 'Movies', icon: Film },
          { id: 'tv', label: 'TV Shows', icon: Tv },
          { id: 'anime', label: 'Anime', icon: Sparkles },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeType === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveType(tab.id as SearchMediaType)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isActive
                  ? tab.id === 'anime'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {Icon && <Icon className="w-3.5 h-3.5" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Results Header */}
      {searchedQuery && (
        <div className="flex items-center justify-between text-xs text-slate-400 border-b border-white/5 pb-3">
          <span>
            Found <strong className="text-white">{results.length}</strong> results for &ldquo;
            {searchedQuery}&rdquo;
          </span>
          <span className="uppercase tracking-wider font-semibold text-[10px]">
            {activeType}
          </span>
        </div>
      )}

      {/* Grid or Skeletons */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : results.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 animate-fade-in">
          {results.map((item) => (
            <MovieCard
              key={`${item.mediaType}-${item.id}`}
              item={item.raw}
              mediaType={item.mediaType}
            />
          ))}
        </div>
      ) : searchedQuery ? (
        <div className="text-center py-20 bg-surface-100/40 rounded-3xl border border-white/5 p-8 max-w-md mx-auto space-y-3">
          <AlertCircle className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-white text-sm font-semibold">No matches found</p>
          <p className="text-xs text-slate-400">
            We couldn&apos;t find anything matching &ldquo;{searchedQuery}&rdquo;. Try checking your spelling or searching for a different title.
          </p>
        </div>
      ) : null}
    </div>
  );
};
