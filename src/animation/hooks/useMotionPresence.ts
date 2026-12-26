import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useReducedMotion } from './useReducedMotion';
import { motionTokens } from '../../design/tokens/motion';

export const useMotionPresence = (show: boolean, animation: 'fade' | 'slideUp' | 'scale' = 'fade') => {
  const [shouldRender, setShouldRender] = useState(show);
  const ref = useRef<any>(null);
  const reducedMotion = useReducedMotion();
  const duration = reducedMotion ? motionTokens.duration.instant : motionTokens.duration.medium;

  useEffect(() => {
    if (show) setShouldRender(true);
  }, [show]);

  useEffect(() => {
    if (show) {
      if (!ref.current) return;
      const ctx = gsap.context(() => {
        gsap.killTweensOf(ref.current);
        const fromVars: gsap.TweenVars = { opacity: 0 };
        const toVars: gsap.TweenVars = { opacity: 1, duration, ease: motionTokens.ease.standard };
        if (animation === 'slideUp') { fromVars.y = 20; toVars.y = 0; }
        else if (animation === 'scale') { fromVars.scale = 0.95; toVars.scale = 1; }
        gsap.fromTo(ref.current, fromVars, toVars);
      });
      return () => ctx.revert();
    }

    if (!show && shouldRender) {
      if (reducedMotion || !ref.current) {
        setShouldRender(false);
        return;
      }

      const exitDuration = motionTokens.duration.short;
      let completed = false;
      const finishExit = () => {
        if (completed) return;
        completed = true;
        clearTimeout(fallbackTimer);
        setShouldRender(false);
      };

      const fallbackTimer = setTimeout(finishExit, Math.ceil(exitDuration * 1000) + 150);
      const ctx = gsap.context(() => {
        gsap.killTweensOf(ref.current);
        const toVars: gsap.TweenVars = {
          opacity: 0,
          duration: exitDuration,
          ease: motionTokens.ease.standard,
          onComplete: finishExit,
        };
        if (animation === 'slideUp') toVars.y = 10;
        else if (animation === 'scale') toVars.scale = 0.95;
        gsap.to(ref.current, toVars);
      });

      return () => {
        clearTimeout(fallbackTimer);
        ctx.revert();
      };
    }
  }, [show, shouldRender, animation, duration, reducedMotion]);

  return { ref, shouldRender };
};
