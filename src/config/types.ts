// Scene configuration type system.
// Extracted verbatim from docs/IMPLEMENTATION_PLAN.md section 19.1 — edit there first.

import type { Box3 } from 'three';

export type SceneIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type TriggerType = 'auto' | 'tap';
export type Hex = `#${string}`;
export type Vec3T = readonly [number, number, number];
export type QualityTier = 'high' | 'balanced' | 'low';
export type MotionProfile = 'full' | 'reduced';

/* ─────────── easing ─────────── */
export type EaseName =
  | 'linear'
  | 'easeInQuad'    | 'easeOutQuad'    | 'easeInOutQuad'
  | 'easeInCubic'   | 'easeOutCubic'   | 'easeInOutCubic'
  | 'easeOutQuart'  | 'easeInOutQuint'
  | 'easeInOutSine' | 'easeOutExpo';

/* ─────────── camera ───────────
 * 'live' = capture the running post-ambient value at play() time.
 * Required for Scene 07, which starts wherever the Scene 06 orbit happens to be. */
export interface CameraSceneSpec {
  readonly from: Vec3T | 'live';
  readonly to: Vec3T;
  /** arc-length-uniform Catmull-Rom; omit for a straight lerp.
   *  points[0] must equal `from` and points.at(-1) must equal `to`. */
  readonly points?: readonly Vec3T[];
  readonly ease: EaseName;
  readonly duration: number;

  readonly lookFrom: Vec3T | 'live';
  readonly lookTo: Vec3T;
  readonly lookDelay?: number;      // default 0
  readonly lookDuration?: number;   // default = duration
  readonly lookEase?: EaseName;     // default = ease

  readonly fovFrom: number | 'live';
  readonly fovTo: number;

  /** Scene 06 only; the entry tween crossfades into this analytic orbit. */
  readonly orbit?: {
    readonly centre: Vec3T;
    readonly radius: number;
    readonly entryAngleDeg: number;
    readonly heightFrom: number;
    readonly heightTo: number;
  };
}

/* ─────────── ambient (additive or generative) ─────────── */
export interface Osc {
  readonly amplitude: number;
  readonly period: number;
  readonly phase?: number;
}

export interface AmbientSpec {
  /** Additive oscillators — offsets only, mathematically cannot fight the base. */
  readonly position?: { x?: Osc; y?: Osc; z?: Osc };
  readonly target?:   { x?: Osc; y?: Osc; z?: Osc };
  readonly fov?: Osc;
  /** Generative: Scene 06's continuous orbit IS its idle. Replaces the base. */
  readonly orbit?: {
    readonly centre: Vec3T; readonly radius: number;
    readonly degPerSec: number; readonly lookAt: Vec3T;
    readonly heightBob?: Osc;
    readonly lookAtDrift?: { readonly to: Vec3T; readonly duration: number };
  };
  /** Generative: Scene 08's very slow world-Y yaw about a pivot. */
  readonly drift?: { readonly pivot: Vec3T; readonly degPerSec: number };
  readonly fadeIn: number;   // s, base → base+ambient blend after completion
}

/* ─────────── lighting ───────────
 * INVARIANT: fogColor === sky.horizon, always. Dev-asserted; any mismatch
 * produces a visible horizon seam against the gradient sky. */
export interface LightingSpec {
  readonly fogColor: Hex;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly sky: {
    readonly top: Hex;
    readonly mid: Hex;
    readonly horizon: Hex;
    readonly starIntensity: number;
    /** Aurora band brightness, 0..1. Belongs to the cold act and fades out as
     *  the world warms, so it reinforces the cool-to-warm arc instead of
     *  competing with it. Omitted means none. */
    readonly aurora?: number;
    /** Warm glow lobe low on the sky toward the village, 0..1. The visual
     *  promise that the second half pays off: the warm place is visible
     *  before it is reached. Omitted means none. */
    readonly villageGlow?: number;
  };
  readonly hemi: { readonly sky: Hex; readonly ground: Hex; readonly intensity: number };
  readonly dir:  { readonly color: Hex; readonly intensity: number; readonly position: Vec3T };
  readonly villageLight: { readonly intensity: number };  // the one PointLight
  readonly exposure: number;                              // toneMappingExposure
  readonly emissiveGain: number;                          // scales every emitter
}

