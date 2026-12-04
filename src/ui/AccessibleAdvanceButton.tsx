import { type CSSProperties, type ReactElement } from 'react';
import { stopPointer } from './controls';

export interface AccessibleAdvanceButtonProps {
  enabled: boolean;
  onAdvance: () => void;
}

/**
 * The advance control for assistive technology and for keyboard users.
 *
 * The full-viewport tap layer is `aria-hidden` and reacts to raw pointer
 * events, so a screen-reader user has nothing to focus and no way to discover
 * that the card advances at all — they would hear "Chào bạn," and then reach
 * the end of the document. This button is that missing affordance: a real
 * `<button>`, in the tab order, labelled in Vietnamese, that dispatches the
 * same ADVANCE as a tap.
 *
 * It is visually hidden rather than absent. The usual `display: none` and
 * `visibility: hidden` both remove an element from the accessibility tree and
 * from the tab order, which would defeat the point; the clip-rect technique
 * below keeps it focusable and announced while occupying no visible space. It
 * does become visible when focused, so a sighted keyboard user can see what
 * they have landed on.
 *
 * It stays mounted and goes `disabled` at the finale rather than unmounting,
 * so focus is never silently destroyed under the user mid-story.
 */
const HIDDEN: CSSProperties = {
  position: 'fixed',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  border: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
};

const FOCUSED: CSSProperties = {
  position: 'fixed',
  zIndex: 4,
  left: '50%',
  transform: 'translateX(-50%)',
  bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)',
  width: 'auto',
  height: 'auto',
  minHeight: 44,
  margin: 0,
  padding: '0.5rem 1.25rem',
  clip: 'auto',
  clipPath: 'none',
  overflow: 'visible',
  borderRadius: 999,
  border: '2px solid #E8C580',
  background: 'rgba(8,21,37,0.82)',
  color: '#F6F1E7',
  fontFamily: 'var(--font-chrome)',
  fontSize: '0.875rem',
  letterSpacing: '0.04em',
  cursor: 'pointer',
};

export function AccessibleAdvanceButton({
  enabled,
  onAdvance,
}: AccessibleAdvanceButtonProps): ReactElement {
  return (
    <button
      type="button"
      data-advance-button=""
      aria-label="Tiếp tục"
      disabled={!enabled}
      onClick={onAdvance}
      // A tap on this button must not also reach the tap layer underneath, or
      // one press would advance twice.
      onPointerDown={stopPointer}
      onPointerUp={stopPointer}
      style={HIDDEN}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) {
          Object.assign(event.currentTarget.style, FOCUSED);
        }
      }}
      onBlur={(event) => {
        event.currentTarget.removeAttribute('style');
        Object.assign(event.currentTarget.style, HIDDEN);
      }}
    >
      Tiếp tục
    </button>
  );
}
