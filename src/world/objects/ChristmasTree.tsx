import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { LANDMARKS } from '../../config/world';
import { getMaterial } from '../materials/registry';
import {
  GARLAND_POINTS,
  buildStarGeometry,
  buildTreeBodyGeometry,
  disposeTreeGeometries,
} from '../geometry/christmasTree';

/*
 * The hero tree, the emotional payoff of scene 06. It stays on screen through
 * the finale and the camera orbits it, so it is authored to be seen from every
 * side. Everything sits in one group at LANDMARKS.bigTreeBase.
 */

const LIGHT_COUNT = GARLAND_POINTS.length;
const TREE_HEIGHT = LANDMARKS.bigTreeHeight;

/** Height-fraction band over which a light ramps from dark to lit. */
const RAMP = 0.18;
const TWINKLE_RATE = 4.0;
const TWINKLE_DEPTH = 0.12;
const GLINT_RATE = 11.0;
const GLINT_DEPTH = 0.35;

const LIGHT_RADIUS = 0.1;
const GLOW_SIZE = 0.75;
const STAR_Y = 14.3;
const STAR_GLOW_SIZE = 7;
const STREAK_LENGTH = 14;
const STREAK_WIDTH = 0.35;
/** Four crossings, so the streaks form an eight-point star. */
const STREAK_ANGLES = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4] as const;
const STAR_SPIN = (8 * Math.PI) / 180; // radians per second
/** Keeps the scale non-zero at the start of the ignite, so the matrix stays valid. */
const GROW_MIN = 0.001;

const TRACK_EPS = 1e-4;
const HALO_EPS = 0.002;

const [BX, BY, BZ] = LANDMARKS.bigTreeBase;

/* Module-level scratch. Nothing below allocates inside useFrame. */
const COLD = new THREE.Color(C.winterMuted);
const HALO_OFF = new THREE.Color(0, 0, 0);
const TINTS = [new THREE.Color(C.gold), new THREE.Color(C.cream), new THREE.Color(C.red)];
const scratchCore = new THREE.Color();
const scratchGlow = new THREE.Color();
const dummy = new THREE.Object3D();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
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

/** True when any channel moved by more than TRACK_EPS since it was last written. */
function changed(track: Float32Array, k: number, r: number, g: number, b: number): boolean {
  return (
    Math.abs(track[k] - r) > TRACK_EPS ||
    Math.abs(track[k + 1] - g) > TRACK_EPS ||
    Math.abs(track[k + 2] - b) > TRACK_EPS
  );
}

function remember(track: Float32Array, k: number, r: number, g: number, b: number): void {
  track[k] = r;
  track[k + 1] = g;
  track[k + 2] = b;
}

interface Track {
  /** Last written core colour per light, RGB. -1 forces the first write. */
  readonly core: Float32Array;
  /** Last written glow colour per light, RGB. -1 forces the first write. */
  readonly glow: Float32Array;
  /** Last written halo yaw per light. A huge sentinel forces the first write. */
  readonly yaw: Float32Array;
}

