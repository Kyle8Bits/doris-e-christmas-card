// Shared styling and pointer handling for the small floating controls
// (mute, replay). Kept here so both buttons behave identically.

import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

const CONTROL_RESTING_OPACITY = 0.5;
const CONTROL_FOCUS_OUTLINE = 'var(--color-gold, #E8C580)';

/** Minimum 44x44 px hit area; positioning (right/bottom/left) is added per control. */
export const controlBase: CSSProperties = {
  position: 'fixed',
  zIndex: 3,
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 0,
  margin: 0,
  border: 'none',
  borderRadius: 999,
  background: 'transparent',
  color: '#F6F1E7',
  cursor: 'pointer',
  touchAction: 'manipulation',
  userSelect: 'none',
  WebkitTapHighlightColor: 'transparent',
};

/**
 * Pointer events on a control must not reach the scene advance. Tapping a
 * control stops propagation of both pointer-down and pointer-up so the tap
 * never also advances the scene. This is an explicit acceptance criterion.
 */
export function stopPointer(event: ReactPointerEvent<HTMLElement>): void {
  event.stopPropagation();
}

/**
 * Focus handling: full opacity while focused, and a 2px gold outline only for
 * keyboard-style focus (:focus-visible), so a mouse click does not leave a ring.
 */
export function useControlFocus(): {
  focusProps: { onFocus: (event: { currentTarget: HTMLElement }) => void; onBlur: () => void };
  focusStyle: CSSProperties;
} {
  const [focused, setFocused] = useState(false);
  const [ring, setRing] = useState(false);

  return {
    focusProps: {
      onFocus: (event) => {
        setFocused(true);
        setRing(event.currentTarget.matches(':focus-visible'));
      },
      onBlur: () => {
        setFocused(false);
        setRing(false);
      },
    },
    focusStyle: {
      opacity: focused ? 1 : CONTROL_RESTING_OPACITY,
      outline: ring ? `2px solid ${CONTROL_FOCUS_OUTLINE}` : 'none',
      outlineOffset: 2,
    },
  };
}
