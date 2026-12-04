import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { getMaterial } from '../materials/registry';
import { lanternPlacements } from '../placement';

/* Core sits inside the housing; halo is centred on the core. */
const CORE_Y = 1.9;
const HALO_SCALE = 2.4;
const FLICKER_RATE = 7.3;
const FLICKER_DEPTH = 0.04;

/* Module-level scratch. Nothing below allocates inside useFrame. */
const COLD = new THREE.Color(C.winterMuted);
const GOLD = new THREE.Color(C.gold);
const HALO_OFF = new THREE.Color(0, 0, 0);
const scratchGlass = new THREE.Color();
const scratchHalo = new THREE.Color();
const dummy = new THREE.Object3D();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function paintSolid(g: THREE.BufferGeometry, c: THREE.Color): void {
  const count = g.getAttribute('position').count;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = c.r;
    out[i * 3 + 1] = c.g;
    out[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/**
 * Post, plinth, housing, roof and arm merged into one geometry.
 * 10 + 12 + 12 + 12 + 12 = 58 triangles.
 */
function buildLanternFrame(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, c: THREE.Color): void => {
    g.translate(x, y, z);
    paintSolid(g, c);
    parts.push(g);
  };

  const wood = new THREE.Color(C.amber).multiplyScalar(0.5);
  const arm = new THREE.Color(C.amber).multiplyScalar(0.6);
  const dark = new THREE.Color(C.winterDeep);
  const roof = new THREE.Color(C.pine);

  add(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 5, 1, true), 0, 0.9, 0, wood);
  add(new THREE.BoxGeometry(0.24, 0.1, 0.24), 0, 0.05, 0, dark);
  add(new THREE.BoxGeometry(0.34, 0.36, 0.34), 0, CORE_Y, 0, dark);
  add(new THREE.ConeGeometry(0.26, 0.2, 6, 1, false), 0, 2.18, 0, roof);
  add(new THREE.BoxGeometry(0.36, 0.05, 0.05), 0.18, 1.55, 0, arm);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Lanterns: frame merge failed');
  }
  return merged;
}

function writeMatrix(
  mesh: THREE.InstancedMesh,
  i: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scale: number,
): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}

interface Track {
  /** Last written illumination per lantern; -1 forces the first write. */
  readonly lastV: Float32Array;
  /** Last written halo yaw per lantern; a huge sentinel forces the first write. */
  readonly lastYaw: Float32Array;
}

export function Lanterns({
  quality,
  litRef,
}: {
  quality: QualityTier;
  litRef: { current: Float32Array };
}): ReactElement {
  const placements = useMemo(() => lanternPlacements(), []);
  const count = placements.length;

  const geos = useMemo(
    () => ({
      frame: buildLanternFrame(),
      glass: new THREE.BoxGeometry(0.22, 0.26, 0.22),
      halo: new THREE.PlaneGeometry(1, 1),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      geos.frame.dispose();
      geos.glass.dispose();
      geos.halo.dispose();
    };
  }, [geos]);

  const track = useMemo<Track>(
    () => ({
      lastV: new Float32Array(count).fill(-1),
      lastYaw: new Float32Array(count).fill(1e9),
    }),
    [count],
  );

  const frameRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);

  const perLanternFlicker = QUALITY[quality].lanternFlicker === 'perLantern';

  // Matrices and the instanceColor buffers are created here, before the first
  // render, so the shader compiles with instancing colour already enabled.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const glass = glassRef.current;
    const halo = haloRef.current;
    if (!frame || !glass || !halo) return;

    for (let i = 0; i < count; i++) {
      const p = placements[i];
      const [x, y, z] = p.position;
      writeMatrix(frame, i, x, y, z, p.rotationY, 1);
      writeMatrix(glass, i, x, y + CORE_Y, z, 0, 1);
      writeMatrix(halo, i, x, y + CORE_Y, z, 0, HALO_SCALE);
      glass.setColorAt(i, COLD);
      halo.setColorAt(i, HALO_OFF);
    }

    frame.instanceMatrix.needsUpdate = true;
    glass.instanceMatrix.needsUpdate = true;
    halo.instanceMatrix.needsUpdate = true;
    if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
  }, [placements, count]);

  useFrame((state) => {
    const glass = glassRef.current;
    const halo = haloRef.current;
    if (!glass || !halo) return;

    const lit = litRef.current;
    const t = state.clock.elapsedTime;
    const sharedFlicker = Math.sin(t * FLICKER_RATE) * FLICKER_DEPTH;
    const cam = state.camera.position;

    let colourDirty = false;
    let matrixDirty = false;

    for (let i = 0; i < count; i++) {
      // Read defensively: the caller's array may be shorter than the lantern count.
      const raw = i < lit.length ? lit[i] : 0;
      const flick = perLanternFlicker
        ? Math.sin(t * FLICKER_RATE + i * 2.1) * FLICKER_DEPTH
        : sharedFlicker;
      const v = clamp01(raw * (1 + flick));

      if (Math.abs(v - track.lastV[i]) > 1e-4) {
        track.lastV[i] = v;
        scratchGlass.copy(COLD).lerp(GOLD, v);
        glass.setColorAt(i, scratchGlass);
        scratchHalo.copy(GOLD).multiplyScalar(v); // additive: unlit = black = invisible
        halo.setColorAt(i, scratchHalo);
        colourDirty = true;
      }

      // Halo quads billboard about Y toward the camera.
      const p = placements[i];
      const yaw = Math.atan2(cam.x - p.position[0], cam.z - p.position[2]);
      if (Math.abs(yaw - track.lastYaw[i]) > 0.002) {
        track.lastYaw[i] = yaw;
        writeMatrix(halo, i, p.position[0], p.position[1] + CORE_Y, p.position[2], yaw, HALO_SCALE);
        matrixDirty = true;
      }
    }

    if (colourDirty) {
      if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
      if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
    }
    if (matrixDirty) {
      halo.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={frameRef} args={[geos.frame, getMaterial('wood'), count]} />
      <instancedMesh ref={glassRef} args={[geos.glass, getMaterial('emitterGold'), count]} />
      <instancedMesh ref={haloRef} args={[geos.halo, getMaterial('haloAdditive'), count]} />
    </group>
  );
}
