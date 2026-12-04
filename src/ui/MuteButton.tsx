import type { ReactElement } from 'react';
import { controlBase, stopPointer, useControlFocus } from './controls';

export interface MuteButtonProps {
  muted: boolean;
  onToggle: () => void;
  /** False only once loading the track has permanently failed, in which case
   *  the control is hidden rather than left dead. */
  available: boolean;
}

/** Bottom-right speaker toggle. Renders nothing once audio has failed to load. */
export function MuteButton({ muted, onToggle, available }: MuteButtonProps): ReactElement | null {
  const { focusProps, focusStyle } = useControlFocus();
  if (!available) return null;

  return (
    <button
      type="button"
      aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
      onClick={onToggle}
      // Stops pointer events from being treated as a scene advance. See controls.ts.
      onPointerDown={stopPointer}
      onPointerUp={stopPointer}
      {...focusProps}
      style={{
        ...controlBase,
        right: 'calc(env(safe-area-inset-right, 0px) + 0.75rem)',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.5rem)',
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
        <path d="M4 9.5h3.2L12 5.8v12.4L7.2 14.5H4z" />
        {muted ? (
          <path d="M16 9.5l5 5M21 9.5l-5 5" />
        ) : (
          <>
            <path d="M15.5 9a4 4 0 0 1 0 6" />
            <path d="M18.2 6.5a7.5 7.5 0 0 1 0 11" />
          </>
        )}
      </svg>
    </button>
  );
}
