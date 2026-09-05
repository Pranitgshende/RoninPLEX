import React from 'react';
import { useReducedMotion } from '../../animation/hooks/useReducedMotion';
import './AnimeLoadingSpinner.css';

export interface AnimeLoadingSpinnerProps {
  /** Optional status text rendered below the animation */
  message?: string;
  /** Responsive size scale: 'sm' (compact), 'md' (default player), 'lg' (fullscreen) */
  size?: 'sm' | 'md' | 'lg';
  /** Additional container classes */
  className?: string;
  /** Accessible label for screen readers */
  ariaLabel?: string;
}

/**
 * Uiverse.io Media-Themed Loading Animation for RoninPLEX Anime Playback.
 * Scoped under .ronin-anime-loader with RoninPLEX anime accent (#F7971D) tokens.
 */
export const AnimeLoadingSpinner: React.FC<AnimeLoadingSpinnerProps> = ({
  message = 'Preparing Anime...',
  size = 'md',
  className = '',
  ariaLabel = 'Loading anime stream',
}) => {
  const isReducedMotion = useReducedMotion();

  return (
    <div
      className={`flex flex-col items-center justify-center select-none ${className}`}
      role="status"
      aria-label={ariaLabel}
      aria-live="polite"
    >
      <div
        className={`ronin-anime-loader ronin-anime-loader--${size} ${
          isReducedMotion ? 'ronin-anime-loader--reduced' : ''
        }`}
        aria-hidden="true"
      >
        {/* Phase 1: REC Text and Pulsing Recording Dot */}
        <div className="ronin-anime-loader__ph1">
          <div className="ronin-anime-loader__record" />
          <div className="ronin-anime-loader__record-text">REC</div>
        </div>

        {/* Phase 2: 3D Folding Laptop SVG */}
        <div className="ronin-anime-loader__ph2">
          <div className="ronin-anime-loader__laptop-b" />
          <svg
            className="ronin-anime-loader__laptop-t"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 42 30"
          >
            <path
              d="M21 1H5C2.78 1 1 2.78 1 5V25a4 4 90 004 4H37a4 4 90 004-4V5c0-2.22-1.8-4-4-4H21"
              pathLength={100}
              strokeWidth={2}
              stroke="currentColor"
              fill="none"
            />
          </svg>
        </div>

        {/* Phase 3: Morphing Media Camera Icon */}
        <div className="ronin-anime-loader__icon" />
      </div>

      {/* Accessible Status Text */}
      {message && (
        <p className="ronin-anime-loader__status-text mt-4 text-xs sm:text-sm font-semibold tracking-wider text-[#F7971D] font-sans text-center motion-safe:animate-pulse-subtle">
          {message}
        </p>
      )}
    </div>
  );
};

export default AnimeLoadingSpinner;
