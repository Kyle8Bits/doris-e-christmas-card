// Deterministic placement data. Pure: this module must NOT import three or React.

import {
  LANDMARKS,
  LOOKBACK_EXCLUSION,
  PATH_POINTS,
  SQUARE_LANTERN_EXCLUSION,
  TREE_CORRIDOR_HALF_WIDTH,
  terrainHeight,
} from '../config/world';
import { QUALITY } from '../config/quality';
import type { QualityTier, Vec3T } from '../config/types';

export interface Placement {
  position: Vec3T;
  rotationY: number;
  scale: number;
  variant: number;
  seed: number;
}

/** Tree candidates to generate before tier culling. Caller-facing constant. */
export const PINE_COUNT = 1000;

const PINE_SEED = 0x2c4a91;
const PATH_SAMPLES = 300;
const PATH_LANTERN_COUNT = 14;
const PATH_LANTERN_LATERAL = 2.6;
const SQUARE_LANTERN_COUNT = 10;
const SQUARE_LANTERN_RADIUS = 15;
const SQUARE_CLEARANCE = LANDMARKS.squareRadius + 4;
const FAR_BAND_M = 25;
const Z_MIN = -250;
const Z_MAX = 20;

/* ─────────── seeded PRNG ─────────── */

/** Tiny seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/* ─────────── path approximation ─────────── */

interface PathData {
  readonly pts: readonly Vec3T[];
  readonly arc: readonly number[];
  readonly total: number;
}

