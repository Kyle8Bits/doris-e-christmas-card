import * as THREE from 'three';
import type { CameraSceneSpec, EaseName, MotionProfile, Vec3T } from '../config/types';
import { EASING, clamp01 } from './easing';

/** The three authored scalars the director owns. Pure data, no scene access. */
export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

export type TweenChannel = 'position' | 'target' | 'fov';

export interface ChannelTween {
  channel: TweenChannel;
  /** null means "capture the live value when the timeline starts". */
  fromVec: THREE.Vector3 | null;
  toVec: THREE.Vector3;
  fromNum: number | null;
  toNum: number;
  /** Arc-length-uniform curve for the position channel; undefined = straight lerp. */
  curve?: THREE.CatmullRomCurve3;
  delay: number;
  duration: number;
  ease: EaseName;
}

export interface Timeline {
  id: string;
  generation: number;
  tweens: ChannelTween[];
  /** Precomputed max(delay + duration) across all tweens. */
  duration: number;
}

const REDUCED_DURATION = 0.35;
const CATMULL_TENSION = 0.5;

function vec(v: Vec3T): THREE.Vector3 {
  return new THREE.Vector3(v[0], v[1], v[2]);
}

/**
 * Builds the timeline for a scene. `profile` 'reduced' collapses every tween
 * to a 0.35 s straight lerp with no curve and no delay.
 *
 * `id` is a caller-supplied label. The timeline carries no scene index because
 * CameraSceneSpec does not carry one; CameraDirector keeps the scene index
 * beside the timeline and reports it on completion.
 */
export function buildSceneTimeline(
  spec: CameraSceneSpec,
  id: string,
  generation: number,
  profile: MotionProfile,
): Timeline {
  const reduced = profile === 'reduced';
  const liveFrom = spec.from === 'live';

  // One curve per scene, built here and never per frame. A curve is skipped
  // when the start is 'live': the curve's first point is a hard-coded
  // authored value, so using it would pop the camera to that point.
  let curve: THREE.CatmullRomCurve3 | undefined;
  if (!reduced && !liveFrom && spec.points !== undefined && spec.points.length >= 2) {
    curve = new THREE.CatmullRomCurve3(
      spec.points.map(vec),
      false,
      'catmullrom',
      CATMULL_TENSION,
    );
    // Force the arc-length table now. Otherwise the first getPointAt() call
    // computes it lazily, which allocates during a frame.
    curve.getLengths();
  }

  const mainDuration = reduced ? REDUCED_DURATION : spec.duration;
  const lookDelay = reduced ? 0 : (spec.lookDelay ?? 0);
  const lookDuration = reduced ? REDUCED_DURATION : (spec.lookDuration ?? spec.duration);
  const lookEase = spec.lookEase ?? spec.ease;

  const tweens: ChannelTween[] = [
    {
      channel: 'position',
      fromVec: spec.from === 'live' ? null : vec(spec.from),
      toVec: vec(spec.to),
      fromNum: null,
      toNum: 0,
      curve,
      delay: 0,
      duration: mainDuration,
      ease: spec.ease,
    },
    {
      channel: 'target',
      fromVec: spec.lookFrom === 'live' ? null : vec(spec.lookFrom),
      toVec: vec(spec.lookTo),
      fromNum: null,
      toNum: 0,
      delay: lookDelay,
      duration: lookDuration,
      ease: lookEase,
    },
    {
      channel: 'fov',
      fromVec: null,
      toVec: new THREE.Vector3(),
      fromNum: spec.fovFrom === 'live' ? null : spec.fovFrom,
      toNum: spec.fovTo,
      delay: 0,
      duration: mainDuration,
      ease: spec.ease,
    },
  ];

  let duration = 0;
  for (const tw of tweens) {
    duration = Math.max(duration, tw.delay + tw.duration);
  }

  return { id, generation, tweens, duration };
}

/**
 * Writes one tween's contribution into `pose`, in place. `elapsed` is the
 * timeline's clock; the tween's own progress is derived from it and `delay`.
 * Before `delay` the tween holds its `from` value.
 */
export function applyTween(pose: CameraPose, tw: ChannelTween, elapsed: number): void {
  const local =
    tw.duration > 0
      ? clamp01((elapsed - tw.delay) / tw.duration)
      : elapsed >= tw.delay
        ? 1
        : 0;
  const e = EASING[tw.ease](local);

  switch (tw.channel) {
    case 'position': {
      const from = tw.fromVec;
      if (from === null) return;
      if (tw.curve !== undefined) {
        // getPointAt, NOT getPoint. getPoint(t) is parameterised by spline
        // segment, so the speed varies along the path and the camera visibly
        // surges through the middle. getPointAt(u) is arc-length uniform.
        // Passing pose.position as the target means no Vector3 is allocated.
        tw.curve.getPointAt(e, pose.position);
      } else {
        pose.position.lerpVectors(from, tw.toVec, e);
      }
      return;
    }
    case 'target': {
      const from = tw.fromVec;
      if (from === null) return;
      pose.target.lerpVectors(from, tw.toVec, e);
      return;
    }
    case 'fov': {
      const from = tw.fromNum;
      if (from === null) return;
      pose.fov = from + (tw.toNum - from) * e;
      return;
    }
  }
}

/**
 * Snaps every channel to its exact end value, killing float drift so the next
 * scene's hard-coded `from` still matches.
 */
export function snapToEnd(pose: CameraPose, tl: Timeline): void {
  for (const tw of tl.tweens) {
    switch (tw.channel) {
      case 'position':
        pose.position.copy(tw.toVec);
        break;
      case 'target':
        pose.target.copy(tw.toVec);
        break;
      case 'fov':
        pose.fov = tw.toNum;
        break;
    }
  }
}
