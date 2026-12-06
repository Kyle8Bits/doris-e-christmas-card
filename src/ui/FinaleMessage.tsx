import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { MotionProfile, TextPart } from '../config/types';
import { MessageOverlay } from './MessageOverlay';

export interface FinaleMessageProps {
  parts: readonly [TextPart, TextPart, TextPart, TextPart];
  profile: MotionProfile;
  onStage: (stage: 1 | 2 | 3 | 4) => void;
  onDone: () => void;
}

/** Earlier phases recede to this opacity once the next phase appears. */
const RECEDED_OPACITY = 0.5;
const RECEDE_TRANSITION = 'opacity 0.8s ease';
/** Phase D is the closing line: it is drawn larger than the phases before it. */
const FINAL_SCALE = 1.1;
/** Margin after the last phase ends, so a healthy animation callback normally wins. */
const DONE_MARGIN_SECONDS = 0.2;

/** Reduced motion collapses every reveal to a short fade; the authored delays
 *  survive, because the dramatic beat is content, not decoration. */
const effectiveDuration = (part: TextPart, profile: MotionProfile): number =>
  profile === 'reduced' ? 0.35 : part.duration;

interface FinaleSchedule {
  /** Seconds from mount at which each phase's reveal begins. */
  readonly starts: readonly number[];
  /** Seconds from mount at which each phase's reveal completes. */
  readonly ends: readonly number[];
}

/** Each phase starts its authored delay after the previous phase completes. */
function cascade(parts: readonly TextPart[], profile: MotionProfile): FinaleSchedule {
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  for (const part of parts) {
    const start = cursor + part.delay;
    const end = start + effectiveDuration(part, profile);
    starts.push(start);
    ends.push(end);
    cursor = end;
  }
  return { starts, ends };
}

/**
 * Scene 08's automatic four-phase reveal. No extra tap.
 *
 * Phases stack top to bottom in one column so the finale reads as a single
 * passage rather than a replacement. Each new phase recedes the ones before it
 * to RECEDED_OPACITY; the last phase is drawn in the golden finale style and
 * enlarged.
 *
 * SCHEDULING — read before changing this.
 *
 * The timing is computed from the authored config at mount and driven by
 * timers. It deliberately does NOT wait on Motion's onAnimationComplete.
 *
 * An earlier version gated each phase behind the previous one's completion
 * callback, and that is a trap: when the callback does not arrive — a cancelled
 * animation, a remount, a zero-duration reduced-motion variant, an in-app webview
 * with unusual WAAPI behaviour — the next phase never renders. The failure is
 * silent, and what goes missing is the closing line of the card. There is no
 * acceptable probability for that.
 *
 * So the authored schedule is the source of truth and the animation callbacks
 * are a fast path: whichever arrives first wins, and each stage fires exactly
 * once. This is the rare case where a timer is the correct mechanism rather
 * than a smell — it is reproducing an authored dramatic beat, not synchronising
 * animations.
 *
 * Stage numbering: stage 1 fires when phase A has revealed; stage k (k >= 2)
 * fires when phase k appears.
 */
export function FinaleMessage({ parts, profile, onStage, onDone }: FinaleMessageProps): ReactElement {
  const last = parts.length - 1;
  // Number of phases currently mounted. Phase A is always mounted.
  const [shownCount, setShownCount] = useState(1);

  // Latest callbacks, so timers never act on stale props.
  const stageRef = useRef(onStage);
  const doneRef = useRef(onDone);
  useEffect(() => {
    stageRef.current = onStage;
    doneRef.current = onDone;
  }, [onStage, onDone]);

  // Each stage fires at most once, whether it was the timer or the animation.
  const firedStages = useRef(new Set<number>());
  const doneFired = useRef(false);
  const markStage = (stage: 1 | 2 | 3 | 4): void => {
    if (firedStages.current.has(stage)) return;
    firedStages.current.add(stage);
    if (stage > 1) setShownCount(stage);
    stageRef.current(stage);
  };
  const markDone = (): void => {
    if (doneFired.current) return;
    doneFired.current = true;
    doneRef.current();
  };

  const schedule = useMemo(() => cascade(parts, profile), [parts, profile]);

  useEffect(() => {
    const timers = [
      // Stage 1: phase A has fully revealed.
      window.setTimeout(() => markStage(1), schedule.ends[0] * 1000),
      // Stages 2-4: each phase appears after its authored delay.
      window.setTimeout(() => markStage(2), schedule.starts[1] * 1000),
      window.setTimeout(() => markStage(3), schedule.starts[2] * 1000),
      window.setTimeout(() => markStage(4), schedule.starts[3] * 1000),
      window.setTimeout(markDone, (schedule.ends[last] + DONE_MARGIN_SECONDS) * 1000),
    ];
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule]);

  // Every phase after the first has its delay applied by the schedule above, so
  // zero it or MessageOverlay would wait a second time. The last phase is always
  // drawn in the finale style.
  const displayParts = useMemo<readonly TextPart[]>(
    () =>
      parts.map((part, index): TextPart => {
        const delayed = index === 0 ? part : { ...part, delay: 0 };
        return index === last ? { ...delayed, emphasis: 'finale' } : delayed;
      }),
    [parts, last],
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.75rem',
        paddingLeft: '1.25rem',
        paddingRight: '1.25rem',
        boxSizing: 'border-box',
        pointerEvents: 'none',
      }}
    >
      {displayParts.map((part, index) => {
        if (index >= shownCount) return null;
        const receded = index < shownCount - 1;
        const style: CSSProperties = {
          width: '100%',
          opacity: receded ? RECEDED_OPACITY : 1,
          transition: RECEDE_TRANSITION,
          ...(index === last ? { transform: `scale(${FINAL_SCALE})` } : {}),
        };
        return (
          <div key={index} style={style}>
            <MessageOverlay
              part={part}
              identity={`finale-${index + 1}`}
              anchor="centre"
              profile={profile}
              exit="fadeOut"
              layout="inline"
              onRevealed={index === 0 ? () => markStage(1) : index === last ? markDone : undefined}
            />
          </div>
        );
      })}
    </div>
  );
}
