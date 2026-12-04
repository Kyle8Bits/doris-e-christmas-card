import { useEffect } from 'react';

/**
 * Starts the track on the listener's first gesture, whatever that gesture was.
 *
 * Mobile browsers refuse to play audible sound until a user gesture, and this
 * card deliberately opens without one — scene 00 plays itself and waits. So the
 * first gesture is the earliest moment the music can legally start, and the
 * whole point of this hook is that *every* gesture counts toward it, not only
 * the tap that advances the story.
 *
 * That distinction is not theoretical. The tap layer is enabled only in `IDLE`,
 * so a tap during scene 00's entrance was discarded outright and the listener
 * had to tap a second time before hearing anything — and an impatient first tap
 * is exactly what someone does after scanning a printed code. The controls layer
 * stops propagation as well, so reaching for the speaker button did not count
 * either.
 *
 * A capture-phase listener on the window sees all of them before anything can
 * swallow the event, and it runs inside the gesture task, which is what the
 * autoplay policy actually requires. It cannot be an effect fired afterwards.
 */
export function useAudioUnlock(unlock: () => void): void {
  useEffect(() => {
    // touchstart is for in-app webviews (Zalo, Facebook) old enough to lack
    // Pointer Events — the stated compatibility risk for a QR-scanned link.
    // Everywhere else pointerdown wins the race and the caller's own guard
    // makes the second call a no-op.
    const types = ['pointerdown', 'touchstart', 'keydown'] as const;

    const detach = (): void => {
      for (const type of types) window.removeEventListener(type, onGesture, true);
    };

    function onGesture(): void {
      unlock();
      // One gesture is all the policy needs; staying attached would keep
      // re-entering the controller on every subsequent touch for nothing.
      detach();
    }

    for (const type of types) {
      window.addEventListener(type, onGesture, { capture: true, passive: true });
    }
    return detach;
  }, [unlock]);
}
