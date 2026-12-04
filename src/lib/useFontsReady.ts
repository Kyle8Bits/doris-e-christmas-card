import { useEffect, useState } from 'react';

/**
 * Resolves once the web fonts have loaded, or after a hard cap, whichever
 * comes first.
 *
 * Why this exists: the messages are set in Lora with `font-display: swap`, so
 * the first paint can land in the fallback serif and then re-render in Lora.
 * The metric-matched 'Lora Fallback' face (see index.css) makes that swap
 * occupy the same line box, so it does not reflow — but the glyph shapes still
 * change, and on a card whose entire content is one centred sentence, watching
 * the sentence change typeface mid-reveal is the one typographic failure a
 * reader would actually notice.
 *
 * So the reveal waits. The cap is what makes the wait safe: if the font is slow
 * or never arrives, the story must not be held hostage to it, so after
 * `capMs` the reveal proceeds in the fallback. The cap is never the normal
 * path — Lora 400 is preloaded and 21 KB, so in practice this has already
 * settled before the first message is scheduled, and the authored delay (the
 * shortest is 0.95 s) absorbs the rest.
 */
const DEFAULT_CAP_MS = 1200;

/** Resolved once, at module scope, so every overlay shares one wait rather
 *  than each starting its own timer on mount. */
let settled = false;
let pending: Promise<void> | null = null;

function fontSet(): FontFaceSet | null {
  if (typeof document === 'undefined') return null;
  const set = (document as Document & { fonts?: FontFaceSet }).fonts;
  return set && typeof set.ready?.then === 'function' ? set : null;
}

function wait(capMs: number): Promise<void> {
  if (pending) return pending;

  const set = fontSet();
  // No Font Loading API (older webviews, test environments): there is nothing
  // to wait for, and blocking the story on a capability the browser lacks
  // would be strictly worse than rendering immediately.
  if (!set || set.status === 'loaded') {
    settled = true;
    pending = Promise.resolve();
    return pending;
  }

  pending = new Promise<void>((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, capMs);
    set.ready.then(
      () => {
        window.clearTimeout(timer);
        finish();
      },
      () => {
        window.clearTimeout(timer);
        finish();
      },
    );
  });
  return pending;
}

/**
 * True once the fonts have loaded or the cap has elapsed. Starts true whenever
 * the wait has already settled, so a message mounting later in the story never
 * flickers through a gate that is long since open.
 */
export function useFontsReady(capMs: number = DEFAULT_CAP_MS): boolean {
  const [ready, setReady] = useState(settled);

  useEffect(() => {
    if (ready) return;
    let live = true;
    void wait(capMs).then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [ready, capMs]);

  return ready;
}
