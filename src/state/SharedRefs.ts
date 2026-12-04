import type { ExperienceEvent } from './machine';
import { createTransitionGate, type TransitionGate } from './TransitionGate';
import type { MotionProfile, QualityTier, SceneConfig, SceneIndex } from '../config/types';

/**
 * Imperative handle to the camera rig. Installed by CameraRig once the canvas
 * exists; null in the 2D fallback.
 */
export interface CameraDirectorHandle {
  playIntro(scene: SceneConfig, profile: MotionProfile): void;
  transitionTo(to: SceneConfig, from: SceneConfig, profile: MotionProfile): void;
  startAmbient(scene: SceneConfig, profile: MotionProfile): void;
  reset(scene: SceneConfig): void;
  kill(): void;
}

/** Imperative handle to the environment. Installed by EnvironmentOrchestrator; null in the 2D fallback. */
export interface EnvironmentHandle {
  schedule(scene: SceneConfig, profile: MotionProfile): void;
  reset(): void;
  /** True while the current scene's authored events are still playing, up to
   *  the gate deadline. The transition gate is driven by the orchestrator
   *  reporting in rather than by polling this; it is here for diagnostics. */
  isBusy(): boolean;
}

export interface SharedRefs {
  /** Decides when a transition is done, when both the camera and the
   *  environment have a say. Created with the refs and never replaced, so the
   *  camera rig and the orchestrator can both hold it. */
  readonly transitionGate: TransitionGate;
  /** Installed by CameraRig once the canvas exists. Null in the 2D fallback. */
  cameraDirector: CameraDirectorHandle | null;
  /** Installed by EnvironmentOrchestrator. Null in the 2D fallback. */
  environment: EnvironmentHandle | null;
  /** Seconds since the experience started. Advanced by one useFrame. */
  envClock: number;
  /** Current tier, readable from inside useFrame without a re-render. */
  tier: QualityTier;
  /** Highest scene index whose geometry is built. */
  readyThrough: SceneIndex;
  /** Per-lantern illumination, 0..1. Written by the environment layer, read
   *  inside useFrame by the instanced lanterns, so the sequential light-up in
   *  scenes 03 and 05 never passes through React state. Null until the world
   *  mounts, and null in the 2D fallback. */
  lanternLit: { current: Float32Array } | null;
  /** Per-window illumination, same contract. */
  windowLit: { current: Float32Array } | null;
  /** Big tree light-up progress, 0..1, base to crown. A light at height
   *  fraction h is lit once this passes h, which is what makes scene 06's
   *  illumination sweep up the tree instead of snapping on. */
  treeLights: { current: number } | null;
  /** Tree star ignition, 0..1. Scales the star, its halo and its streaks. */
  starLit: { current: number } | null;
  /** Chimney smoke rate, 0..1. At 0 the puffs are scaled away entirely. */
  smokeRate: { current: number } | null;
}

/**
 * The mutable, non-React side of the app. Everything that changes per frame
 * lives here, never in React state, so no animation causes a re-render.
 *
 * This object is created once per provider and never replaced. Components
 * mutate its fields directly (for example, the camera rig assigns
 * `cameraDirector` on mount and clears it on unmount). Reading it inside
 * `useFrame` is deliberately not reactive: a frame loop should observe the
 * current value without subscribing to it, and React state is only ever
 * mirrored into these fields by the provider's effects.
 */
export function createSharedRefs(emit: (event: ExperienceEvent) => void): SharedRefs {
  return {
    transitionGate: createTransitionGate(emit),
    cameraDirector: null,
    environment: null,
    envClock: 0,
    tier: 'balanced',
    readyThrough: 0,
    lanternLit: null,
    windowLit: null,
    treeLights: null,
    starLit: null,
    smokeRate: null,
  };
}

/* ─────────── completion bus ───────────
 * Lets the imperative layer notify React (for example, "timeline finished")
 * without either side importing the other. The provider subscribes once and
 * feeds every event into the reducer. */

export type CompletionListener = (event: ExperienceEvent) => void;

export interface CompletionBus {
  emit(event: ExperienceEvent): void;
  subscribe(fn: CompletionListener): () => void;
}

export function createCompletionBus(): CompletionBus {
  const listeners = new Set<CompletionListener>();

  return {
    emit(event: ExperienceEvent): void {
      // Iterate a copy so a listener that unsubscribes during emit cannot
      // corrupt this iteration.
      for (const listener of [...listeners]) {
        listener(event);
      }
    },
    subscribe(fn: CompletionListener): () => void {
      // Wrap each subscription so the same function subscribed twice gets two
      // distinct entries, and each unsubscribe removes only its own entry.
      const entry: CompletionListener = (event) => fn(event);
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
  };
}
