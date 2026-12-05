import type { ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export interface AuthorSignatureProps {
  /** True only once the finale has fully revealed; see the mount sites. */
  visible: boolean;
}

const SIGNATURE = 'by Kyle8Bits';

/**
 * Quiet author line under the finale. It is attribution, not story, so it is
 * never placed inside the aria-live regions that announce the messages.
 *
 * It is not aria-hidden. A listener who moves through the page by hand should
 * still be able to find who made the card, even though nothing announces it
 * unprompted.
 *
 * It sits at 0.75rem from the bottom. The replay control sits at 3rem with a
 * 44px hit area, so the two occupy separate vertical bands and cannot overlap
 * at any phone width.
 */
export function AuthorSignature({ visible }: AuthorSignatureProps): ReactElement {
  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="author-signature"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 0.4, y: 0 }}
          exit={{ opacity: 0 }}
          // A short beat after the closing line lands, so the signature never competes with it.
          transition={{ duration: 1.6, ease: 'easeOut', delay: 0.4 }}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)',
            display: 'flex',
            justifyContent: 'center',
            paddingLeft: '1.25rem',
            paddingRight: '1.25rem',
            boxSizing: 'border-box',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-chrome)',
              fontSize: 'clamp(0.7rem, 2.8vw, 0.8125rem)',
              letterSpacing: '0.08em',
              color: '#F6F1E7',
              textShadow: '0 1px 8px rgba(8,21,37,0.8)',
            }}
          >
            {SIGNATURE}
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
