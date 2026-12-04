import type { ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export interface LoadingVeilProps {
  visible: boolean;
}

const MIDNIGHT_SKY = 'linear-gradient(180deg,#081525 0%,#12273E 55%,#243B54 100%)';

/**
 * The loading state is the sky itself: the same gradient as index.html's critical
 * CSS, with no spinner, percentage or prompt. It dissolves into the scene so the
 * transition reads as a dawn rather than a page load.
 */
export function LoadingVeil({ visible }: LoadingVeilProps): ReactElement {
  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="loading-veil"
          aria-hidden="true"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeInOut' }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            overflow: 'hidden',
            pointerEvents: 'none',
            background: MIDNIGHT_SKY,
          }}
        >
          {/* A faint glow resting on the horizon, breathing slowly. */}
          <motion.div
            initial={{ opacity: 0.08 }}
            animate={{ opacity: 0.16 }}
            transition={{ duration: 3.5, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: '30%',
              height: '40%',
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(232,197,128,0.55) 0%, rgba(232,197,128,0.18) 40%, rgba(232,197,128,0) 70%)',
            }}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