export function ChristmasTree({
  quality,
  lightsRef,
  starRef,
}: {
  quality: QualityTier;
  lightsRef: { current: number };
  starRef: { current: number };
}): ReactElement {
  const geos = useMemo(
    () => ({
      body: buildTreeBodyGeometry(),
      star: buildStarGeometry(),
      light: new THREE.IcosahedronGeometry(LIGHT_RADIUS, 0),
      glow: new THREE.PlaneGeometry(GLOW_SIZE, GLOW_SIZE),
      starGlow: new THREE.PlaneGeometry(STAR_GLOW_SIZE, STAR_GLOW_SIZE),
      streak: new THREE.PlaneGeometry(STREAK_LENGTH, STREAK_WIDTH),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      geos.light.dispose();
      geos.glow.dispose();
      geos.starGlow.dispose();
      geos.streak.dispose();
      disposeTreeGeometries();
    };
  }, [geos]);

  // Per-light constants, computed once at mount. Height fraction and ramp start
  // never change, so they stay out of useFrame.
  const lightData = useMemo(() => {
    const hFrac = new Float32Array(LIGHT_COUNT);
    const rampFrom = new Float32Array(LIGHT_COUNT);
    const baseRGB = new Float32Array(LIGHT_COUNT * 3);
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const h = GARLAND_POINTS[i][1] / TREE_HEIGHT;
      hFrac[i] = h;
      rampFrom[i] = Math.max(0, h - RAMP);
      const tint = TINTS[i % TINTS.length];
      baseRGB[i * 3] = tint.r;
      baseRGB[i * 3 + 1] = tint.g;
      baseRGB[i * 3 + 2] = tint.b;
    }
    return { hFrac, rampFrom, baseRGB };
  }, []);

  // Instanced meshes need an explicit bound: three cannot infer one from instance
  // matrices, so frustum culling would otherwise drop the whole set.
  const bounds = useMemo(() => {
    const centre = new THREE.Vector3(0, TREE_HEIGHT / 2, 0);
    let radius = 0;
    for (const p of GARLAND_POINTS) {
      const d = Math.hypot(p[0], p[1] - centre.y, p[2]);
      if (d > radius) radius = d;
    }
    return new THREE.Sphere(centre, radius + GLOW_SIZE);
  }, []);

  const track = useMemo<Track>(
    () => ({
      core: new Float32Array(LIGHT_COUNT * 3).fill(-1),
      glow: new Float32Array(LIGHT_COUNT * 3).fill(-1),
      yaw: new Float32Array(LIGHT_COUNT).fill(1e9),
    }),
    [],
  );

  const coreRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);
  const starMeshRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Group>(null);

  const glints = QUALITY[quality].ornamentGlints;

  // Matrices and instanceColor buffers are created here, before the first render,
  // so the shader compiles with instancing colour already enabled.
  useLayoutEffect(() => {
    const core = coreRef.current;
    const glow = glowRef.current;
    if (!core || !glow) return;

    for (let i = 0; i < LIGHT_COUNT; i++) {
      const p = GARLAND_POINTS[i];
      writeMatrix(core, i, p[0], p[1], p[2], 0, 1);
      writeMatrix(glow, i, p[0], p[1], p[2], 0, 1);
      core.setColorAt(i, COLD);
      glow.setColorAt(i, HALO_OFF);
    }

    core.instanceMatrix.needsUpdate = true;
    glow.instanceMatrix.needsUpdate = true;
    if (core.instanceColor) core.instanceColor.needsUpdate = true;
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
    core.boundingSphere = bounds;
    glow.boundingSphere = bounds;
  }, [bounds]);

  useFrame((state) => {
    const core = coreRef.current;
    const glow = glowRef.current;
    const star = starMeshRef.current;
    const halo = haloRef.current;
    if (!core || !glow || !star || !halo) return;

    const t = state.clock.elapsedTime;
    const cam = state.camera.position;
    const lit = clamp01(lightsRef.current);
    const grow = Math.max(GROW_MIN, clamp01(starRef.current));

    const { hFrac, rampFrom, baseRGB } = lightData;
    let coreDirty = false;
    let glowDirty = false;

    for (let i = 0; i < LIGHT_COUNT; i++) {
      // Lights ramp up as the sweep passes their height, base to crown.
      const h = hFrac[i];
      const from = rampFrom[i];
      const ramp = clamp01((lit - from) / (h - from));

      // Twinkle applies only to lit lights, so unlit ones stay dark. The glint
      // is a sharper second term, on the high-quality tier only.
      let tw = 1 + TWINKLE_DEPTH * Math.sin(t * TWINKLE_RATE + i * 1.7);
      if (glints) {
        tw += GLINT_DEPTH * Math.pow(Math.max(0, Math.sin(t * GLINT_RATE + i * 2.9)), 6);
      }

      const k = i * 3;
      const br = baseRGB[k];
      const bg = baseRGB[k + 1];
      const bb = baseRGB[k + 2];

      // Core: cold when unlit, tinted when lit. Glow: additive, so unlit = black.
      const cr = COLD.r + (br * tw - COLD.r) * ramp;
      const cg = COLD.g + (bg * tw - COLD.g) * ramp;
      const cb = COLD.b + (bb * tw - COLD.b) * ramp;
      if (changed(track.core, k, cr, cg, cb)) {
        scratchCore.setRGB(cr, cg, cb);
        core.setColorAt(i, scratchCore);
        remember(track.core, k, cr, cg, cb);
        coreDirty = true;
      }

      const gr = br * tw * ramp;
      const gg = bg * tw * ramp;
      const gb = bb * tw * ramp;
      if (changed(track.glow, k, gr, gg, gb)) {
        scratchGlow.setRGB(gr, gg, gb);
        glow.setColorAt(i, scratchGlow);
        remember(track.glow, k, gr, gg, gb);
        glowDirty = true;
      }

      // Glow quads billboard about Y toward the camera, in world space.
      const p = GARLAND_POINTS[i];
      const yaw = Math.atan2(cam.x - (BX + p[0]), cam.z - (BZ + p[2]));
      if (Math.abs(yaw - track.yaw[i]) > HALO_EPS) {
        track.yaw[i] = yaw;
        writeMatrix(glow, i, p[0], p[1], p[2], yaw, 1);
        glowDirty = true;
      }
    }

    if (coreDirty && core.instanceColor) core.instanceColor.needsUpdate = true;
    if (glowDirty) {
      if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
      glow.instanceMatrix.needsUpdate = true;
    }

    // Star. Its visible flag is never touched: it grows from a tiny scale instead,
    // which reads as the star coming into existence. It spins, and nothing else does.
    star.scale.setScalar(grow);
    star.rotation.y = t * STAR_SPIN;

    // Star glow and streaks share one group, so a single scale and billboard
    // yaw cover them. The shared haloAdditive material is left untouched.
    halo.scale.setScalar(grow);
    halo.rotation.y = Math.atan2(cam.x - BX, cam.z - BZ);
  });

  return (
    <group position={[BX, BY, BZ]}>
      <mesh geometry={geos.body} material={getMaterial('pine')} />

      <instancedMesh
        ref={coreRef}
        args={[geos.light, getMaterial('emitterWhite'), LIGHT_COUNT]}
      />
      <instancedMesh
        ref={glowRef}
        args={[geos.glow, getMaterial('haloAdditive'), LIGHT_COUNT]}
      />

      <mesh
        ref={starMeshRef}
        geometry={geos.star}
        material={getMaterial('emitterCream')}
        position={[0, STAR_Y, 0]}
      />

      <group ref={haloRef} position={[0, STAR_Y, 0]}>
        <mesh geometry={geos.starGlow} material={getMaterial('haloAdditive')} />
        {/* The star is the only object in the world with anamorphic streaks,
            which is why it reads as the hero light. Do not add them elsewhere. */}
        {STREAK_ANGLES.map((angle) => (
          <mesh
            key={angle}
            geometry={geos.streak}
            material={getMaterial('haloAdditive')}
            rotation={[0, 0, angle]}
          />
        ))}
      </group>
    </group>
  );
}
