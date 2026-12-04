/**
 * Ambient motion, layered over the tweened base pose.
 *
 * WHY THE TWO LAYERS DO NOT FIGHT
 *
 * The base pose is written only by tweens (tween.ts). The ambient layer never
 * writes to it. Each frame CameraDirector copies base into a separate `out`
 * pose, applies ambient to `out`, and only then writes the camera. The base
 * is never disturbed by ambient, so ambient cannot accumulate drift into it.
 *
 * Ambient comes in two kinds, and the difference is the whole answer:
 *
 *  - OSCILLATORS are OFFSETS. `value += amplitude * sin(2π·clock/period + phase) * weight`.
 *    They are pure functions of a clock. They do not read the base, do not
 *    store state, and so cannot conflict with it. Any base value plus any
 *    offset is still a valid pose.
 *
 *  - GENERATORS REPLACE the base. They compute a whole new position from a
 *    circle or a rotation. They are only legal when the preceding tween ended
 *    exactly on the generator's own t = 0 state, so the hand-off is seamless.
 *    Because a replacement is not additive, `weight` blends between the
 *    tweened base and the generated point instead of adding to it. That keeps
 *    the hand-off smooth even when the endpoints differ slightly.
 *
 * Generators are never additive. Their output is a blend, so the orbit can be
 * entered from a base that does not sit exactly on it.
 */
import * as THREE from 'three';
import type { AmbientSpec, Osc } from '../config/types';
import { clamp01 } from './easing';
import type { CameraPose } from './tween';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// Module-level singletons. Created once, never per frame.
const orbitPoint = new THREE.Vector3();
const driftTarget = new THREE.Vector3();
const driftEnd = new THREE.Vector3();

/** Value of one oscillator at `clock`, before weighting. Exported for the director's hand-off. */
export function oscValue(o: Osc, clock: number): number {
  return o.amplitude * Math.sin((TAU * clock) / o.period + (o.phase ?? 0));
}

/** Additive oscillator offsets, applied on top of the tweened base. */
export function applyOscillators(
  pose: CameraPose,
  spec: AmbientSpec,
  clock: number,
  weight: number,
): void {
  const p = spec.position;
  if (p !== undefined) {
    if (p.x !== undefined) pose.position.x += oscValue(p.x, clock) * weight;
    if (p.y !== undefined) pose.position.y += oscValue(p.y, clock) * weight;
    if (p.z !== undefined) pose.position.z += oscValue(p.z, clock) * weight;
  }
  const t = spec.target;
  if (t !== undefined) {
    if (t.x !== undefined) pose.target.x += oscValue(t.x, clock) * weight;
    if (t.y !== undefined) pose.target.y += oscValue(t.y, clock) * weight;
    if (t.z !== undefined) pose.target.z += oscValue(t.z, clock) * weight;
  }
  if (spec.fov !== undefined) pose.fov += oscValue(spec.fov, clock) * weight;
}

/**
 * Generative: replaces base position with a point on a circle.
 *
 * The entry angle is read from the current base position relative to the
 * centre, then `degPerSec * clock` is added. The angle is kept as an
 * unwrapped float. sin and cos are periodic, so it never needs wrapping, and
 * wrapping would only matter for display.
 */
export function applyOrbit(
  pose: CameraPose,
  spec: NonNullable<AmbientSpec['orbit']>,
  clock: number,
  weight: number,
): void {
  if (weight <= 0) return;

  const cx = spec.centre[0];
  const cz = spec.centre[2];
  const entry = Math.atan2(pose.position.z - cz, pose.position.x - cx);
  const theta = entry + spec.degPerSec * clock * DEG;

  const bob = spec.heightBob !== undefined ? oscValue(spec.heightBob, clock) : 0;
  orbitPoint.set(
    cx + spec.radius * Math.cos(theta),
    pose.position.y + bob,
    cz + spec.radius * Math.sin(theta),
  );
  pose.position.lerp(orbitPoint, weight);

  const drift = spec.lookAtDrift;
  if (drift !== undefined) {
    // Lerp the look target toward `to` over `duration` seconds, then hold.
    // The blend uses `pose.target` as its start so it stays continuous with
    // whatever the base target currently is.
    const p = clamp01(clock / drift.duration);
    driftEnd.set(drift.to[0], drift.to[1], drift.to[2]);
    driftTarget.copy(pose.target).lerp(driftEnd, p);
    pose.target.lerp(driftTarget, weight);
  }
}

/**
 * Generative: slowly yaws the whole rig about a world pivot.
 *
 * Rotates about the world Y axis through `spec.pivot`. Both the position and
 * the look target are rotated, so the view stays framed as the rig turns. The
 * rotation is computed directly from sin and cos, so no Matrix4 is built.
 */
export function applyDrift(
  pose: CameraPose,
  spec: NonNullable<AmbientSpec['drift']>,
  clock: number,
  weight: number,
): void {
  const angle = spec.degPerSec * clock * weight * DEG;
  if (angle === 0) return;
  const px = spec.pivot[0];
  const pz = spec.pivot[2];
  rotateAboutY(pose.position, px, pz, angle);
  rotateAboutY(pose.target, px, pz, angle);
}

function rotateAboutY(v: THREE.Vector3, px: number, pz: number, angle: number): void {
  const dx = v.x - px;
  const dz = v.z - pz;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  v.x = px + dx * c + dz * s;
  v.z = pz - dx * s + dz * c;
}
