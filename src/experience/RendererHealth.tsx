import { useEffect, useRef, type ReactElement } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useExperience } from '../state/useExperience';

/**
 * Keeps the experience alive across a lost WebGL context, and routes to the 2D
 * card when it cannot be recovered.
 *
 * This is not defensive programming for its own sake. iOS Safari discards WebGL
 * contexts aggressively under memory pressure, and a large share of this card's
 * audience will open it from inside a messaging app's webview, where memory
 * limits are tighter still. A dropped context with no handling leaves a frozen
 * black rectangle, which for a stranger holding a phone is indistinguishable
 * from a broken link.
 *
 * WHAT RECOVERY ACTUALLY REQUIRES, which is less than it looks. Losing the
 * context destroys GPU resources, not the scene graph: every geometry,
 * material and camera is still a live JavaScript object, and three re-uploads
 * buffers on the next draw. So recovery is a state-machine round trip —
 * WEBGL_LOST to RECOVERING, RESTORED back to LOADING, then ASSETS_READY — and
 * the camera does not even need re-seating, because its pose was never on the
 * GPU. The machine preserves sceneIndex through that round trip, so the story
 * resumes at the scene the recipient was reading rather than restarting.
 *
 * `preventDefault` on the lost event is the load-bearing line. Without it the
 * browser never fires `webglcontextrestored` at all, and the only possible
 * outcome is the fallback.
 *
 * Renders nothing.
 */

/** How long to wait for a restore before giving up and showing the 2D card. */
const RESTORE_WATCHDOG_MS = 4000;

/** Grace period before the renderer is expected to have drawn anything. */
const DRAW_PROBE_SECONDS = 3;

export function RendererHealth(): ReactElement | null {
  const gl = useThree((s) => s.gl);
  const { state, dispatch } = useExperience();
  const status = state.status;

  useEffect(() => {
    const canvas = gl.domElement;
    let watchdog: number | null = null;

    const onLost = (event: Event): void => {
      // Without this the context is gone for good: the browser only attempts a
      // restore when the default is prevented.
      event.preventDefault();
      dispatch({ type: 'WEBGL_LOST' });

      if (watchdog !== null) window.clearTimeout(watchdog);
      watchdog = window.setTimeout(() => {
        watchdog = null;
        dispatch({
          type: 'FATAL',
          error: { code: 'CONTEXT_LOST', message: 'WebGL context was not restored in time' },
        });
      }, RESTORE_WATCHDOG_MS);
    };

    const onRestored = (): void => {
      if (watchdog !== null) {
        window.clearTimeout(watchdog);
        watchdog = null;
      }
      dispatch({ type: 'RESTORED' });
    };

    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (watchdog !== null) window.clearTimeout(watchdog);
    };
  }, [gl, dispatch]);

  /* A renderer that reports success and then draws nothing.
   *
   * The cheapest real detection would be a one-pixel readPixels after the
   * warm-up frame, but that is not available here: with
   * preserveDrawingBuffer false — which it must be, because preserving the
   * buffer costs every frame — the drawing buffer is undefined after
   * compositing, so a read would be testing nothing.
   *
   * What is free is the renderer's own draw accounting. Zero triangles after
   * three seconds of a world containing roughly 60,000 of them means nothing
   * reached the GPU: a bad bounding sphere culling everything, a shader that
   * failed to compile, a scene graph that never mounted. It does not catch a
   * driver that accepts every draw and shows black, so it warns in development
   * rather than routing to the fallback — a heuristic should not be able to
   * take the 3D path away from a device that is working. */
  const probe = useRef({ elapsed: 0, done: false });
  useFrame((_, dt) => {
    const p = probe.current;
    if (p.done) return;
    p.elapsed += dt;
    if (p.elapsed < DRAW_PROBE_SECONDS) return;
    p.done = true;
    if (import.meta.env.DEV && gl.info.render.triangles === 0) {
      console.error(
        '[renderer] drew 0 triangles after %ss. Nothing is reaching the GPU.',
        DRAW_PROBE_SECONDS,
      );
    }
  });

  /* Re-arm the probe after a recovery, so a restored context is checked too. */
  useEffect(() => {
    if (status === 'RECOVERING') probe.current = { elapsed: 0, done: false };
  }, [status]);

  return null;
}
