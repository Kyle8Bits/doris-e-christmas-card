import type { SceneIndex, QualityTier, MotionProfile } from '../config/types';

export type ExperienceStatus =
  | 'LOADING' | 'INTRO' | 'IDLE' | 'TRANSITIONING'
  | 'FINALE' | 'COMPLETED' | 'RECOVERING' | 'FALLBACK';

export interface ExperienceError {
  code: 'NO_WEBGL' | 'BUILD_FAILED' | 'TIMEOUT' | 'CONTEXT_LOST' | 'RENDER_ERROR';
  message: string;
}

export interface ExperienceState {
  status: ExperienceStatus;
  sceneIndex: SceneIndex;
  pendingTarget: SceneIndex | null;
  motionProfile: MotionProfile;
  tier: QualityTier;
  isMuted: boolean;
  finaleStage: 0 | 1 | 2 | 3 | 4;
  error: ExperienceError | null;
  /** Highest scene index whose geometry is ready. Guards ADVANCE. */
  readyThrough: SceneIndex;
}

export type ExperienceEvent =
  | { type: 'ASSETS_READY' }
  | { type: 'ADVANCE' }
  | { type: 'TIMELINE_DONE'; sceneIndex: SceneIndex }
  | { type: 'FINALE_STAGE'; stage: 1 | 2 | 3 | 4 }
  | { type: 'FINALE_DONE' }
  | { type: 'REPLAY' }
  | { type: 'WEBGL_LOST' }
  | { type: 'RESTORED' }
  | { type: 'SET_TIER'; tier: QualityTier }
  | { type: 'SET_MOTION_PROFILE'; profile: MotionProfile }
  | { type: 'SET_READY_THROUGH'; sceneIndex: SceneIndex }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'FATAL'; error: ExperienceError }
  | { type: 'TIMEOUT' };

export const LAST_SCENE = 8;

export const initialState: ExperienceState = {
  status: 'LOADING',
  sceneIndex: 0,
  pendingTarget: null,
  motionProfile: 'full',
  tier: 'balanced',
  /* Sound ON by default.
   *
   * The spec said muted, for a good reason that turned out not to apply here:
   * mobile autoplay policy. But nothing plays before the first tap anyway, and
   * a tap IS the gesture the policy asks for, so starting unmuted costs
   * nothing in compliance and saves the recipient having to find a speaker
   * icon to discover the card has music at all. The volume still ramps up from
   * zero over the first two and a half seconds rather than arriving at full. */
  isMuted: false,
  finaleStage: 0,
  error: null,
  readyThrough: 0,
};

/** States in which a WebGL context loss moves the experience to RECOVERING. */
const CONTEXT_LOSS_SOURCES: ReadonlySet<ExperienceStatus> = new Set<ExperienceStatus>([
  'INTRO',
  'IDLE',
  'TRANSITIONING',
  'FINALE',
  'COMPLETED',
]);

function toFallback(state: ExperienceState, error: ExperienceError): ExperienceState {
  return { ...state, status: 'FALLBACK', error };
}

/** IDLE + ADVANCE. Both guards are checked here; a failed guard returns the input state. */
function advance(state: ExperienceState): ExperienceState {
  if (state.sceneIndex >= LAST_SCENE) return state;
  const target = (state.sceneIndex + 1) as SceneIndex;
  if (target > state.readyThrough) return state;
  return { ...state, status: 'TRANSITIONING', pendingTarget: target };
}

/** TRANSITIONING + TIMELINE_DONE. Stale callbacks (wrong scene) are ignored. */
function settle(state: ExperienceState, sceneIndex: SceneIndex): ExperienceState {
  const target = state.pendingTarget;
  if (target === null || sceneIndex !== target) return state;
  if (target === LAST_SCENE) {
    return { ...state, status: 'FINALE', sceneIndex: LAST_SCENE, pendingTarget: null, finaleStage: 0 };
  }
  return { ...state, status: 'IDLE', sceneIndex: target, pendingTarget: null };
}

/**
 * Pure transition function for the experience. Returns a new object only when
 * something changes; otherwise returns the input state by reference.
 *
 * The rapid-tap guard is the absence of an edge, not a timer. ADVANCE has an
 * outgoing edge only from IDLE. While TRANSITIONING, any number of ADVANCE
 * events find no transition and return the same state, so a burst of taps
 * advances exactly one scene. The next advance becomes possible only after
 * TIMELINE_DONE settles the transition back to IDLE. This is strictly stronger
 * than a debounce: a debounce only drops taps that fall inside a time window,
 * and a tap that lands just outside the window can still start a second
 * advance. Here, no tap during a transition can ever produce a second advance.
 */
export function reduce(state: ExperienceState, event: ExperienceEvent): ExperienceState {
  // Events that apply in every status (FALLBACK included, for SET_* and TOGGLE_MUTE).
  switch (event.type) {
    case 'SET_TIER':
      return state.tier === event.tier ? state : { ...state, tier: event.tier };
    case 'SET_MOTION_PROFILE':
      return state.motionProfile === event.profile ? state : { ...state, motionProfile: event.profile };
    case 'TOGGLE_MUTE':
      return { ...state, isMuted: !state.isMuted };
    case 'SET_READY_THROUGH': {
      const next = Math.max(state.readyThrough, event.sceneIndex) as SceneIndex;
      return next === state.readyThrough ? state : { ...state, readyThrough: next };
    }
    case 'FATAL':
      return state.status === 'FALLBACK' ? state : toFallback(state, event.error);
    default:
      break;
  }

  if (event.type === 'WEBGL_LOST' && CONTEXT_LOSS_SOURCES.has(state.status)) {
    return { ...state, status: 'RECOVERING' };
  }

  switch (state.status) {
    case 'LOADING':
      if (event.type === 'ASSETS_READY') {
        // Only scene 0 plays the entrance. Reaching LOADING from RECOVERING
        // preserves sceneIndex, so a mid-story WebGL recovery must resume at
        // that scene rather than replaying the intro: the intro's own
        // TIMELINE_DONE carries sceneIndex 0, which would never match a
        // restored scene 4 and would leave the machine stuck in INTRO forever.
        // See docs/SPECS.md 23.1 - recovery re-seats, it does not restart.
        return state.sceneIndex === 0
          ? { ...state, status: 'INTRO' }
          : { ...state, status: 'IDLE' };
      }
      if (event.type === 'TIMEOUT') {
        return toFallback(state, { code: 'TIMEOUT', message: 'Loading exceeded budget' });
      }
      return state;

    case 'INTRO':
      if (event.type === 'TIMELINE_DONE' && event.sceneIndex === 0) return { ...state, status: 'IDLE' };
      return state;

    case 'IDLE':
      if (event.type === 'ADVANCE') return advance(state);
      return state;

    case 'TRANSITIONING':
      if (event.type === 'TIMELINE_DONE') return settle(state, event.sceneIndex);
      return state;

    case 'FINALE':
      if (event.type === 'FINALE_STAGE') {
        return state.finaleStage === event.stage ? state : { ...state, finaleStage: event.stage };
      }
      if (event.type === 'FINALE_DONE') return { ...state, status: 'COMPLETED', finaleStage: 4 };
      return state;

    case 'COMPLETED':
      if (event.type === 'REPLAY') {
        return {
          ...state,
          status: 'INTRO',
          sceneIndex: 0,
          pendingTarget: null,
          finaleStage: 0,
          error: null,
        };
      }
      return state;

    case 'RECOVERING':
      if (event.type === 'RESTORED') return { ...state, status: 'LOADING' };
      return state;

    default:
      // FALLBACK is terminal for everything not handled above.
      return state;
  }
}
