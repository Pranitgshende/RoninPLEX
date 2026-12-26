import gsap from 'gsap';
import { motionTokens } from '../../design/tokens/motion';

const MAX_READY_WAIT_MS = 5000;

export interface RoninIntroTimelineHandle {
  timeline: gsap.core.Timeline;
  cancel: () => void;
}

/**
 * Orchestrates the RoninPLEX cinematic intro sequence.
 * Caps readiness waiting so unreachable networks never trap startup.
 */
export const createRoninIntroTimeline = (
  container: HTMLElement,
  logoRef: HTMLElement,
  scrambleRef: React.RefObject<{ start: () => void } | null>,
  onComplete: () => void,
  isReady: () => boolean,
  reducedMotion: boolean
): RoninIntroTimelineHandle => {
  let cancelled = false;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    cancelled = true;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    tl.kill();
  };

  const tl = gsap.timeline({
    onComplete: () => {
      if (cancelled) return;
      const waitStartedAt = Date.now();
      const checkReady = () => {
        if (cancelled) return;
        if (isReady() || Date.now() - waitStartedAt >= MAX_READY_WAIT_MS) {
          gsap.to(container, {
            opacity: 0,
            duration: motionTokens.duration.medium,
            ease: motionTokens.ease.standard,
            onComplete: () => {
              if (!cancelled) onComplete();
            },
          });
        } else {
          pollTimer = setTimeout(checkReady, 100);
        }
      };
      checkReady();
    },
  });

  if (reducedMotion) {
    tl.to(container, {
      opacity: 0,
      duration: 0,
      onComplete: () => {
        if (!cancelled) onComplete();
      },
    });
    if (scrambleRef.current) scrambleRef.current.start();
    return { timeline: tl, cancel };
  }

  // Logo forms and gains depth; scale locked at 2.0s
  tl.fromTo(
    logoRef,
    { opacity: 0, scale: 0.85, filter: 'blur(10px)' },
    {
      opacity: 1,
      scale: 1.0,
      filter: 'blur(0px)',
      duration: 2.0,
      ease: motionTokens.ease.cinematic,
    },
    0.0
  );

  tl.call(() => {
    if (scrambleRef.current) scrambleRef.current.start();
  }, [], 0.8);

  tl.to({}, { duration: 3.5 }, 0);

  return { timeline: tl, cancel };
};
