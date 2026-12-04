import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { MotionProfile, TextPart } from '../config/types';
import { MessageOverlay } from './MessageOverlay';

export interface FinaleMessageProps {
  parts: readonly [TextPart, TextPart];
  profile: MotionProfile;
  onStage: (stage: 1 | 2) => void;
  onDone: () => void;
}

/** Reduced motion collapses every reveal to a short fade; the authored delays
 *  survive, because the dramatic beat is content, not decoration. */
const effectiveDuration = (part: TextPart, profile: MotionProfile): number =>
  profile === 'reduced' ? 0.35 : part.duration;

/**
 * Scene 08's automatic two-part reveal. No extra tap.
 *
 * Both parts stay on screen together, part 2 beneath part 1, so the finale
 * reads as one sentence rather than a replacement.
 *
 * SCHEDULING — read before changing this.
 *
 * The timing is computed from the authored config at mount and driven by
 * timers. It deliberately does NOT wait on Motion's onAnimationComplete.
 *
 * An earlier version gated part 2 behind part 1's completion callback, and that
 * is a trap: when the callback does not arrive — a cancelled animation, a
 * remount, a zero-duration reduced-motion variant, an in-app webview with
 * unusual WAAPI behaviour — part 2 never renders. The failure is silent, and
 * what goes missing is "một năm thật hạnh phúc.", the last line of the card and
 * the whole reason it exists. There is no acceptable probability for that.
 *
 * So the authored schedule is the source of truth and the animation callbacks
 * are a fast path: whichever arrives first wins, and each stage fires exactly
 * once. This is the rare case where a timer is the correct mechanism rather
 * than a smell — it is reproducing an authored dramatic beat, not synchronising
 * two animations.
 */
export function FinaleMessage({ parts, profile, onStage, onDone }: FinaleMessageProps): ReactElement {
  const [first, second] = parts;
  const [secondShown, setSecondShown] = useState(false);

  // Latest callbacks, so timers never act on stale props.
  const stageRef = useRef(onStage);
  const doneRef = useRef(onDone);
  useEffect(() => {
    stageRef.current = onStage;
    doneRef.current = onDone;
  }, [onStage, onDone]);

  // Each stage fires at most once, whether it was the timer or the animation.
  const fired = useRef({ stage1: false, stage2: false, done: false });
  const markStage1 = (): void => {
    if (fired.current.stage1) return;
    fired.current.stage1 = true;
    stageRef.current(1);
  };
  const markStage2 = (): void => {
    if (fired.current.stage2) return;
    fired.current.stage2 = true;
    setSecondShown(true);
    stageRef.current(2);
  };
  const markDone = (): void => {
    if (fired.current.done) return;
    fired.current.done = true;
    doneRef.current();
  };

  const schedule = useMemo(() => {
    const firstEnds = first.delay + effectiveDuration(first, profile);
    const secondStarts = firstEnds + second.delay;
    const secondEnds = secondStarts + effectiveDuration(second, profile);
    return { firstEnds, secondStarts, secondEnds };
  }, [first, second, profile]);

  useEffect(() => {
    const timers = [
      window.setTimeout(markStage1, schedule.firstEnds * 1000),
      window.setTimeout(markStage2, schedule.secondStarts * 1000),
      // A little margin so a healthy animation callback normally wins the race.
      window.setTimeout(markDone, (schedule.secondEnds + 0.2) * 1000),
    ];
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule]);

  // The beat before part 2 is applied by the schedule above, so zero the part's
  // own delay or MessageOverlay would wait a second time.
  const secondPart = useMemo<TextPart>(() => ({ ...second, delay: 0 }), [second]);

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
      <MessageOverlay
        part={first}
        identity="finale-1"
        anchor="centre"
        profile={profile}
        exit="fadeOut"
        layout="inline"
        onRevealed={markStage1}
      />
      {secondShown ? (
        <MessageOverlay
          part={secondPart}
          identity="finale-2"
          anchor="centre"
          profile={profile}
          exit="fadeOut"
          layout="inline"
          onRevealed={markDone}
        />
      ) : null}
    </div>
  );
}
