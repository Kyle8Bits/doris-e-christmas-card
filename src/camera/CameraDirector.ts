import * as THREE from 'three';
import type { CameraDirectorHandle } from '../state/SharedRefs';
import type { AmbientSpec, MotionProfile, SceneConfig, SceneIndex } from '../config/types';
import { applyDrift, applyOrbit, applyOscillators, oscValue } from './ambient';
import {
  applyTween,
  buildSceneTimeline,
  snapToEnd,
  type CameraPose,
  type Timeline,
} from './tween';

/* ─────────── constants ─────────── */

/** Longest frame the director will advance by. A long task or a tab restore
 *  then produces a brief slowdown rather than a teleport. */
const MAX_DT = 1 / 20;
/** Time constant for the ambient layer fading out during a transition. */
const LEAVE_TAU = 0.25;
/** Below this change in fov, the projection matrix is not rebuilt. */
const FOV_REFRESH_EPS = 0.01;
/** Allowed drift between the authored camera scalars and the live camera. */
const FINGERPRINT_TOL = 1e-5;

/* ─────────── the fingerprint tripwire ───────────
 * This array holds the camera's authored scalars (position xyz, quaternion
 * xyzw) as the director last wrote them. At the start of the next update the
 * live camera is compared against it. That turns "only the director touches
 * the camera" from a convention into a property of the build, and a violation
 * names the exact frame it happened on.
 *
 * Float32 storage is deliberate: the spec asks for it. Its rounding error is at
 * most half an ulp, which is about 7.6e-6 for values in [128, 256). The largest
 * coordinate in the story is about 195, so the 1e-5 tolerance still holds. */
const FIELD_NAMES = [
  'position.x', 'position.y', 'position.z',
  'quaternion.x', 'quaternion.y', 'quaternion.z', 'quaternion.w',
] as const;
const FIELD_COUNT = 7;
const fingerprint = new Float32Array(FIELD_COUNT);
const liveScratch = new Float64Array(FIELD_COUNT);

interface PendingCompletion {
  readonly generation: number;
  readonly sceneIndex: SceneIndex;
}

/* ─────────── helpers ─────────── */

function warnIfDiscontinuous(from: SceneConfig, to: SceneConfig): void {
  if (from.id === to.id) return;
  const authored = to.camera.from;
  if (authored === 'live') return;
  const end = from.camera.to;
  if (end[0] !== authored[0] || end[1] !== authored[1] || end[2] !== authored[2]) {
    console.warn(
      `[CameraDirector] scene ${from.id} ends at ${end.join(',')} but scene ${to.id} starts at ${authored.join(',')}.`,
    );
  }
}

/** Removes the oscillator contribution from a live position or target value,
 *  so that when the ambient layer re-adds it the value does not double up. */
function unwindOffsets(
  v: THREE.Vector3,
  offsets: NonNullable<AmbientSpec['position']>,
  clock: number,
  weight: number,
): void {
  if (offsets.x !== undefined) v.x -= oscValue(offsets.x, clock) * weight;
  if (offsets.y !== undefined) v.y -= oscValue(offsets.y, clock) * weight;
  if (offsets.z !== undefined) v.z -= oscValue(offsets.z, clock) * weight;
}

function setVec(v: THREE.Vector3, arr: readonly [number, number, number]): void {
  v.set(arr[0], arr[1], arr[2]);
}

/* ─────────── the director ─────────── */

/**
 * The sole owner of camera.position, camera.quaternion and camera.fov.
 *
 * Nothing else in the project may write those. Everything runs off the
 * accumulated frame delta inside one useFrame, so a hidden tab stops advancing
 * rather than jumping. It is allocation-free per frame: every vector is
 * created once, in the constructor or per transition.
 */
export class CameraDirector implements CameraDirectorHandle {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly onComplete: (sceneIndex: SceneIndex) => void;

