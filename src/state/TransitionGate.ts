import type { SceneIndex } from '../config/types';
import type { ExperienceEvent } from './machine';

/**
 * Decides when a transition is finished, when more than one layer has a say.
 *
 * Most scenes settle the moment the camera timeline ends — `completion.kind` is
 * `'cameraTimeline'` and the camera is the only contributor. Four scenes are
 * authored as `'cameraTimelineAndEvents'`, because the environment beat is the
 * point of the scene and a tap landing early would skip it: scene 03's lanterns
 * lighting back down the travelled path, scene 04's shooting star, scene 06's
 * tree filling with light, scene 07's three fireworks.
 *
 * Before this existed, the camera emitted `TIMELINE_DONE` straight to the bus
 * and `completion` was authored but never read, so every scene settled on the
 * camera alone.
 *
 * TWO PROPERTIES THIS MUST HAVE, and the reasons are not symmetric.
 *
 * It must never emit twice. A second `TIMELINE_DONE` for the same scene would
 * be rejected by the reducer's stale-callback guard, but relying on that would
 * mean the invariant lives somewhere else, so it is enforced here.
 *
 * It must never fail to emit. A gate that waits forever for a contributor that
 * never reports leaves the recipient on a card that has stopped responding, and
 * that is the worst failure this product has. So every waiting path has an
 * owner that settles it unconditionally once its own deadline passes, and the
 * environment contributor is armed only when an environment layer actually
 * exists. The gate is fail-open by construction: the question is never "did
 * someone forget to settle" but "which deadline came first".
 */

/**
 * The longest a scene may hold a tap waiting on its environment events, beyond
 * the camera's own duration.
 *
 * This is a safety cap, not choreography. The authored events are tuned to land
 * within it (`events.test.ts` asserts they do), so in normal operation it never
 * binds. It exists because the cost of getting an event duration wrong is
 * asymmetric: a beat that ends a little early is barely noticeable, while a
 * card that ignores taps for six seconds after the words have been read feels
 * broken, and that is exactly what the pre-tuning scene 04 would have done.
 */
export const MAX_EVENT_HOLD = 2.5;

export type GateSource = 'camera' | 'events';

export interface TransitionGate {
  /**
   * Begin waiting for a transition into `sceneIndex`. `waitForEvents` should be
   * true only when the scene's completion condition asks for it AND an
   * environment layer is mounted to answer.
   */
  arm(sceneIndex: SceneIndex, waitForEvents: boolean): void;
  /** Report that one contributor has finished. */
  settle(source: GateSource, sceneIndex: SceneIndex): void;
  /** The scene still waiting on its events, or null. Polled by the environment
   *  layer, which is the only thing that can answer for that contributor. */
  pendingEvents(): SceneIndex | null;
  /** Forget any armed transition. Used on replay and on teardown, so a gate
   *  from the previous run cannot emit into the new one. */
  clear(): void;
}

interface Armed {
  readonly sceneIndex: SceneIndex;
  readonly waitForEvents: boolean;
  camera: boolean;
  events: boolean;
  emitted: boolean;
}

export function createTransitionGate(emit: (event: ExperienceEvent) => void): TransitionGate {
  let armed: Armed | null = null;

  const release = (): void => {
    if (armed === null || armed.emitted) return;
    if (!armed.camera) return;
    if (armed.waitForEvents && !armed.events) return;
    armed.emitted = true;
    emit({ type: 'TIMELINE_DONE', sceneIndex: armed.sceneIndex });
  };

  return {
    arm(sceneIndex, waitForEvents) {
      armed = { sceneIndex, waitForEvents, camera: false, events: false, emitted: false };
    },

    settle(source, sceneIndex) {
      // A report for a scene that is no longer armed is a stale callback from a
      // killed timeline, or from the run before a replay. Dropping it here is
      // the same defence the reducer applies, one layer earlier.
      if (armed === null || armed.sceneIndex !== sceneIndex) return;
      if (source === 'camera') armed.camera = true;
      else armed.events = true;
      release();
    },

    pendingEvents() {
      if (armed === null || armed.emitted) return null;
      if (!armed.waitForEvents || armed.events) return null;
      return armed.sceneIndex;
    },

    clear() {
      armed = null;
    },
  };
}
