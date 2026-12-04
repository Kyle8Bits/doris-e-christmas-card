import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { FPS_FLOOR, QUALITY, nextTierDown } from '../config/quality';
import { useExperience } from '../state/useExperience';
import { FrameMonitor } from './FrameMonitor';

/**
 * Adaptive quality. Watches the frame rate and drops a tier when the device
 * cannot sustain the current one.
 *
 * FOUR RULES, each of which exists because the obvious alternative is worse.
 *
 * It only ever downgrades. Oscillating quality is far more noticeable, and far
 * more unpleasant, than a consistently lower tier: a device sitting on the
 * boundary would otherwise spend the whole card stepping up and down, and every
 * step is a visible change in snow density and sharpness. Within one session,
 * quality is a ratchet.
 *
 * It downgrades one step at a time, and never within 4 s of the last change.
 * The new tier has to be given a fair chance to be judged on its own frames,
 * which is also why the monitor is reset after each change.
 *
 * It never downgrades mid-transition. A tier change re-renders the particle
 * systems and the device pixel ratio, which is a hitch; landing that hitch in
 * the middle of a camera move is exactly the moment it is most visible. A
 * breach detected during a transition is remembered and applied at the next
 * IDLE instead.
 *
 * It never falls back to 2D for performance. Below the lowest tier the
 * experience stays in 3D and simply runs slowly, because swapping renderers
 * mid-story would be far more jarring than a slow but complete journey. The 2D
 * path is for capability failures, not for frame rate.
 *
 * Renders nothing.
 */

/** How long a breach must persist before it counts. */
const BREACH_SECONDS = 3;

/** Minimum gap between tier changes. */
const COOLDOWN_SECONDS = 4;

/** How often the median is evaluated. Computing it every frame would be waste;
 *  the window is 1.5 s wide, so a faster check tells you nothing new. */
const CHECK_INTERVAL = 0.5;

export function QualityManager(): ReactElement | null {
  const { state, dispatch, refs } = useExperience();
  const setDpr = useThree((s) => s.setDpr);
  const monitor = useMemo(() => new FrameMonitor(90), []);

  const clock = useRef({ sinceCheck: 0, breach: 0, sinceChange: COOLDOWN_SECONDS });
  /** Set when a sustained breach is seen at a moment it cannot be acted on. */
  const pending = useRef(false);

  /* The device pixel ratio is the single biggest fill-rate lever, and it is the
   * one thing a tier change must apply imperatively: R3F's `dpr` prop is read
   * at Canvas creation, so changing the tier alone would leave the renderer at
   * its original resolution. Fragment cost scales with the square of this. */
  useEffect(() => {
    setDpr(Math.min(window.devicePixelRatio || 1, QUALITY[state.tier].maxDpr));
    monitor.reset();
    clock.current.breach = 0;
    clock.current.sinceChange = 0;
  }, [setDpr, state.tier, monitor]);

  // Mirrored into refs so the frame loop can read them without subscribing.
  const status = state.status;
  const tier = state.tier;

  useFrame((_, dt) => {
    monitor.sample(dt);

    const c = clock.current;
    c.sinceChange += dt;
    c.sinceCheck += dt;
    if (c.sinceCheck < CHECK_INTERVAL) return;
    c.sinceCheck = 0;

    const fps = monitor.medianFps();
    if (fps === null) return;

    if (fps < FPS_FLOOR[tier]) {
      c.breach += CHECK_INTERVAL;
    } else {
      // A single good half-second clears the breach. Being generous here is
      // deliberate: the cost of a false downgrade is permanent for the session,
      // and the cost of a late one is a few more slow seconds.
      c.breach = 0;
    }

    const sustained = c.breach >= BREACH_SECONDS;
    if (!sustained && !pending.current) return;
    if (sustained) pending.current = true;

    const next = nextTierDown(tier);
    if (next === tier) {
      // Already at the floor. Stop accumulating so the check goes quiet.
      pending.current = false;
      c.breach = 0;
      return;
    }
    if (c.sinceChange < COOLDOWN_SECONDS) return;
    // Quality changes land between scenes, never during one.
    if (status !== 'IDLE' && status !== 'COMPLETED') return;

    pending.current = false;
    c.breach = 0;
    c.sinceChange = 0;
    refs.tier = next;
    dispatch({ type: 'SET_TIER', tier: next });

    if (import.meta.env.DEV) {
      console.warn(
        `[quality] ${tier} -> ${next}: median ${fps.toFixed(1)} fps below floor ${FPS_FLOOR[tier]}`,
      );
    }
  });

  /* Dev-only: expose the monitor so a device measurement can be read off the
   * console instead of being inferred from a trace. The Phase 0 gate is still
   * open on mid-range Android, and this is how that number gets collected. */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as typeof window & { __frames?: () => unknown };
    w.__frames = () => ({
      tier,
      medianFps: monitor.medianFps(),
      worstFps: monitor.worstFps(),
      medianMs: monitor.medianMs(),
      dpr: Math.min(window.devicePixelRatio || 1, QUALITY[tier].maxDpr),
    });
    return () => {
      delete w.__frames;
    };
  }, [monitor, tier]);

  return null;
}
