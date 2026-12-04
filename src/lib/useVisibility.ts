import { useEffect, useState } from 'react';

const noop = (): void => {};

function isVisible(): boolean {
  // No document (SSR) has no visibility to report; assume visible so nothing is paused.
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

/**
 * True while the page is visible (`document.visibilityState === 'visible'`).
 *
 * The render loop is paused while hidden so a backgrounded tab does not burn
 * battery. The camera timelines advance on accumulated frame delta, so while
 * paused they simply stop advancing rather than jumping forward on return.
 */
export function useVisibility(): boolean {
  const [visible, setVisible] = useState<boolean>(isVisible);

  useEffect(() => {
    if (typeof document === 'undefined') return noop;

    const onChange = (): void => setVisible(isVisible());
    document.addEventListener('visibilitychange', onChange);
    // Catch any change that happened between render and subscription.
    onChange();
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  return visible;
}
