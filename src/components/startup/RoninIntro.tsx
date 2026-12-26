import React, { useEffect, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { useReducedMotion } from '../../animation/hooks/useReducedMotion';
import { createRoninIntroTimeline } from '../../animation/timelines/roninIntroTimeline';
import { ScrambleText, ScrambleTextRef, SCRAMBLE_CONFIG } from '../../animation/components/ScrambleText';
import { SlidingMediaWall } from './SlidingMediaWall';
import { introAssetPreloader } from '../../services/intro/IntroAssetPreloader';
import brandMarkUrl from '../../assets/brand-mark.png';

interface RoninIntroProps {
  onComplete: () => void;
  isAppReady: boolean;
}

export const RoninIntro: React.FC<RoninIntroProps> = ({ onComplete, isAppReady }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const scrambleRef = useRef<ScrambleTextRef>(null);
  const [assetsReady, setAssetsReady] = useState(() => introAssetPreloader.isReady());
  
  const reducedMotion = useReducedMotion();
  const isAppReadyRef = useRef(isAppReady);

  useEffect(() => {
    let active = true;
    introAssetPreloader.preloadAll().finally(() => {
      if (active) setAssetsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    isAppReadyRef.current = isAppReady;
  }, [isAppReady]);

  // Hard failsafe: never keep intro overlay stuck even if rAF/GSAP pauses in background launch
  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      onComplete();
    }, 9500);
    return () => clearTimeout(safetyTimer);
  }, [onComplete]);

  // GSAP Orchestration
  useGSAP(
    () => {
      if (!containerRef.current || !logoRef.current) return;
      if (!assetsReady && !reducedMotion) return;

      const handle = createRoninIntroTimeline(
        containerRef.current,
        logoRef.current,
        scrambleRef,
        onComplete,
        () => isAppReadyRef.current, // Use a getter so the timeline checks current state
        reducedMotion
      );
      return () => handle.cancel();
    },
    { scope: containerRef, dependencies: [reducedMotion, assetsReady] }
  );

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background overflow-hidden pointer-events-none"
      aria-hidden="true"
    >
      {/* Full-Screen Sliding Media-Wall Background */}
      <SlidingMediaWall assetsReady={assetsReady} />

      {/* Cinematic Radial Vignette Scrim */}
      <div 
        className="absolute inset-0 z-[2] pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse 70% 70% at 50% 50%, rgba(9, 10, 15, 0.40) 0%, rgba(9, 10, 15, 0.70) 60%, rgba(9, 10, 15, 0.95) 100%)',
        }}
      />

      {/* Logo Mark - Strictly Fixed at Center */}
      <div ref={logoRef} className="relative z-10 flex flex-col items-center select-none">
        <img 
          src={brandMarkUrl} 
          alt="RoninPLEX Logo" 
          className="w-32 sm:w-44 md:w-52 h-auto drop-shadow-2xl opacity-90 rounded-full"
        />
        <div className="mt-6 text-2xl sm:text-3xl md:text-4xl font-display font-black tracking-[0.15em] text-white/95 drop-shadow-lg">
          <ScrambleText text="RoninPLEX" duration={SCRAMBLE_CONFIG.duration} autoStart={false} ref={scrambleRef} />
        </div>
        <p className="mt-2 text-xs sm:text-sm font-medium tracking-widest text-brand-300/80 uppercase font-sans">
          Autonomous Cinematic Entertainment
        </p>
      </div>
    </div>
  );
};
