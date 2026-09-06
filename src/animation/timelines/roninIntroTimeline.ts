import gsap from 'gsap';
import { motionTokens } from '../../design/tokens/motion';

/**
 * Orchestrates the RoninPLEX cinematic intro sequence.
 */
export const createRoninIntroTimeline = (
  container: HTMLElement,
  logoRef: HTMLElement,
  scrambleRef: React.RefObject<{ start: () => void } | null>,
  onComplete: () => void,
  isReady: () => boolean,
  reducedMotion: boolean
) => {
  const tl = gsap.timeline({
    onComplete: () => {
      // Ensure we wait for readiness before fully completing
      const checkReady = () => {
        if (isReady()) {
          gsap.to(container, {
            opacity: 0,
            duration: motionTokens.duration.medium,
            ease: motionTokens.ease.standard,
            onComplete,
          });
        } else {
          setTimeout(checkReady, 100); // Polling fallback if not ready
        }
      };
      checkReady();
    },
  });

  if (reducedMotion) {
    // Instant completion for reduced motion
    tl.to(container, { opacity: 0, duration: 0, onComplete });
    if (scrambleRef.current) scrambleRef.current.start();
    return tl;
  }

  // STATE 1: Black base (initial CSS)
  
  // STATE 2: Visual environment emerges cleanly with media wall

  // STATE 3 & 4: Logo begins to form and gains depth; scale locked at exactly 2.0s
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

  // Trigger ScrambleText once the logo is visibly in focus (t = 0.8s) so the 0.8s glyph resolution
  // is prominently visible to the user across t = 0.8s to t = 1.6s before resolving to "RoninPLEX".
  tl.call(() => {
    if (scrambleRef.current) scrambleRef.current.start();
  }, [], 0.8);

  // Logo scale is LOCKED after 2.0s (no further scale tweens).
  // Scramble runs on centralized fast config (0.8s), cleanly resolving to "RoninPLEX".
  // Cinematic hold before transitioning into the main application.
  tl.to({}, { duration: 3.5 /* legacy duration: 5.0 */ }, 0);

  // Timeline ends, onComplete handles STATE 7 & 8 (transition out)
  return tl;
};
