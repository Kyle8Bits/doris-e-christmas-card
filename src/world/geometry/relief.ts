import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';

/*
 * Procedural relief: the hills framing the village approach and the far peaks
 * that close the horizon. Both are built once and shared. Colour is painted per
 * vertex because the mountain material is fog-free, so the depth cue has to
 * live in the vertices themselves.
 */

const HILL_Y_SCALE = 0.35;
const HILL_JITTER = 0.12;
const APEX_JITTER = 0.18;
/* Five radial segments, one height segment: 5 triangles per peak. */
const MOUNTAIN_RADIAL = 5;

const SNOW = new THREE.Color(C.snow);
const MUTED = new THREE.Color(C.winterMuted);
const DEEP = new THREE.Color(C.winterDeep);
const scratch = new THREE.Color();

/* Integer hash to [-1, 1], same mixing as Terrain.tsx, keyed by (index, salt) so
 * each axis gets an independent value. Never Math.random: the same placement
 * list must always produce the same geometry. */
function hash(i: number, salt: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(salt, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ─────────── hill ─────────── */

let hillCache: THREE.BufferGeometry | null = null;

function buildHill(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, 1);
  raw.scale(1, HILL_Y_SCALE, 1);
  // The icosahedron is non-indexed, so a corner shared by several faces exists as
  // several vertices. Re-indexing first means the jitter moves each corner once.
  // Jittering the raw vertices would tear the hill open along every seam.
  const g = mergeVertices(raw);
  raw.dispose();

  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + hash(i, 1) * HILL_JITTER;
    // Clamp rather than cull: the base ring collapses flat onto y = 0, so the hill
    // sits on the ground instead of being a half-buried ball.
    const y = Math.max(0, pos.getY(i) + hash(i, 2) * HILL_JITTER);
    const z = pos.getZ(i) + hash(i, 3) * HILL_JITTER;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;

  let top = 0;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
  g.computeVertexNormals(); // the jitter invalidated the analytic normals
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;

  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = top > 0 ? pos.getY(i) / top : 0; // 0 at the base ring, 1 at the crown
    scratch.copy(MUTED).lerp(SNOW, t);
    // Normal Y is about 0.7 at 45 degrees. Anything steeper is bare rock, not snow.
    const rock = clamp01((0.7 - normal.getY(i)) / 0.5);
    scratch.lerp(DEEP, 0.6 * rock);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

/** Unit hill: radius 1, flattened, base on y = 0. Shared and instanced by the caller. */
export function buildHillGeometry(): THREE.BufferGeometry {
  if (hillCache) return hillCache;
  hillCache = buildHill();
  return hillCache;
}

/* ─────────── mountain ─────────── */

const mountainCache = new Map<number, THREE.BufferGeometry>();

function paintMountain(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i); // unit height: 0 at the base, 1 at the apex
    // Hand-authored haze: deep at the base, muted through the middle, and only the
    // top 30% lifts toward snow. A flat colour here would read as cut-out card.
    if (t <= 0.5) scratch.copy(DEEP).lerp(MUTED, t / 0.5);
    else if (t <= 0.7) scratch.copy(MUTED);
    else scratch.copy(MUTED).lerp(SNOW, (t - 0.7) / 0.3);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

function buildMountain(seed: number): THREE.BufferGeometry {
  // Open-ended: the base sits below the terrain and is never seen.
  const g = new THREE.ConeGeometry(1, 1, MOUNTAIN_RADIAL, 1, true);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;

  // Every apex vertex sits at x = z = 0. One shared offset keeps the apex a single
  // point; per-vertex offsets would split it into five.
  const ax = hash(seed, 1) * APEX_JITTER;
  const az = hash(seed, 2) * APEX_JITTER;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) + ax);
      pos.setZ(i, pos.getZ(i) + az);
    }
  }
  pos.needsUpdate = true;

  // ConeGeometry is centred on the origin. Lifting it so the base sits at y = 0
  // makes the placement y the base and its height the true rise, so the peaks come
  // out at the 60-110 m the placement data describes.
  g.translate(0, 0.5, 0);
  g.computeVertexNormals();
  paintMountain(g);
  return g;
}

/** Unit peak (base y = 0, apex y = 1, radius 1), jittered by seed. Memoised per seed. */
export function buildMountainGeometry(seed: number): THREE.BufferGeometry {
  const hit = mountainCache.get(seed);
  if (hit) return hit;
  const g = buildMountain(seed);
  mountainCache.set(seed, g);
  return g;
}

export function disposeReliefGeometries(): void {
  if (hillCache) {
    hillCache.dispose();
    hillCache = null;
  }
  for (const g of mountainCache.values()) g.dispose();
  mountainCache.clear();
}
