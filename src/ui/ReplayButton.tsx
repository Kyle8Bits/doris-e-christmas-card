import type { ReactElement } from 'react';
import { controlBase, stopPointer, useControlFocus } from './controls';

export interface ReplayButtonProps {
  onReplay: () => void;
}

/** Bottom-centre replay control, sitting above the tap hint. */
export function ReplayButton({ onReplay }: ReplayButtonProps): ReactElement {
  const { focusProps, focusStyle } = useControlFocus();

  return (
    <button
      type="button"
      aria-label="Xem lại"
      onClick={onReplay}
      // Stops pointer events from being treated as a scene advance. See controls.ts.
      onPointerDown={stopPointer}
      onPointerUp={stopPointer}
      {...focusProps}
      style={{
        ...controlBase,
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 3rem)',
        ...focusStyle,
      }}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
        <path d="M19.5 4.5v3.5H16" />
      </svg>
    </button>
  );
}
