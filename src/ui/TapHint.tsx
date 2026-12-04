import type { ReactElement } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export interface TapHintProps {
  visible: boolean;
  label?: string;
}

const DEFAULT_LABEL = 'Chạm để tiếp tục';

/**
 * Quiet hint at the bottom centre. The outer element fades the hint in and out;
 * the inner element breathes its opacity so it never looks static.
 */
export function TapHint({ visible, label = DEFAULT_LABEL }: TapHintProps): ReactElement {
  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="tap-hint"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)',
            display: 'flex',
            justifyContent: 'center',
            paddingLeft: '1.25rem',
            paddingRight: '1.25rem',
            boxSizing: 'border-box',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <motion.span
            initial={{ opacity: 0.3 }}
            animate={{ opacity: 0.55 }}
            transition={{ duration: 2.6, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
            style={{
              fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
              fontSize: 'clamp(0.75rem, 3.2vw, 0.875rem)',
              letterSpacing: '0.08em',
              color: '#F6F1E7',
              textShadow: '0 1px 8px rgba(8,21,37,0.8)',
            }}
          >
            {label}
          </motion.span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
