import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { motion } from 'motion/react';

export interface TapLayerProps {
  onAdvance: () => void;
  enabled: boolean;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

const RIPPLE_SIZE = 88;
const RIPPLE_DURATION = 0.45;

function Ripple({ x, y, onDone }: { x: number; y: number; onDone: () => void }): ReactElement {
  return (
    <motion.span
      aria-hidden="true"
      initial={{ x: '-50%', y: '-50%', scale: 0.2, opacity: 0.55 }}
      animate={{ scale: 1, opacity: 0 }}
      transition={{ duration: RIPPLE_DURATION, ease: 'easeOut' }}
      onAnimationComplete={onDone}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: RIPPLE_SIZE,
        height: RIPPLE_SIZE,
        borderRadius: '50%',
        pointerEvents: 'none',
        background:
          'radial-gradient(circle, rgba(232,197,128,0.55) 0%, rgba(232,197,128,0.15) 55%, rgba(232,197,128,0) 70%)',
      }}
    />
  );
}

/**
 * Full-viewport tap target that sits beneath the controls layer. The scene
 * advances on pointer up, not click, which avoids the mobile tap delay.
 */
export function TapLayer({ onAdvance, enabled }: TapLayerProps): ReactElement {
  const [ripples, setRipples] = useState<readonly Ripple[]>([]);
  const activePointer = useRef<number | null>(null);
  const nextRippleId = useRef(0);

  const removeRipple = (id: number): void => {
    setRipples((prev) => prev.filter((ripple) => ripple.id !== id));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // Only the first pointer of a gesture counts. Ignore a second finger.
    if (activePointer.current !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    activePointer.current = event.pointerId;
    // Capture so the release arrives here even if the pointer drifts off the layer.
    event.currentTarget.setPointerCapture?.(event.pointerId);

    // Feedback shows whether or not the tap will be accepted, so the UI never feels dead.
    const id = nextRippleId.current++;
    setRipples((prev) => [...prev, { id, x: event.clientX, y: event.clientY }]);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    if (enabled) onAdvance();
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
  };

  return (
    <div
      // Stable hook for the acceptance tests, which must be able to tap the
      // experience the way a finger does. Selecting by aria-hidden alone is
      // ambiguous: the snowfall and the progress dots are aria-hidden too.
      data-tap-layer=""
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1,
        background: 'transparent',
        touchAction: 'manipulation',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {ripples.map((ripple) => (
        <Ripple
          key={ripple.id}
          x={ripple.x}
          y={ripple.y}
          onDone={() => removeRipple(ripple.id)}
        />
      ))}
    </div>
  );
}