/* ─────────── environment events ─────────── */
export type EnvEvent =
  | { readonly type: 'lanterns';     readonly zone: 'forest' | 'street' | 'square'; readonly delay: number; readonly stagger: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'windows';      readonly zone: 'street' | 'square' | 'background' | 'all'; readonly delay: number; readonly stagger: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'treeLights';   readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'starIgnite';   readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'shootingStar'; readonly delay: number; readonly duration: number; readonly from: Vec3T; readonly to: Vec3T }
  | { readonly type: 'fireworks';    readonly delay: number; readonly count: number; readonly interval: number; readonly origin: Vec3T; readonly spread: number; readonly palette: readonly Hex[]; readonly loop?: { readonly minInterval: number; readonly maxInterval: number } }
  | { readonly type: 'snowfall';     readonly delay: number; readonly ramp: number; readonly density: number; readonly windX: number }
  | { readonly type: 'motes';        readonly delay: number; readonly ramp: number; readonly density: number; readonly centre: Vec3T; readonly radius: number }
  | { readonly type: 'riverShimmer'; readonly delay: number; readonly ramp: number; readonly to: number }
  /** How much of the path reads as already travelled, 0..1 along the master
   *  curve. Ramped over the camera duration so the road lights up behind the
   *  viewer as they walk it, which is what makes the Scene 08 aerial show a
   *  journey rather than just a road. */
  | { readonly type: 'pathTrail'; readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'chimneySmoke'; readonly delay: number; readonly ramp: number; readonly rate: number }
  | { readonly type: 'lodSwap';      readonly delay: number; readonly preset: 'near' | 'aerial' }
  // V2 character events
  | { readonly type: 'footprintsReveal'; readonly delay: number; readonly ramp: number }
  | { readonly type: 'reindeerAppear'; readonly delay: number; readonly position: Vec3T }
  | { readonly type: 'reindeerLookAt'; readonly delay: number }
  | { readonly type: 'reindeerWalk'; readonly delay: number; readonly duration: number; readonly to: Vec3T }
  | { readonly type: 'reindeerTrot'; readonly delay: number; readonly duration: number }
  | { readonly type: 'santaAppear'; readonly delay: number; readonly position: Vec3T }
  | { readonly type: 'santaWave'; readonly delay: number; readonly duration: number }
  | { readonly type: 'santaPrepareDeparture'; readonly delay: number }
  // V2 effect events
  | { readonly type: 'festiveLights'; readonly delay: number; readonly ramp: number }
  | { readonly type: 'ornamentSparkle'; readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'auroraIntensity'; readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'treeMagicRibbon'; readonly delay: number; readonly ramp: number }
  // V2 sleigh events
  | { readonly type: 'sleighTakeoff'; readonly delay: number; readonly duration: number }
  | { readonly type: 'sleighFlight'; readonly delay: number; readonly duration: number }
  /** Santa's team crosses the sky on a straight line, then leaves the scene.
   *  Unlike the takeoff/flight pair this drives the position itself, so the
   *  formation flies a path rather than climbing from where Santa stood. */
  | {
      readonly type: 'sleighFlyby';
      readonly delay: number;
      readonly duration: number;
      readonly from: Vec3T;
      readonly to: Vec3T;
    }
  | { readonly type: 'sleighTrail'; readonly delay: number; readonly ramp: number; readonly to: number }
  | { readonly type: 'sleighDeparture'; readonly delay: number; readonly duration: number }
  | { readonly type: 'celebrationFade'; readonly delay: number; readonly ramp: number };

/* ─────────── text ───────────
 * NOTE: there is deliberately NO per-character reveal style. The phrase-level
 * animation keeps the text layer simpler and was originally motivated by
 * Vietnamese stacked diacritics (§10.3); V2 English messages retain this by
 * design. The type system does not permit per-character reveals. */
export type RevealStyle = 'phraseFade' | 'phraseRise' | 'maskWipe';

export interface TextPart {
  /** Authored phrase split. phrases.join(' ') MUST equal the canonical message.
   *  Dev-asserted and covered by the A6 fixture test. */
  readonly phrases: readonly string[];
  readonly reveal: RevealStyle;
  readonly delay: number;        // s from transition start (or from part 1 for part 2)
  readonly stagger: number;      // s between phrases
  readonly duration: number;     // s per phrase
  readonly emphasis?: 'normal' | 'finale';
  readonly scaleRem: number;
}

export interface TextSpec {
  /** 1 part normally; 2 for Scene 08's automatic two-phase finale. */
  readonly parts: readonly [TextPart] | readonly [TextPart, TextPart];
  readonly exit: 'fadeOut' | 'riseOut';
  readonly holdBeforeHint: number;   // s until the tap hint fades in
  readonly anchor: 'upper' | 'centre' | 'lower';
}

/* ─────────── audio, completion ─────────── */
export interface AudioCue {
  readonly targetVolume: number;     // 0..1 of the single looping track
  readonly fade: number;             // s
}

export type CompletionCondition =
  | { readonly kind: 'cameraTimeline' }
  | { readonly kind: 'cameraTimelineAndEvents' }
  | { readonly kind: 'minDwell'; readonly seconds: number };

/* ─────────── the scene ─────────── */
export interface SceneConfig {
  readonly id: SceneIndex;
  readonly name: string;
  readonly trigger: TriggerType;
  /** The canonical message, verbatim from the brief. Never rendered directly —
   *  rendering uses text.parts[].phrases — but it is the fixture-tested source
   *  of truth and what the aria-live region announces. */
  readonly message: string;
  readonly camera: CameraSceneSpec;
  readonly lighting: LightingSpec;
  readonly ambient: AmbientSpec | null;
  readonly events: readonly EnvEvent[];
  readonly text: TextSpec;
  readonly audio: AudioCue;
  readonly completion: CompletionCondition;
  /** s from transition start during which taps are ignored (belt-and-braces
   *  behind the state-machine guard, which is the real protection). */
  readonly advanceLockout: number;
  /** 2D fallback: which layered CSS/SVG plate this scene maps to. */
  readonly fallbackPlate: string;
}

export interface WorldObjectProps {
  readonly position?: Vec3T;
  readonly rotation?: Vec3T;
  readonly scale?: number | Vec3T;
  readonly variant?: number;
  readonly seed?: number;
  /** 0..1 illumination, driven by EnvEvent playback. A procedural object maps it
   *  to per-instance colour; a GLB maps it to emissiveIntensity. */
  readonly lit?: number;
  readonly quality: QualityTier;
  readonly onReady?: (bounds: Box3) => void;
}
