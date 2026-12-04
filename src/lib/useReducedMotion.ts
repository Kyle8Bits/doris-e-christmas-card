import { useEffect, useState } from 'react';
import type { MotionProfile } from '../config/types';

const QUERY = '(prefers-reduced-motion: reduce)';

const noop = (): void => {};

/** Returns the live media query, or null when it cannot be read (SSR, or a
 *  browser where matchMedia throws). Null means "treat as full motion". */
function getQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  try {
    return window.matchMedia(QUERY);
  } catch {
    return null;
  }
}

function readProfile(): MotionProfile {
  const mql = getQuery();
  return mql?.matches ? 'reduced' : 'full';
}

/**
 * Tracks `prefers-reduced-motion` live. The plan requires that a preference
 * changed mid-session is honoured without a reload, so this subscribes to
 * changes rather than reading the value once.
 *
 * Older iOS Safari only exposes the deprecated `addListener`, so it is used
 * as a fallback when `addEventListener` is absent.
 */
export function useReducedMotion(): MotionProfile {
  const [profile, setProfile] = useState<MotionProfile>(readProfile);

  useEffect(() => {
    const mql = getQuery();
    if (!mql) return noop;

    const onChange = (): void => setProfile(mql.matches ? 'reduced' : 'full');
    // The preference may have changed between render and subscription.
    onChange();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }

    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  return profile;
}
