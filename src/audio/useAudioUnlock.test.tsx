// @vitest-environment happy-dom
//
// The music can only start on a user gesture, so which gestures count is the
// whole of the question "why is it still silent?".
//
// Before this hook the unlock was wired to the handler that advances the story,
// and that handler is not reached by every touch: the tap layer is enabled only
// in `IDLE`, so a tap during scene 00's 4.5 s entrance was discarded, and the
// controls layer stops propagation, so reaching for the speaker button was
// discarded too. Both are the *first* thing a real person does after scanning a
// printed code, and both left the card silent until they tapped again.

import { describe, it, expect, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useAudioUnlock } from './useAudioUnlock';

function Harness({ unlock }: { unlock: () => void }) {
  useAudioUnlock(unlock);
  // A child that swallows events in the bubble phase, the way MuteButton and
  // ReplayButton do, so the capture-phase listener is genuinely exercised.
  return (
    <button data-testid="control" onPointerDown={(e) => e.stopPropagation()}>
      mute
    </button>
  );
}

const down = (target: EventTarget): void => {
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
};

describe('useAudioUnlock', () => {
  it('unlocks on a touch that advances nothing', () => {
    const unlock = vi.fn();
    render(<Harness unlock={unlock} />);

    // Nobody has tapped the story forward; this is just a finger on the screen
    // during the opening, which used to be thrown away.
    down(document.body);
    expect(unlock).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('unlocks from a control that stops propagation', () => {
    const unlock = vi.fn();
    const { getByTestId } = render(<Harness unlock={unlock} />);

    down(getByTestId('control'));
    expect(unlock).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('unlocks on a key press, for the desktop frame', () => {
    const unlock = vi.fn();
    render(<Harness unlock={unlock} />);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(unlock).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('asks only once, however many times the screen is touched', () => {
    const unlock = vi.fn();
    render(<Harness unlock={unlock} />);

    down(document.body);
    down(document.body);
    down(document.body);
    expect(unlock).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('detaches on unmount, so a gesture afterwards reaches nothing', () => {
    const unlock = vi.fn();
    render(<Harness unlock={unlock} />);
    cleanup();

    down(document.body);
    expect(unlock).not.toHaveBeenCalled();
  });
});
