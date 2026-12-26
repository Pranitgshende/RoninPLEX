/**
 * @deprecated Legacy DecisionHelper page shim (Phase E).
 * Deep-links and external bookmarks to /decision are redirected to /
 * and seamlessly open the unified Ronin companion modal.
 */

import { useAppReadyWhen } from '../hooks/useAppReadyWhen';
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRoninUI } from '../context/RoninUIContext';
import { RoninRuntimeStatusBadge } from '../components/ronin/RoninRuntimeStatusBadge';
import { AdultBadge } from '../components/common/AdultBadge';

export const QUICK_PROMPTS = [
  'I want a Marvel movie',
  'Recommend an epic anime series',
  "What is trending across the realm right now?",
  'Dark psychological thriller for tonight',
  'Mind-bending sci-fi like Interstellar',
  'Feel-good comedy to unwind',
];

export const DecisionHelperCardPoster: React.FC<{ posterUrl: string; title: string; isAdult?: boolean }> = ({ posterUrl, title, isAdult }) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const hasValid = Boolean(posterUrl && !posterUrl.startsWith('data:image/svg+xml'));

  return (
    <div className="w-20 aspect-[2/3] rounded-xl overflow-hidden bg-surface-300 flex-shrink-0 relative shadow-md">
      {!loaded && !error && hasValid && (
        <div className="absolute inset-0 bg-surface-200/80 animate-pulse" />
      )}
      {(!hasValid || error) ? (
        <div className="absolute inset-0 bg-gradient-to-br from-surface-200 to-surface-300 flex items-center justify-center p-2 text-center">
          <span className="text-[9px] font-semibold text-slate-400 line-clamp-2">{title}</span>
        </div>
      ) : (
        <img
          src={posterUrl}
          alt={title}
          className={`w-full h-full object-cover group-hover:scale-105 transition-all duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setError(true)}
        />
      )}
      {isAdult && (loaded || error || !hasValid) && (
        <div className="absolute top-1 left-1">
          <AdultBadge size="sm" />
        </div>
      )}
    </div>
  );
};

export const DecisionHelper: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { openRonin } = useRoninUI();

  useAppReadyWhen(true);

  useEffect(() => {
    const initialQuery = searchParams.get('q') || undefined;
    openRonin(initialQuery);
    navigate('/', { replace: true });
  }, [navigate, openRonin, searchParams]);

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 max-w-4xl mx-auto flex flex-col items-center justify-center">
      <header className="flex items-center gap-3 mb-6">
        <RoninRuntimeStatusBadge />
      </header>
      <div className="hidden">
        <DecisionHelperCardPoster posterUrl="" title="" />
      </div>
      <div className="text-center text-slate-400 text-sm animate-pulse">
        Opening Ronin companion...
      </div>
    </div>
  );
};

export default DecisionHelper;
