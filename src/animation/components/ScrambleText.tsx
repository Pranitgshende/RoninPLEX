import React, { useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import gsap from 'gsap';
import { useReducedMotion } from '../hooks/useReducedMotion';

export interface ScrambleTextProps {
  text: string;
  duration?: number;
  hoverDuration?: number;
  chars?: string;
  className?: string;
  delay?: number;
  autoStart?: boolean;
  onComplete?: () => void;
}

export interface ScrambleTextRef {
  start: () => void;
  reset: () => void;
}

export const SCRAMBLE_CONFIG = {
  duration: 0.8,
  hoverDuration: 0.4,
  chars: '!<>-_\\/[]{}—=+*^?#________',
} as const;

export const ScrambleText = forwardRef<ScrambleTextRef, ScrambleTextProps>(({
  text,
  duration = SCRAMBLE_CONFIG.duration,
  hoverDuration = SCRAMBLE_CONFIG.hoverDuration,
  chars = SCRAMBLE_CONFIG.chars,
  className = '',
  delay = 0,
  autoStart = false,
  onComplete
}, ref) => {
  const elRef = useRef<HTMLSpanElement>(null);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const reducedMotion = useReducedMotion();

  const runScramble = (targetDuration: number) => {
    if (!elRef.current) return;
    if (reducedMotion) {
      elRef.current.innerText = text;
      onComplete?.();
      return;
    }

    if (tweenRef.current) {
      tweenRef.current.kill();
      tweenRef.current = null;
    }

    const animDuration = targetDuration;
    const obj = { p: 0 };
    const originalLength = text.length;
    let frameCount = 0;
    const charBuffer: string[] = [];
    for (let i = 0; i < originalLength; i++) {
      charBuffer.push(chars[Math.floor(Math.random() * chars.length)]);
    }

    tweenRef.current = gsap.to(obj, {
      p: 1,
      duration: animDuration,
      delay,
      ease: "none", // Constant linear resolution across the full duration
      onUpdate: () => {
        if (!elRef.current) return;
        frameCount++;
        // Rapid character shimmer for crisp cyberpunk glyphs
        const shouldMutate = frameCount % 3 === 0;
        const solvedCount = Math.floor(obj.p * originalLength);

        let result = "";
        for (let i = 0; i < originalLength; i++) {
          if (text[i] === ' ') {
            result += ' ';
          } else if (i < solvedCount) {
            result += text[i];
          } else {
            if (shouldMutate) {
              charBuffer[i] = chars[Math.floor(Math.random() * chars.length)];
            }
            result += charBuffer[i];
          }
        }
        elRef.current.innerText = result;
      },
      onComplete: () => {
        if (elRef.current) elRef.current.innerText = text;
        tweenRef.current = null;
        onComplete?.();
      }
    });
  };

  const start = () => {
    runScramble(duration);
  };

  const reset = () => {
    if (tweenRef.current) {
      tweenRef.current.kill();
      tweenRef.current = null;
    }
    if (elRef.current) elRef.current.innerText = text;
  };

  useImperativeHandle(ref, () => ({
    start,
    reset
  }), [text, reducedMotion, duration, delay, chars]);

  useEffect(() => {
    if (autoStart) {
      start();
    }
    return () => {
      if (tweenRef.current) tweenRef.current.kill();
    };
  }, [text, autoStart, reducedMotion, duration, delay, chars]);

  return (
    <span 
      aria-label={text} 
      className={`relative inline-block whitespace-nowrap select-none ${className}`}
      onMouseEnter={() => runScramble(hoverDuration)}
    >
      <span className="invisible pointer-events-none select-none whitespace-nowrap" aria-hidden="true">
        {text}
      </span>
      <span ref={elRef} className="absolute inset-0 whitespace-nowrap overflow-hidden" aria-hidden="true">
        {reducedMotion || !autoStart ? text : ''}
      </span>
    </span>
  );
});

ScrambleText.displayName = 'ScrambleText';
