import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { getMaterial } from '../materials/registry';
import { smokeSlots } from '../placement';
import type { SmokeSlot } from '../placement';

const PUFFS = 6;
const STREET_EMITTERS = 3;
/* Metres a puff climbs from the chimney mouth to the point where it wraps. */
const RISE = 3.2;
const DRIFT_X = 0.9;
/* Seconds for one full rise at rate 1. */
const CYCLE_SECONDS = 9;
/* Beyond this distance from the camera a chimney's smoke is invisible fill-rate waste. */
const VIEW_LIMIT = 60;
const VIEW_LIMIT_SQ = VIEW_LIMIT * VIEW_LIMIT;
/* Clamp so a backgrounded tab does not advance every puff a whole cycle on return. */
const MAX_DT = 0.1;

/* Module-level scratch: one Object3D reused for every puff. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function wrap01(v: number): number {
  return v - Math.floor(v);
}

function emitters(quality: QualityTier): readonly SmokeSlot[] {
  const mode = QUALITY[quality].chimneySmoke;
  if (mode === 'off') return [];
  const all = smokeSlots();
  if (mode === 'all') return all;
  return all.filter((s) => s.zone === 'street').slice(0, STREET_EMITTERS);
}

/** Culling sphere over every rising puff path. Three cannot infer it from instances. */
function smokeBounds(list: readonly SmokeSlot[]): THREE.Sphere | null {
  if (list.length === 0) return null;
  const box = new THREE.Box3();
  for (const s of list) {
    const [x, y, z] = s.position;
    box.expandByPoint(boundsTmp.set(x, y, z));
    box.expandByPoint(boundsTmp.set(x + DRIFT_X, y + RISE, z));
  }
  box.expandByScalar(1);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

export function ChimneySmoke({
  quality,
  rateRef,
}: {
  quality: QualityTier;
  rateRef: { current: number };
}): ReactElement {
  const emit = useMemo(() => emitters(quality), [quality]);
  const count = emit.length * PUFFS;

  const geo = useMemo(() => new THREE.IcosahedronGeometry(0.25, 0), []);
  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  // Per-puff progress through its rise, in [0, 1). Staggered by index so the
  // column reads as a stream rather than a pulse.
  const track = useMemo(() => {
    const progress = new Float64Array(count);
    for (let k = 0; k < count; k++) {
      const c = Math.floor(k / PUFFS);
      const p = k % PUFFS;
      progress[k] = wrap01(p / PUFFS + c * 0.37);
    }
    return { progress };
  }, [count]);

  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastTime = useRef<number | null>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    // Start hidden: the identity matrix would draw every puff at the origin for a frame.
    dummy.position.set(0, 0, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let k = 0; k < count; k++) mesh.setMatrixAt(k, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = smokeBounds(emit);
  }, [emit, count]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const t = state.clock.elapsedTime;
    const prev = lastTime.current;
    lastTime.current = t;
    const dt = prev === null ? 0 : Math.min(MAX_DT, Math.max(0, t - prev));

    const rate = clamp01(rateRef.current);
    // Advancing progress by rate-scaled time, rather than reading the clock directly,
    // keeps every puff continuous when the rate ramps.
    const step = (dt * rate) / CYCLE_SECONDS;
    const cam = state.camera.position;
    const progress = track.progress;

    for (let c = 0; c < emit.length; c++) {
      const m = emit[c].position;
      // Distance is per chimney, so a far-off street of smoke drops out one chimney at a time.
      const dx = cam.x - m[0];
      const dy = cam.y - m[1];
      const dz = cam.z - m[2];
      const near = dx * dx + dy * dy + dz * dz < VIEW_LIMIT_SQ ? 1 : 0;

      for (let p = 0; p < PUFFS; p++) {
        const k = c * PUFFS + p;
        const u = wrap01(progress[k] + step);
        progress[k] = u;

        // Grows through the rise, with both ends eased so the wrap back to the mouth
        // does not pop.
        const edge = Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.2);
        const s = rate * near * (0.3 + 1.1 * u) * edge;

        dummy.position.set(m[0] + u * DRIFT_X, m[1] + u * RISE, m[2]);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (count === 0) return <group />;

  return (
    <group>
      <instancedMesh ref={meshRef} args={[geo, getMaterial('smoke'), count]} />
    </group>
  );
}
