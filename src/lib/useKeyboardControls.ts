import { useEffect } from 'react';

export interface KeyboardControls {
  /** Called for Space, Enter and ArrowRight. */
  onAdvance: () => void;
  /** Called for R. */
  onReplay: () => void;
  advanceEnabled: boolean;
  replayEnabled: boolean;
}

const ADVANCE_KEYS = new Set([' ', 'Spacebar', 'Enter', 'ArrowRight']);

/**
 * Keyboard progression, for desktop visitors and for anyone who cannot tap.
 *
 * Two details matter more than they look:
 *
 * `event.repeat` is ignored. Holding Space would otherwise emit a key event
 * every few tens of milliseconds; the state machine's TRANSITIONING guard
 * already makes that harmless, but it would also keep re-unlocking audio and
 * re-rendering the ripple, so it is dropped at the source.
 *
 * Events whose target is already a button are left alone. A focused
 * `<button>` natively fires `click` on Space and Enter, so handling them here
 * as well would advance twice from one press — and the one button most likely
 * to be focused is the accessible advance control itself.
 */
export function useKeyboardControls({
  onAdvance,
  onReplay,
  advanceEnabled,
  replayEnabled,
}: KeyboardControls): void {
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const onButton = target?.tagName === 'BUTTON';

      if (ADVANCE_KEYS.has(event.key)) {
        if (onButton) return;
        // Space scrolls by default. There is nothing to scroll here, but the
        // default would still fight the no-scroll lockdown on some browsers.
        event.preventDefault();
        if (advanceEnabled) onAdvance();
        return;
      }

      if (event.key === 'r' || event.key === 'R') {
        if (replayEnabled) onReplay();
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onAdvance, onReplay, advanceEnabled, replayEnabled]);
}
