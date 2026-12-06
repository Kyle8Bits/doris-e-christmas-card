import { Fragment, type CSSProperties, type ReactElement } from 'react';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import type { MotionProfile, RevealStyle, TextPart } from '../config/types';
import { useFontsReady } from '../lib/useFontsReady';

export interface MessageOverlayProps {
  part: TextPart;
  /** Identity of the content shown. A change crossfades out the old text and in the new. */
  identity: string;
  anchor: 'upper' | 'centre' | 'lower';
  profile: MotionProfile;
  exit: 'fadeOut' | 'riseOut';
  onRevealed?: () => void;
  /**
   * 'fixed' (default): covers the viewport and positions by `anchor`.
   * 'inline': in-flow, ignores `anchor`. Used when a parent stacks several
   * overlays (FinaleMessage), which fixed layers would otherwise overlap.
   */
  layout?: 'fixed' | 'inline';
}

const EASE: [number, number, number, number] = [0.22, 0.61, 0.36, 1];
const REDUCED_DURATION = 0.35;
const EXIT_DURATION = 0.32;
const CLIP_HIDDEN = 'inset(0 100% 0 0)';
const CLIP_SHOWN = 'inset(0 0% 0 0)';

const TEXT_COLOUR = '#F6F1E7';
const FINALE_COLOUR = '#F4DFB1';
const SHADOW = '0 1px 12px rgba(8,21,37,0.8)';
const FINALE_SHADOW = '0 0 28px rgba(232,197,128,0.45), 0 1px 12px rgba(8,21,37,0.8)';

/** Scrim fades away from the text: darkest behind it, transparent beyond. */
const SCRIM_DOWN = 'linear-gradient(180deg, rgba(8,21,37,0.55) 0%, rgba(8,21,37,0) 100%)';
const SCRIM_UP = 'linear-gradient(0deg, rgba(8,21,37,0.55) 0%, rgba(8,21,37,0) 100%)';

const ANCHOR_LAYOUT: Record<MessageOverlayProps['anchor'], CSSProperties> = {
  upper: { justifyContent: 'flex-start', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 18vh)' },
  centre: { justifyContent: 'center' },
  lower: { justifyContent: 'flex-end', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)' },
};

/**
 * Per-phrase variants. Stagger is by phrase (a whole <span>), never by character:
 * the original Vietnamese design animated by phrase, and V2 English retains this.
 * Only opacity, transform and filter blur are animated, plus clipPath for maskWipe
 * (as authored in the variant spec).
 */
function phraseVariants(reveal: RevealStyle, reduced: boolean, duration: number): Variants {
  if (reduced) {
    // Fade only: no y, no blur, no stagger.
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: REDUCED_DURATION, ease: EASE } },
    };
  }
  const transition = { duration, ease: EASE };
  switch (reveal) {
    case 'phraseFade':
      return {
        hidden: { opacity: 0, filter: 'blur(6px)' },
        visible: { opacity: 1, filter: 'blur(0px)', transition },
      };
    case 'phraseRise':
      return {
        hidden: { opacity: 0, y: 14, filter: 'blur(4px)' },
        visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition },
      };
    case 'maskWipe':
      return {
        hidden: { opacity: 0, clipPath: CLIP_HIDDEN },
        visible: { opacity: 1, clipPath: CLIP_SHOWN, transition },
      };
  }
}

/** Container orchestrates the phrase stagger; delayChildren keeps the authored beat. */
function containerVariants(delayChildren: number, staggerChildren: number): Variants {
  return {
    hidden: {},
    visible: { transition: { delayChildren, staggerChildren } },
  };
}

export function MessageOverlay({
  part,
  identity,
  anchor,
  profile,
  exit,
  onRevealed,
  layout = 'fixed',
}: MessageOverlayProps): ReactElement {
  const reduced = profile === 'reduced';
  const finale = part.emphasis === 'finale';
  const last = part.phrases.length - 1;

  /* The reveal is held until the story face has loaded, or until the 1.2 s cap
   * elapses. In practice Lora 400 is preloaded and already resolved before the
   * first message mounts, so this gate is open on arrival and costs nothing;
   * it exists so a slow font cannot be watched changing typeface mid-sentence,
   * and the cap exists so a font that never arrives cannot hold the story. */
  const fontsReady = useFontsReady();

  const phrase = phraseVariants(part.reveal, reduced, reduced ? REDUCED_DURATION : part.duration);
  const container = containerVariants(part.delay, reduced ? 0 : part.stagger);

  const riseOut = exit === 'riseOut' && !reduced;
  const exitTarget = {
    opacity: 0,
    ...(riseOut ? { y: -8 } : {}),
    transition: { duration: EXIT_DURATION, ease: EASE },
  };

  const regionStyle: CSSProperties =
    layout === 'fixed'
      ? {
          position: 'fixed',
          inset: 0,
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingLeft: '1.25rem',
          paddingRight: '1.25rem',
          boxSizing: 'border-box',
          pointerEvents: 'none',
          ...ANCHOR_LAYOUT[anchor],
        }
      : {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '100%',
          boxSizing: 'border-box',
          pointerEvents: 'none',
        };

  const textStyle: CSSProperties = {
    position: 'relative',
    isolation: 'isolate',
    maxWidth: '22ch',
    textAlign: 'center',
    textWrap: 'balance',
    fontFamily: 'var(--font-story)',
    fontSize: `clamp(${(part.scaleRem * 0.62).toFixed(3)}rem, ${(part.scaleRem * 3.4).toFixed(3)}vw, ${part.scaleRem}rem)`,
    lineHeight: 1.5,
    fontWeight: finale ? 600 : 400,
    letterSpacing: finale ? '0.01em' : undefined,
    color: finale ? FINALE_COLOUR : TEXT_COLOUR,
    textShadow: finale ? FINALE_SHADOW : SHADOW,
  };

  const scrimStyle: CSSProperties = {
    position: 'absolute',
    top: '-1rem',
    bottom: '-1rem',
    left: '-0.75rem',
    right: '-0.75rem',
    zIndex: -1,
    borderRadius: '1rem',
    pointerEvents: 'none',
    background: anchor === 'lower' ? SCRIM_UP : SCRIM_DOWN,
  };

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={identity}
        role="region"
        aria-live="polite"
        aria-atomic="true"
        data-identity={identity}
        variants={container}
        initial="hidden"
        animate={fontsReady ? 'visible' : 'hidden'}
        exit={exitTarget}
        // The container completes only after its phrase children have finished,
        // so this fires exactly when the last phrase has revealed.
        onAnimationComplete={(definition) => {
          if (definition === 'visible') onRevealed?.();
        }}
        style={regionStyle}
      >
        <div style={textStyle}>
          <div aria-hidden="true" style={scrimStyle} />
          {part.phrases.map((text, index) => (
            <Fragment key={index}>
              <motion.span variants={phrase} style={{ display: 'block' }}>
                {text}
              </motion.span>
              {/* Keeps phrases space-separated for screen readers; collapses visually. */}
              {index < last ? ' ' : null}
            </Fragment>
          ))}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