function catmullRom(p0: Vec3T, p1: Vec3T, p2: Vec3T, p3: Vec3T, t: number): Vec3T {
  const t2 = t * t;
  const t3 = t2 * t;
  const out = [0, 0, 0] as [number, number, number];
  for (let i = 0; i < 3; i++) {
    out[i] =
      0.5 *
      (2 * p1[i] +
        (-p0[i] + p2[i]) * t +
        (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
        (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
  }
  return out;
}

let pathData: PathData | null = null;

/** Lazily samples the path into ~300 linear segments (uniform Catmull-Rom). */
function getPath(): PathData {
  if (pathData) return pathData;
  const P = PATH_POINTS;
  const spans = P.length - 1;
  const perSpan = Math.ceil(PATH_SAMPLES / spans);
  const pts: Vec3T[] = [];
  for (let s = 0; s < spans; s++) {
    const p0 = P[Math.max(0, s - 1)];
    const p1 = P[s];
    const p2 = P[s + 1];
    const p3 = P[Math.min(spans, s + 2)];
    for (let k = 0; k < perSpan; k++) {
      pts.push(catmullRom(p0, p1, p2, p3, k / perSpan));
    }
  }
  pts.push(P[P.length - 1]);

  const arc: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    arc.push(arc[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const total = arc[arc.length - 1] || 1;
  pathData = { pts, arc, total };
  return pathData;
}

/** Point on the path at normalised arc length u in [0, 1]. */
export function pathPointAt(u: number): Vec3T {
  const { pts, arc, total } = getPath();
  const target = clamp(u, 0, 1) * total;
  let lo = 0;
  let hi = arc.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arc[mid] <= target) lo = mid;
    else hi = mid;
  }
  const a = arc[lo];
  const b = arc[hi];
  const t = b > a ? (target - a) / (b - a) : 0;
  const p = pts[lo];
  const q = pts[hi];
  return [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
}

/** Shortest XZ distance from (x, z) to the sampled path. */
export function distanceToPath(x: number, z: number): number {
  const { pts } = getPath();
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? clamp(((x - a[0]) * dx + (z - a[2]) * dz) / len2, 0, 1) : 0;
    const px = a[0] + dx * t - x;
    const pz = a[2] + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** The path's X at a given Z. The path is monotonic in Z (journey runs toward -Z). */
function pathXAtZ(z: number): number {
  const { pts } = getPath();
  if (z >= pts[0][2]) return pts[0][0];
  if (z <= pts[pts.length - 1][2]) return pts[pts.length - 1][0];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (a[2] >= z && z >= b[2]) {
      const dz = a[2] - b[2];
      const t = dz !== 0 ? (a[2] - z) / dz : 0;
      return a[0] + (b[0] - a[0]) * t;
    }
  }
  return pts[0][0];
}

/* ─────────── trees ─────────── */

function treeExcluded(x: number, z: number, dist: number): boolean {
  // Corridor: keeps Scene 01 travel from becoming whip-pan clutter.
  if (dist < TREE_CORRIDOR_HALF_WIDTH) return true;

  // Ridge line of sight back to the bridge (Scene 03).
  const L = LOOKBACK_EXCLUSION;
  if (x >= L.minX && x <= L.maxX && z >= L.minZ && z <= L.maxZ) return true;

  // Stay inside the world's flat core.
  if (Math.abs(x) > LANDMARKS.worldHalfX - 2) return true;

  // River and bridge approaches: no trees standing in the ice.
  if (Math.abs(x) < 12 && z < -58 && z > -84) return true;

  // Clear ground around the village square.
  const dx = x - LANDMARKS.squareCentre[0];
  const dz = z - LANDMARKS.squareCentre[2];
  if (dx * dx + dz * dz < SQUARE_CLEARANCE * SQUARE_CLEARANCE) return true;

  return false;
}

const pineCache = new Map<string, Placement[]>();

/**
 * Tree placements along the whole journey (z from +20 to -250).
 * Deterministic: the same count and tier always yield the same list.
 * At tiers with treeFarBandScale < 1, only the far band (> 25 m from the path)
 * is thinned; the near band is untouched.
 */
export function pinePlacements(count: number, tier: QualityTier): Placement[] {
  const key = `${count}|${tier}`;
  const hit = pineCache.get(key);
  if (hit) return hit;

  const rng = mulberry32(PINE_SEED);
  const accepted: Placement[] = [];
  const far: number[] = [];
  const maxAttempts = count * 40;

  for (let attempt = 0; attempt < maxAttempts && accepted.length < count; attempt++) {
    const z = Z_MIN + rng() * (Z_MAX - Z_MIN);
    const side = rng() < 0.5 ? -1 : 1;
    // Mostly in the 6-40 m band; a quarter of trees sit in the far half of it.
    const offset = rng() < 0.75 ? 6 + rng() * 19 : 25 + rng() * 15;
    const x = pathXAtZ(z) + side * offset;
    const dist = distanceToPath(x, z);

    const roll = rng();
    const variant = roll < 0.5 ? 0 : roll < 0.8 ? 1 : 2; // 50% standard, 30% hero, 20% thin
    const scale = 0.85 + rng() * 0.4;
    const rotationY = rng() * Math.PI * 2;
    const seed = Math.floor(rng() * 0x7fffffff);

    if (treeExcluded(x, z, dist)) continue;

    if (dist > FAR_BAND_M) far.push(accepted.length);
    accepted.push({ position: [x, terrainHeight(x, z), z], rotationY, scale, variant, seed });
  }

  let result = accepted;
  const keepFar = Math.round(far.length * QUALITY[tier].treeFarBandScale);
  if (keepFar < far.length) {
    const drop = new Set(far.slice(keepFar));
    result = accepted.filter((_, i) => !drop.has(i));
  }

  pineCache.set(key, result);
  return result;
}

/* ─────────── lanterns ─────────── */

function lanternAt(u: number, side: number): { x: number; y: number; z: number } {
  const p = pathPointAt(u);
  const a = pathPointAt(u - 0.002);
  const b = pathPointAt(u + 0.002);
  const tx = b[0] - a[0];
  const tz = b[2] - a[2];
  const len = Math.hypot(tx, tz) || 1;
  const nx = -tz / len;
  const nz = tx / len;
  const x = p[0] + nx * side * PATH_LANTERN_LATERAL;
  const z = p[2] + nz * side * PATH_LANTERN_LATERAL;
  return { x, y: terrainHeight(x, z), z };
}

let lanternCache: Placement[] | null = null;

/**
 * 14 lanterns along the path, alternating sides, plus 10 around the village
 * square. Square lanterns avoid the Scene 06 orbit arc.
 */
export function lanternPlacements(): Placement[] {
  if (lanternCache) return lanternCache;
  const out: Placement[] = [];

  for (let i = 0; i < PATH_LANTERN_COUNT; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    let u = (i + 0.5) / PATH_LANTERN_COUNT;
    let s = lanternAt(u, side);
    // Over the river a lantern would stand in the ice; nudge along the path
    // until it lands on ground.
    for (let k = 1; k <= 40 && s.y < -1; k++) {
      u += 0.005;
      s = lanternAt(u, side);
    }
    out.push({ position: [s.x, s.y, s.z], rotationY: 0, scale: 1, variant: 0, seed: i });
  }

  const cx = LANDMARKS.squareCentre[0];
  const cz = LANDMARKS.squareCentre[2];
  // Free arc = full circle minus the excluded [minAngle, maxAngle] sector.
  const excludedStart = SQUARE_LANTERN_EXCLUSION.minAngleDeg;
  const excludedEnd = SQUARE_LANTERN_EXCLUSION.maxAngleDeg;
  const freeSpan = 360 - (excludedEnd - excludedStart);
  const step = freeSpan / SQUARE_LANTERN_COUNT;

  for (let k = 0; k < SQUARE_LANTERN_COUNT; k++) {
    const deg = excludedEnd + (k + 0.5) * step;
    const norm = ((deg % 360) + 360) % 360;
    if (norm >= excludedStart && norm <= excludedEnd) continue; // guard, never hit
    const rad = (deg * Math.PI) / 180;
    const x = cx + SQUARE_LANTERN_RADIUS * Math.cos(rad);
    const z = cz + SQUARE_LANTERN_RADIUS * Math.sin(rad);
    out.push({
      position: [x, terrainHeight(x, z), z],
      rotationY: 0,
      scale: 1,
      variant: 0,
      seed: 100 + k,
    });
  }

  lanternCache = out;
  return out;
}
