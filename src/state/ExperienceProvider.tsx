import {
  createContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactElement,
  type ReactNode,
} from 'react';
import { SCENES } from '../config/scenes';
import { QUALITY, type QualitySettings } from '../config/quality';
import type { SceneConfig } from '../config/types';
import { detectCapability, detectMotionProfile, type Capability } from '../perf/capability';
import { useReducedMotion } from '../lib/useReducedMotion';
import {
  createCompletionBus,
  createSharedRefs,
  type CompletionBus,
  type SharedRefs,
} from './SharedRefs';
import {
  initialState,
  reduce,
  type ExperienceEvent,
  type ExperienceState,
  type ExperienceStatus,
} from './machine';

export interface ExperienceContextValue {
  state: ExperienceState;
  dispatch: Dispatch<ExperienceEvent>;
  refs: SharedRefs;
  bus: CompletionBus;
  capability: Capability;
  scene: SceneConfig;          // SCENES[state.sceneIndex]
  settings: QualitySettings;   // QUALITY[state.tier]
}

export const ExperienceContext = createContext<ExperienceContextValue | null>(null);

/**
 * Arms the transition gate for a scene.
 *
 * The environment contributor is required only when the scene's completion
 * condition asks for it AND an environment layer is mounted to answer. Without
 * that second condition, a 3D path whose orchestrator failed to mount would
 * wait forever for a report that cannot come, and the card would stop
 * responding to taps. Fail open.
 */
function armGate(refs: SharedRefs, scene: SceneConfig): void {
  const wantsEvents = scene.completion.kind === 'cameraTimelineAndEvents';
  refs.transitionGate.arm(scene.id, wantsEvents && refs.environment !== null);
}

/** Loading budget. Exceeding it moves the experience to FALLBACK. */
const LOADING_WATCHDOG_MS = 8000;

export function ExperienceProvider({ children }: { children: ReactNode }): ReactElement {
  // Probes WebGL by creating a context, so it must run exactly once. The lazy
  // initialiser runs only on mount, never on re-render.
  const [capability] = useState<Capability>(() => detectCapability());

  const [state, dispatch] = useReducer(reduce, initialState);

  // Live reduced-motion preference, honoured without a reload.
  const liveProfile = useReducedMotion();

  // Created once. Never replaced, so imperative code can hold references.
  // The bus is created first: the refs carry the transition gate, and the gate
  // emits through the bus.
  const busCell = useRef<CompletionBus | null>(null);
  if (busCell.current === null) busCell.current = createCompletionBus();
  const bus: CompletionBus = busCell.current;

  const refsCell = useRef<SharedRefs | null>(null);
  if (refsCell.current === null) {
    refsCell.current = createSharedRefs((event) => bus.emit(event));
  }
  const refs: SharedRefs = refsCell.current;

  /* ── mount: seed tier, motion profile, and the capability gate ── */
  useEffect(() => {
    dispatch({ type: 'SET_TIER', tier: capability.tier });
    dispatch({ type: 'SET_MOTION_PROFILE', profile: detectMotionProfile() });
    if (!capability.webgl) {
      dispatch({ type: 'FATAL', error: { code: 'NO_WEBGL', message: capability.reason } });
    }
  }, [capability]);

  /* ── live reduced-motion changes ── */
  useEffect(() => {
    dispatch({ type: 'SET_MOTION_PROFILE', profile: liveProfile });
  }, [liveProfile]);

  /* ── mirror state into refs so useFrame can read it without subscribing ── */
  useEffect(() => {
    refs.tier = state.tier;
    refs.readyThrough = state.readyThrough;
  }, [refs, state.tier, state.readyThrough]);

  /* ── the only path by which the imperative layer advances the story ── */
  useEffect(() => bus.subscribe((event) => dispatch(event)), [bus]);

  /* ── loading watchdog ──
   * This is a watchdog, not choreography. The plan forbids timeout chains as
   * the primary sequencing mechanism. The story advances on completion events
   * from the bus, and this timer only fires if loading never finishes. */
  const status: ExperienceStatus = state.status;
  const sceneIndex = state.sceneIndex;
  useEffect(() => {
    if (status !== 'LOADING') return undefined;
    const id = setTimeout(() => dispatch({ type: 'TIMEOUT' }), LOADING_WATCHDOG_MS);
    return () => clearTimeout(id);
  }, [status]);

  /* ── side effects on entering a status ──
   * Keyed only on (status, sceneIndex). Deliberately not keyed on the motion
   * profile or pendingTarget: a preference flip mid-scene must not replay the
   * story. The closure is created in the render that changed status or
   * sceneIndex, so `state.motionProfile` and `state.pendingTarget` read from
   * it are current for that transition. */
  const prevStatusRef = useRef<ExperienceStatus | null>(null);
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    const profile = state.motionProfile;

    switch (status) {
      case 'INTRO': {
        // A replay (COMPLETED -> INTRO) must reset the camera before the intro
        // is replayed. A first entrance has nothing to reset.
        if (prev === 'COMPLETED') refs.cameraDirector?.reset(SCENES[0]);
        refs.environment?.reset();
        armGate(refs, SCENES[0]);
        refs.cameraDirector?.playIntro(SCENES[0], profile);
        refs.environment?.schedule(SCENES[0], profile);
        break;
      }
      case 'TRANSITIONING': {
        const target = state.pendingTarget;
        if (target !== null) {
          // Armed before either layer starts, so neither can report into a
          // gate that is not listening yet.
          armGate(refs, SCENES[target]);
          refs.cameraDirector?.transitionTo(SCENES[target], SCENES[sceneIndex], profile);
          refs.environment?.schedule(SCENES[target], profile);
        }
        break;
      }
      case 'IDLE':
        refs.cameraDirector?.startAmbient(SCENES[sceneIndex], profile);
        break;
      default:
        break;
    }
    // Deliberately keyed on (status, sceneIndex) only. See the comment above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, sceneIndex, refs]);

  const value = useMemo<ExperienceContextValue>(
    () => ({
      state,
      dispatch,
      refs,
      bus,
      capability,
      scene: SCENES[state.sceneIndex],
      settings: QUALITY[state.tier],
    }),
    [state, refs, bus, capability],
  );

  return <ExperienceContext.Provider value={value}>{children}</ExperienceContext.Provider>;
}
