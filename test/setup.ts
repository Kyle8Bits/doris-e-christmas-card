/**
 * Swallows one specific unhandled rejection, and only that one.
 *
 * Motion drives the message reveals through the Web Animations API. When a
 * component unmounts mid-animation — which `root.unmount()` at the end of every
 * component test does, and which `AnimatePresence` does on each scene change —
 * Motion calls `Animation.cancel()`. Per spec that rejects the animation's
 * `finished` promise with an `AbortError`, and in a real browser Motion has a
 * handler attached for it. Under happy-dom it arrives unhandled, so the 2D
 * fallback suite alone produced 274 of them: enough noise to bury a real
 * failure in a CI log, which is the actual cost.
 *
 * The filter is narrow on purpose. `dangerouslyIgnoreUnhandledErrors` would fix
 * the log and also hide the next genuine unhandled rejection, which is the one
 * thing an unhandled rejection is good for. This matches on the error's own
 * name and message and rethrows everything else.
 */

const isAnimationAbort = (reason: unknown): boolean => {
  if (typeof reason !== 'object' || reason === null) return false;
  const err = reason as { name?: unknown; message?: unknown };
  return err.name === 'AbortError' && typeof err.message === 'string'
    ? /animation was canceled/i.test(err.message)
    : false;
};

process.on('unhandledRejection', (reason: unknown) => {
  if (isAnimationAbort(reason)) return;
  throw reason;
});
