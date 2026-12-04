// CSS-only snowfall for the 2D fallback. No canvas, no WebGL, no JS per frame.
//
// Only `transform` is animated. The keyframes are injected in this component's
// own <style> tag, so there is no separate stylesheet to load.

import { useMemo, type CSSProperties, type ReactElement } from 'react';
import type { MotionProfile } from '../config/types';

interface Flake {
  readonly left: number;      // %
  readonly top: number;       // % (used only by the static reduced-motion dots)
  readonly size: number;      // px
  readonly opacity: number;
  readonly duration: number;  // s
  readonly delay: number;     // s, negative so flakes start mid-fall
  readonly drift: number;     // px of horizontal drift across the fall
}

const KEYFRAMES = `
@keyframes xmas-fallback-fall {
  from { transform: translate(0, -10vh); }
  to   { transform: translate(var(--drift), 110vh); }
}`;

/** Fraction of the flakes kept under reduced motion. */
const REDUCED_FRACTION = 0.15;

/** Random per-flake values. Called once per `count` via useMemo, so re-renders do not reshuffle. */
function makeFlakes(count: number): Flake[] {
  return Array.from({ length: count }, () => {
    const duration = 6 + Math.random() * 8; // 6 to 14 s
    return {
      left: Math.random() * 100,
      top: Math.random() * 100,
      size: 2 + Math.random() * 3,         // 2 to 5 px
      opacity: 0.3 + Math.random() * 0.6,  // 0.3 to 0.9
      duration,
      delay: -Math.random() * duration,
      drift: (Math.random() - 0.5) * 80,   // -40 to 40 px
    };
  });
}

export function CssSnowfall({ count, profile }: { count: number; profile: MotionProfile }): ReactElement {
  const flakes = useMemo(() => makeFlakes(count), [count]);

  // The plan requires a reduced-motion variant, not a disabled experience.
  // Reduced motion keeps a sparse, static field of snow and drops the animation.
  const reduced = profile === 'reduced';
  const shown = reduced ? flakes.slice(0, Math.max(1, Math.round(count * REDUCED_FRACTION))) : flakes;

  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <style>{KEYFRAMES}</style>
      {shown.map((f, i) => {
        const base: CSSProperties = {
          position: 'absolute',
          left: `${f.left}%`,
          width: f.size,
          height: f.size,
          borderRadius: '50%',
          background: '#ffffff',
          opacity: f.opacity,
        };
        const style: CSSProperties = reduced
          ? { ...base, top: `${f.top}%` }
          : {
              ...base,
              top: 0,
              animationName: 'xmas-fallback-fall',
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              animationTimingFunction: 'linear',
              animationIterationCount: 'infinite',
              // Custom property read by the keyframes above.
              ['--drift' as string]: `${f.drift}px`,
            };
        return <div key={i} style={style} />;
      })}
    </div>
  );
}
