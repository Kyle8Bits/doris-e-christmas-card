import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { PATH_WIDTH, terrainHeight } from '../../config/world';
import type { QualityTier } from '../../config/types';
import { QUALITY } from '../../config/quality';
import { getMaterial } from '../materials/registry';
import { PINE_COUNT, distanceToPath, pinePlacements } from '../placement';
import type { Placement } from '../placement';

/* Near terrain footprint. Centre z is -70 (the river), so the strip spans
 * z -220..80 and covers the whole journey. */
const NEAR_W = 140;
const NEAR_D = 300;
const NEAR_CENTRE_Z = -70;
const NEAR_MIN_X = -70;
const NEAR_MAX_X = 70;
const NEAR_MIN_Z = -220;
const NEAR_MAX_Z = 80;

/* Ambient occlusion buckets. */
const AO_CELL = 10;
const AO_RADIUS = 3.6;
const AO_STRENGTH = 0.5;

const SNOW = new THREE.Color(C.snow);
const MUTED = new THREE.Color(C.winterMuted);
const DEEP = new THREE.Color(C.winterDeep);
const WHITE = new THREE.Color(1, 1, 1);
const scratch = new THREE.Color();

/* ─────────── ground noise ─────────── */

function hash(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Two octaves, amplitude <= 0.23 m. Tapered to zero at the near-strip edge so
 *  it matches the apron exactly there. */
function groundNoise(x: number, z: number): number {
  const edge = Math.min(NEAR_MAX_X - Math.abs(x), z - NEAR_MIN_Z, NEAR_MAX_Z - z);
  const taper = clamp01(edge / 6);
  const n = 0.15 * valueNoise(x / 4.1, z / 4.1) + 0.08 * valueNoise(x / 1.7 + 31.7, z / 1.7 - 17.3);
  return n * taper;
}

/** Ground height used by the near terrain mesh and by anything that must sit
 *  on it (the snow path). Includes the noise, so it matches the mesh exactly. */
export function groundHeight(x: number, z: number): number {
  return terrainHeight(x, z) + groundNoise(x, z);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ─────────── ambient occlusion ─────────── */

type Occluders = Map<number, number[]>;

function cellKey(ix: number, iz: number): number {
  return (ix + 512) * 1024 + (iz + 512);
}

function buildOccluders(placements: readonly Placement[]): Occluders {
  const map: Occluders = new Map();
  for (const p of placements) {
    const key = cellKey(Math.floor(p.position[0] / AO_CELL), Math.floor(p.position[2] / AO_CELL));
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    arr.push(p.position[0], p.position[2]);
  }
  return map;
}

/** 0..1 occlusion from nearby trees. Checks only the 3x3 buckets around the point. */
function occlusionAt(occ: Occluders, x: number, z: number): number {
  const ix = Math.floor(x / AO_CELL);
  const iz = Math.floor(z / AO_CELL);
  let best = 0;
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      const arr = occ.get(cellKey(ix + di, iz + dj));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k += 2) {
        const dx = x - arr[k];
        const dz = z - arr[k + 1];
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < AO_RADIUS) {
          const v = 1 - d / AO_RADIUS;
          if (v > best) best = v;
        }
      }
    }
  }
  return best;
}

/* ─────────── vertex colours ─────────── */

function paintGround(g: THREE.BufferGeometry, occ: Occluders): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // Base snow, darkened by slope so steep faces read as bare ground.
    scratch.copy(SNOW);
    const gx = (terrainHeight(x + 0.6, z) - terrainHeight(x - 0.6, z)) / 1.2;
    const gz = (terrainHeight(x, z + 0.6) - terrainHeight(x, z - 0.6)) / 1.2;
    const steep = Math.min(1, Math.hypot(gx, gz) / 0.6);
    scratch.lerp(MUTED, steep * 0.7);

    // Brighten the road so it reads through the forest.
    const d = distanceToPath(x, z);
    if (d < PATH_WIDTH) scratch.lerp(WHITE, 0.35 * (1 - d / PATH_WIDTH));

    // Tree occlusion.
    scratch.lerp(DEEP, AO_STRENGTH * occlusionAt(occ, x, z));

    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/* ─────────── geometry ─────────── */

function buildNear(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(NEAR_W, NEAR_D, 40, 110);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, NEAR_CENTRE_Z);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/*
 * The apron is NOT a single PlaneGeometry(400, 620, 24, 36). A plane would
 * overlap the near strip, and its coarse triangles would rise above the ridge
 * slope (chord error is about 1.4 m there) and show through the near mesh.
 * Instead it is a grid whose lines include every near-strip edge, with the
 * cells under the near strip dropped. Edge vertices then match the near
 * mesh exactly, and the apron uses the noise-free terrainHeight.
 */
const APRON_XS = [-200, -150, -130, -110, -70, -50, -25, 0, 25, 50, 70, 110, 130, 150, 200];
const APRON_ZS = [-380, -340, -317, -300, -260, -250, -220, -190, -160, -130, -100, -70, -40, -10, 20, 50, 80, 120, 160, 200, 240];

function inNearStrip(x: number, z: number): boolean {
  return x > NEAR_MIN_X && x < NEAR_MAX_X && z > NEAR_MIN_Z && z < NEAR_MAX_Z;
}

function buildApron(): THREE.BufferGeometry {
  const nx = APRON_XS.length;
  const nz = APRON_ZS.length;
  const positions = new Float32Array(nx * nz * 3);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = APRON_XS[ix];
      const z = APRON_ZS[iz];
      const v = (iz * nx + ix) * 3;
      positions[v] = x;
      positions[v + 1] = terrainHeight(x, z);
      positions[v + 2] = z;
    }
  }

  const indices: number[] = [];
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const cx = (APRON_XS[ix] + APRON_XS[ix + 1]) / 2;
      const cz = (APRON_ZS[iz] + APRON_ZS[iz + 1]) / 2;
      if (inNearStrip(cx, cz)) continue;
      const a = iz * nx + ix;
      const b = a + 1;
      const d = a + nx;
      const c = d + 1;
      // Winding gives +Y normals.
      indices.push(a, d, c, a, c, b);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildTerrain(quality: QualityTier): { near: THREE.BufferGeometry; apron: THREE.BufferGeometry } {
  const occ = buildOccluders(pinePlacements(PINE_COUNT, quality));
  const near = buildNear();
  paintGround(near, occ);
  const apron = buildApron();
  paintGround(apron, occ);
  return { near, apron };
}

export function Terrain({ quality }: { quality: QualityTier }): ReactElement {
  /* Keyed on the far-band scale rather than on the tier itself.
   *
   * The terrain's vertex colours bake tree occlusion, so they depend on the
   * tier only through `treeFarBandScale`, which is 1 at both high and balanced.
   * Keying the memo on `quality` meant an adaptive downgrade from high to
   * balanced regenerated 9,600 displaced vertices and re-ran the occlusion
   * pass for an identical result - a few hundred milliseconds of blocking JS
   * at the exact moment the device had just told us it was struggling. */
  const occlusionKey = QUALITY[quality].treeFarBandScale;
  const { near, apron } = useMemo(
    () => buildTerrain(quality),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [occlusionKey],
  );

  useEffect(() => {
    return () => {
      near.dispose();
      apron.dispose();
    };
  }, [near, apron]);

  const material = getMaterial('snow');
  return (
    <group>
      <mesh geometry={near} material={material} />
      <mesh geometry={apron} material={material} />
    </group>
  );
}
