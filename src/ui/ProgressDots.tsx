import type { ReactElement } from 'react';
import { motion } from 'motion/react';

export interface ProgressDotsProps {
  total: number;
  /** Zero-based index of the current scene. */
  current: number;
}

const DOT_SIZE = 6;
const CURRENT_SCALE = 1.35;

/** Nine dots at the top centre. Purely decorative, so hidden from assistive tech. */
export function ProgressDots({ total, current }: ProgressDotsProps): ReactElement {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 0.9rem)',
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '0.5rem',
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      {Array.from({ length: total }, (_, index) => {
        const isCurrent = index === current;
        const opacity = isCurrent ? 0.75 : index < current ? 0.4 : 0.18;
        return (
          <motion.span
            key={index}
            initial={false}
            animate={{ opacity, scale: isCurrent ? CURRENT_SCALE : 1 }}
            transition={{ duration: 0.4, ease: 'easeInOut' }}
            style={{
              display: 'block',
              width: DOT_SIZE,
              height: DOT_SIZE,
              borderRadius: '50%',
              background: '#F6F1E7',
            }}
          />
        );
      })}
    </div>
  );
}
