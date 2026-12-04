import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const noop = (): void => {};

/**
 * Calls `onResize` with the observed element's content size whenever it changes.
 *
 * Observes the element with a ResizeObserver rather than listening to
 * `window.resize`: on iOS Safari the window fires resize storms while the
 * address bar collapses and expands, whereas observing the container only
 * reports the size the canvas actually needs.
 */
export function useCanvasResize(
  ref: RefObject<HTMLElement | null>,
  onResize: (w: number, h: number) => void,
): void {
  // Keep the latest callback in a ref so an inline function passed by the
  // caller does not tear down and rebuild the observer on every render.
  const onResizeRef = useRef(onResize);

  useEffect(() => {
    onResizeRef.current = onResize;
  }, [onResize]);

  useEffect(() => {
    const el = ref.current;
    // jsdom and some older engines have no ResizeObserver; do nothing there.
    if (!el || typeof ResizeObserver === 'undefined') return noop;

    const observer = new ResizeObserver((entries) => {
      const entry = entries.at(-1);
      if (!entry) return;
      const { width, height } = entry.contentRect;
      onResizeRef.current(width, height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
}