  /** Tweened base pose. Written only by tweens and by reset/snap. */
  private readonly base: CameraPose = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 58,
  };
  /** base + ambient, computed each frame. This is what the camera shows. */
  private readonly out: CameraPose = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 58,
  };

  private timeline: Timeline | null = null;
  private pending: PendingCompletion | null = null;
  private elapsed = 0;
  private generation = 0;

  private ambient: AmbientSpec | null = null;
  /** Clock for oscillators and drift. Keeps running across transitions. */
  private ambientClock = 0;
  /** Clock for the orbit. Zeroed at transition start, see resolveLiveFroms. */
  private orbitClock = 0;
  private ambientWeight = 0;

  /** False until the first write, and again after reset(). */
  private armed = false;
  private frame = 0;
  private _phase: 'idle' | 'transition' = 'idle';

  constructor(camera: THREE.PerspectiveCamera, onComplete: (sceneIndex: SceneIndex) => void) {
    this.camera = camera;
    this.onComplete = onComplete;
    this.base.position.copy(camera.position);
    this.base.fov = camera.fov;
    this.out.position.copy(this.base.position);
    this.out.target.copy(this.base.target);
    this.out.fov = this.base.fov;
  }

  get phase(): 'idle' | 'transition' {
    return this._phase;
  }

  playIntro(scene: SceneConfig, profile: MotionProfile): void {
    this.transitionTo(scene, scene, profile);
  }

  transitionTo(to: SceneConfig, from: SceneConfig, profile: MotionProfile): void {
    if (import.meta.env.DEV) warnIfDiscontinuous(from, to);

    // Kill any live timeline first. This bumps the generation, which by itself
    // stops a stale completion from firing.
    this.cancelLive();
    const gen = this.generation;

    const tl = buildSceneTimeline(to.camera, String(to.id), gen, profile);
    this.resolveLiveFroms(tl);

    this.timeline = tl;
    this.pending = { generation: gen, sceneIndex: to.id };
    this.elapsed = 0;
    this.orbitClock = 0;
    this._phase = 'transition';
  }

  startAmbient(scene: SceneConfig, profile: MotionProfile): void {
    // Reduced motion gets no perpetual motion. Only the transitions remain.
    this.ambient = profile === 'reduced' ? null : scene.ambient;
  }

  reset(scene: SceneConfig): void {
    this.cancelLive();
    this.ambient = null;
    this.ambientClock = 0;
    this.orbitClock = 0;
    this.ambientWeight = 0;

    const cam = scene.camera;
    setVec(this.base.position, cam.from === 'live' ? cam.to : cam.from);
    setVec(this.base.target, cam.lookFrom === 'live' ? cam.lookTo : cam.lookFrom);
    this.base.fov = cam.fovFrom === 'live' ? cam.fovTo : cam.fovFrom;

    this.out.position.copy(this.base.position);
    this.out.target.copy(this.base.target);
    this.out.fov = this.base.fov;

    // The next update skips the tripwire. The camera may legitimately differ
    // from the last recorded fingerprint after a reset.
    this.armed = false;
  }

  kill(): void {
    this.cancelLive();
  }

  /** Called exactly once per frame from one useFrame(cb, -1). */
  update(dtRaw: number): void {
    const dt = Number.isFinite(dtRaw) ? Math.min(Math.max(dtRaw, 0), MAX_DT) : 0;
    this.frame += 1;

    if (this.armed) this.verifyFingerprint();

    if (this._phase === 'transition') this.stepTimeline(dt);
    this.stepAmbientWeight(dt);

    this.ambientClock += dt;
    this.orbitClock += dt;
    this.composeOut();
    this.writeCamera();
    this.recordFingerprint();
    this.armed = true;
  }

  /* ─────────── internals ─────────── */

  /** Kills the live timeline and invalidates its completion. */
  private cancelLive(): void {
    this.generation += 1;
    this.timeline = null;
    this.pending = null;
    this.elapsed = 0;
    this._phase = 'idle';
  }

  /**
   * Replaces every null `from` with the live post-ambient value, so an
   * interruption starts exactly where the camera currently is.
   *
   * The ambient layer is additive or blended on top of base, so the live value
   * already contains the outgoing ambient contribution. Subtracting that
   * contribution back out means the layer can fade out over LEAVE_TAU without
   * the value counting twice. Oscillators are removed by value. An orbit is a
   * blend rather than an addition, so its output is taken as-is. Starting the
   * orbit clock at zero keeps the orbit's entry angle continuous with the point
   * it left from.
   */
  private resolveLiveFroms(tl: Timeline): void {
    const amb = this.ambient;
    const w = this.ambientWeight;
    const clock = this.ambientClock;

    for (const tw of tl.tweens) {
      if (tw.channel === 'position' && tw.fromVec === null) {
        const v = new THREE.Vector3().copy(this.out.position);
        if (amb !== null && amb.position !== undefined) unwindOffsets(v, amb.position, clock, w);
        tw.fromVec = v;
      } else if (tw.channel === 'target' && tw.fromVec === null) {
        const v = new THREE.Vector3().copy(this.out.target);
        if (amb !== null && amb.target !== undefined) unwindOffsets(v, amb.target, clock, w);
        tw.fromVec = v;
      } else if (tw.channel === 'fov' && tw.fromNum === null) {
        let f = this.out.fov;
        if (amb !== null && amb.fov !== undefined) f -= oscValue(amb.fov, clock) * w;
        tw.fromNum = f;
      }
    }
  }

  private stepTimeline(dt: number): void {
    const tl = this.timeline;
    if (tl === null) return;

    this.elapsed += dt;
    for (const tw of tl.tweens) applyTween(this.base, tw, this.elapsed);
    if (this.elapsed < tl.duration) return;

    // Finished. Land exactly on the authored end values, then hand back to idle.
    snapToEnd(this.base, tl);
    this.timeline = null;
    this._phase = 'idle';
    // The outgoing scene's ambient must not run during idle before the
    // provider calls startAmbient for the new scene.
    this.ambient = null;
    this.ambientClock = 0;
    this.orbitClock = 0;
    this.ambientWeight = 0;

    const done = this.pending;
    this.pending = null;
    if (done !== null && done.generation === this.generation) {
      this.onComplete(done.sceneIndex);
    }
  }

  /** Eases the ambient weight toward its target, independent of frame rate. */
  private stepAmbientWeight(dt: number): void {
    const amb = this.ambient;
    let target = 0;
    let tau = LEAVE_TAU;
    if (amb !== null && this._phase === 'idle') {
      target = 1;
      tau = amb.fadeIn;
    }
    const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
    this.ambientWeight += (target - this.ambientWeight) * k;
  }

  /** out = base, then generators (orbit, drift), then oscillators. */
  private composeOut(): void {
    const out = this.out;
    const base = this.base;
    out.position.copy(base.position);
    out.target.copy(base.target);
    out.fov = base.fov;

    const amb = this.ambient;
    const w = this.ambientWeight;
    if (amb === null || w <= 0) return;

    if (amb.orbit !== undefined) applyOrbit(out, amb.orbit, this.orbitClock, w);
    if (amb.drift !== undefined) applyDrift(out, amb.drift, this.ambientClock, w);
    applyOscillators(out, amb, this.ambientClock, w);
  }

  private writeCamera(): void {
    const cam = this.camera;
    const out = this.out;
    cam.position.copy(out.position);
    // Set up every frame, before lookAt. This is the no-roll guarantee, and it
    // costs nothing.
    cam.up.set(0, 1, 0);
    cam.lookAt(out.target);
    if (Math.abs(cam.fov - out.fov) > FOV_REFRESH_EPS) {
      cam.fov = out.fov;
      cam.updateProjectionMatrix();
    }
  }

  private recordFingerprint(): void {
    const c = this.camera;
    fingerprint[0] = c.position.x;
    fingerprint[1] = c.position.y;
    fingerprint[2] = c.position.z;
    fingerprint[3] = c.quaternion.x;
    fingerprint[4] = c.quaternion.y;
    fingerprint[5] = c.quaternion.z;
    fingerprint[6] = c.quaternion.w;
  }

  /**
   * Compares the live camera with what the director last wrote.
   *
   * In development a mismatch logs a per-field diff with the frame number, then
   * throws, naming the offending field. In production it does nothing. The
   * write that follows re-asserts the director's own value, so the experience
   * degrades to "the rogue write is ignored" rather than "the camera is broken".
   */
  private verifyFingerprint(): void {
    const c = this.camera;
    liveScratch[0] = c.position.x;
    liveScratch[1] = c.position.y;
    liveScratch[2] = c.position.z;
    liveScratch[3] = c.quaternion.x;
    liveScratch[4] = c.quaternion.y;
    liveScratch[5] = c.quaternion.z;
    liveScratch[6] = c.quaternion.w;

    let first = -1;
    for (let i = 0; i < FIELD_COUNT; i++) {
      if (Math.abs(liveScratch[i] - fingerprint[i]) > FINGERPRINT_TOL) {
        first = i;
        break;
      }
    }
    if (first < 0) return;

    if (import.meta.env.DEV) {
      const lines: string[] = [];
      for (let i = 0; i < FIELD_COUNT; i++) {
        const d = liveScratch[i] - fingerprint[i];
        if (Math.abs(d) > FINGERPRINT_TOL) {
          lines.push(
            `  camera.${FIELD_NAMES[i]}: live=${liveScratch[i]} expected=${fingerprint[i]} diff=${d}`,
          );
        }
      }
      const msg =
        `CameraDirector: camera.${FIELD_NAMES[first]} was written outside CameraDirector ` +
        `(frame ${this.frame}). Only CameraDirector may mutate the camera.`;
      console.error(`${msg}\n${lines.join('\n')}`);
      throw new Error(msg);
    }
  }
}
