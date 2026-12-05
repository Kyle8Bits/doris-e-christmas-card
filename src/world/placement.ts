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
import { COTTAGES } from './geometry/cottageSpec';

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

  // River and bridge approaches: no trees standing in the ice. The river spans
  // the world in X, so this is a band in Z only; an X-bounded test here was
  // what let trees grow out of the ice once the channel was widened.
  if (z < -60 && z > -81) return true;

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

/* ═══════════════════════════════════════════════════════════════════════════
 * Phase 3b — the village half of the world.
 * ═══════════════════════════════════════════════════════════════════════════ */

const HALF_PI = Math.PI / 2;

const COTTAGE_SEED = 0x51d37b;
const PROP_SEED = 0x9ab415;
const RELIEF_SEED = 0x3f70c2;

/** Decals beyond this distance from the path are in fog; drawing them is waste. */
const DECAL_PATH_LIMIT = 30;

export type CottageZone = 'street' | 'square' | 'background';

export interface CottagePlacement extends Placement {
  readonly zone: CottageZone;
}

/** One lit pane, already resolved to world space. */
export interface WindowSlot {
  readonly position: Vec3T;
  /** Facing rotation about Y for a quad whose un-rotated normal is +Z. */
  readonly yaw: number;
  readonly zone: CottageZone;
  readonly cottage: number;
}

/** One chimney mouth, world space. */
export interface SmokeSlot {
  readonly position: Vec3T;
  readonly zone: CottageZone;
}

export interface ReliefPlacement {
  readonly position: Vec3T;
  readonly radius: number;
  readonly height: number;
  readonly rotationY: number;
  readonly seed: number;
}

export interface ShadowDecal {
  readonly position: Vec3T;
  readonly radius: number;
}

/* ─────────── cottages ─────────── */

/** Street rows: z and side, laid out from the gate down to the square. */
const STREET_ROWS: readonly (readonly [number, number])[] = [
  [-158, -1],
  [-159.5, 1],
  [-164, -1],
  [-166, 1],
  [-170.5, -1],
  [-172, 1],
  [-176.5, -1],
  [-178, 1],
  [-182.5, -1],
  [-184, 1],
  [-188, -1],
];

let cottageCache: CottagePlacement[] | null = null;

/**
 * 22 cottages: 11 lining the street, 7 ringing the square, 4 in the background.
 *
 * Street cottages face the street axis (x = 0), square cottages face the square
 * centre, background cottages face roughly up the valley. Facing matters: the
 * lit windows are on the front and two sides, so a cottage turned the wrong way
 * shows the recipient its blank back wall at the warmest moment of the piece.
 */
export function cottagePlacements(): CottagePlacement[] {
  if (cottageCache) return cottageCache;
  const rng = mulberry32(COTTAGE_SEED);
  const out: CottagePlacement[] = [];

  // Street: front faces the x = 0 axis.
  STREET_ROWS.forEach(([z, side], i) => {
    const x = side * (7.5 + rng() * 5.5);
    const jitterZ = z + (rng() - 0.5) * 1.4;
    // Front is local +Z. Rotating by +90 deg sends it to +X, by -90 deg to -X.
    const rotationY = (side < 0 ? HALF_PI : -HALF_PI) + (rng() - 0.5) * 0.18;
    out.push({
      position: [x, terrainHeight(x, jitterZ), jitterZ],
      rotationY,
      scale: 0.94 + rng() * 0.16,
      variant: i % 3,
      seed: Math.floor(rng() * 0x7fffffff),
      zone: 'street',
    });
  });

  // Square: a ring outside the Scene 06 orbit, each facing the centre.
  const cx = LANDMARKS.squareCentre[0];
  const cz = LANDMARKS.squareCentre[2];
  const SQUARE_COUNT = 7;
  for (let k = 0; k < SQUARE_COUNT; k++) {
    // Spread over the far three-quarters so the street mouth stays open.
    const deg = -60 + (k / (SQUARE_COUNT - 1)) * 250;
    const rad = (deg * Math.PI) / 180;
    const radius = 21 + rng() * 3.5;
    const x = cx + radius * Math.cos(rad);
    const z = cz + radius * Math.sin(rad);
    out.push({
      position: [x, terrainHeight(x, z), z],
      // Front (+Z) points at the centre.
      rotationY: Math.atan2(cx - x, cz - z),
      scale: 0.9 + rng() * 0.2,
      variant: k % 3,
      seed: Math.floor(rng() * 0x7fffffff),
      zone: 'square',
    });
  }

  // Background: small, behind the square, silhouette only.
  for (let k = 0; k < 4; k++) {
    const x = -34 + k * 22 + (rng() - 0.5) * 6;
    const z = -222 - rng() * 16;
    out.push({
      position: [x, terrainHeight(x, z), z],
      rotationY: Math.PI * (0.85 + rng() * 0.3),
      scale: 0.82 + rng() * 0.14,
      variant: 2,
      seed: Math.floor(rng() * 0x7fffffff),
      zone: 'background',
    });
  }

  cottageCache = out;
  return out;
}

/* ─────────── windows and chimneys, derived from the cottages ─────────── */

function rotateY(p: Vec3T, yaw: number, scale: number): Vec3T {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const x = p[0] * scale;
  const z = p[2] * scale;
  return [x * c + z * s, p[1] * scale, -x * s + z * c];
}

let windowCache: WindowSlot[] | null = null;

/**
 * Every lit pane in the world, ordered street -> square -> background.
 *
 * The environment layer illuminates them by index with a stagger, so index
 * order IS the choreography: reordering this list changes how scene 05 reads.
 */
export function windowSlots(): WindowSlot[] {
  if (windowCache) return windowCache;
  const out: WindowSlot[] = [];
  const cottages = cottagePlacements();
  const ZONES: readonly CottageZone[] = ['street', 'square', 'background'];

  for (const zone of ZONES) {
    cottages.forEach((cot, ci) => {
      if (cot.zone !== zone) return;
      const spec = COTTAGES[cot.variant];
      for (const anchor of spec.windows) {
        const local = rotateY(anchor.pos, cot.rotationY, cot.scale);
        out.push({
          position: [
            cot.position[0] + local[0],
            cot.position[1] + local[1],
            cot.position[2] + local[2],
          ],
          yaw: anchor.yaw + cot.rotationY,
          zone,
          cottage: ci,
        });
      }
    });
  }

  windowCache = out;
  return out;
}

let smokeCache: SmokeSlot[] | null = null;

/** One emitter per cottage chimney, in cottage order. */
export function smokeSlots(): SmokeSlot[] {
  if (smokeCache) return smokeCache;
  const out: SmokeSlot[] = [];
  for (const cot of cottagePlacements()) {
    const ch = COTTAGES[cot.variant].chimney;
    const local = rotateY([ch.x, ch.top, ch.z], cot.rotationY, cot.scale);
    out.push({
      position: [
        cot.position[0] + local[0],
        cot.position[1] + local[1],
        cot.position[2] + local[2],
      ],
      zone: cot.zone,
    });
  }
  smokeCache = out;
  return out;
}

/* ─────────── snowmen and presents ─────────── */

let snowmanCache: Placement[] | null = null;

/** Three, on the street, set back from the path so the camera passes them. */
export function snowmanPlacements(): Placement[] {
  if (snowmanCache) return snowmanCache;
  const rng = mulberry32(PROP_SEED);
  const spots: readonly (readonly [number, number])[] = [
    [-5.2, -162],
    [4.8, -174],
    [-4.6, -186],
  ];
  snowmanCache = spots.map(([x, z], i) => ({
    position: [x, terrainHeight(x, z), z] as Vec3T,
    rotationY: rng() * Math.PI * 2,
    scale: 0.92 + rng() * 0.18,
    variant: i,
    seed: Math.floor(rng() * 0x7fffffff),
  }));
  return snowmanCache;
}

let presentCache: Placement[] | null = null;

/**
 * 30 presents: 22 ringing the big tree just outside its base radius, 8 beside
 * cottage doors along the street. The ring stays inside radius 6.5 so the
 * Scene 06 orbit at 13.5 never grazes one.
 */
export function presentPlacements(): Placement[] {
  if (presentCache) return presentCache;
  const rng = mulberry32(PROP_SEED ^ 0x77);
  const out: Placement[] = [];

  const tx = LANDMARKS.bigTreeBase[0];
  const tz = LANDMARKS.bigTreeBase[2];
  for (let k = 0; k < 22; k++) {
    const rad = (k / 22) * Math.PI * 2 + rng() * 0.2;
    const radius = LANDMARKS.bigTreeBaseRadius + 0.4 + rng() * 1.6;
    const x = tx + radius * Math.cos(rad);
    const z = tz + radius * Math.sin(rad);
    out.push({
      position: [x, terrainHeight(x, z), z],
      rotationY: rng() * Math.PI * 2,
      scale: 0.7 + rng() * 0.7,
      variant: Math.floor(rng() * 4),
      seed: Math.floor(rng() * 0x7fffffff),
    });
  }

  for (let k = 0; k < 8; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    const x = side * (5.6 + rng() * 1.6);
    const z = -159 - k * 3.6 - rng() * 1.2;
    out.push({
      position: [x, terrainHeight(x, z), z],
      rotationY: rng() * Math.PI * 2,
      scale: 0.6 + rng() * 0.5,
      variant: Math.floor(rng() * 4),
      seed: Math.floor(rng() * 0x7fffffff),
    });
  }

  presentCache = out;
  return out;
}

/* ─────────── hills and mountains ─────────── */

let hillCache: ReliefPlacement[] | null = null;

/**
 * Six hills flanking the descent, |x| = 28..42, z = -128..-150, 6-14 m tall.
 * They frame the village approach in scene 04 and must not intrude on the
 * sightline, so none crosses |x| = 26.
 */
export function hillPlacements(): ReliefPlacement[] {
  if (hillCache) return hillCache;
  const rng = mulberry32(RELIEF_SEED);
  const out: ReliefPlacement[] = [];
  for (let k = 0; k < 6; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    const x = side * (28 + rng() * 14);
    const z = -128 - (k >> 1) * 8 - rng() * 6;
    out.push({
      position: [x, terrainHeight(x, z) - 1.5, z],
      radius: 14 + rng() * 10,
      height: 6 + rng() * 8,
      rotationY: rng() * Math.PI * 2,
      seed: Math.floor(rng() * 0x7fffffff),
    });
  }
  hillCache = out;
  return out;
}

let mountainCache: ReliefPlacement[] | null = null;

/**
 * Seven peaks on a ring about (0, -100), radius 300-430, 60-110 m tall,
 * weighted toward -Z, which is the half the camera looks at for eight of the
 * nine scenes. They close the horizon; `fog: false` on their material is what
 * makes them read as haze rather than as geometry.
 */
export function mountainPlacements(): ReliefPlacement[] {
  if (mountainCache) return mountainCache;
  const rng = mulberry32(RELIEF_SEED ^ 0x1234);
  // Degrees CCW from +X in the XZ plane. 180 is -X, 270 is -Z.
  const bearings = [205, 238, 266, 292, 318, 160, 10];
  mountainCache = bearings.map((deg, k) => {
    const rad = (deg * Math.PI) / 180;
    const radius =
      LANDMARKS.mountainRingInner +
      rng() * (LANDMARKS.mountainRingOuter - LANDMARKS.mountainRingInner);
    const x = radius * Math.cos(rad);
    const z = -100 + radius * Math.sin(rad);
    return {
      position: [x, -8, z] as Vec3T,
      radius: 95 + rng() * 60,
      height: 60 + rng() * 50,
      rotationY: rng() * Math.PI * 2,
      seed: k,
    };
  });
  return mountainCache;
}

/* ─────────── contact shadows ─────────── */

/** Decal radius for a pine, by variant: standard, hero, thin. */
const PINE_DECAL = [2.3, 3.5, 1.6];

const decalCache = new Map<QualityTier, ShadowDecal[]>();

/**
 * One flat multiply-blended quad per object, 0.02 m above the ground.
 *
 * With no shadow map this is the only thing stopping every object from looking
 * like it is floating, which is the failure mode that kills unshadowed low-poly
 * scenes. Pines further than 30 m from the path are skipped: their decals sit
 * behind enough fog to be invisible.
 */
export function contactShadowPlacements(tier: QualityTier): ShadowDecal[] {
  const hit = decalCache.get(tier);
  if (hit) return hit;
  const out: ShadowDecal[] = [];
  const lift = 0.02;

  for (const p of pinePlacements(PINE_COUNT, tier)) {
    if (distanceToPath(p.position[0], p.position[2]) > DECAL_PATH_LIMIT) continue;
    out.push({
      position: [p.position[0], p.position[1] + lift, p.position[2]],
      radius: PINE_DECAL[p.variant] * p.scale,
    });
  }

  for (const p of lanternPlacements()) {
    out.push({
      position: [p.position[0], p.position[1] + lift, p.position[2]],
      radius: 0.75,
    });
  }

  for (const c of cottagePlacements()) {
    const spec = COTTAGES[c.variant];
    out.push({
      position: [c.position[0], c.position[1] + lift, c.position[2]],
      radius: Math.max(spec.width, spec.depth) * 0.68 * c.scale,
    });
  }

  for (const s of snowmanPlacements()) {
    out.push({
      position: [s.position[0], s.position[1] + lift, s.position[2]],
      radius: 1.15 * s.scale,
    });
  }

  for (const g of presentPlacements()) {
    out.push({
      position: [g.position[0], g.position[1] + lift, g.position[2]],
      radius: 0.7 * g.scale,
    });
  }

  // The big tree gets one large decal of its own.
  const tx = LANDMARKS.bigTreeBase[0];
  const tz = LANDMARKS.bigTreeBase[2];
  out.push({
    position: [tx, terrainHeight(tx, tz) + lift, tz],
    radius: LANDMARKS.bigTreeBaseRadius * 1.5,
  });

  decalCache.set(tier, out);
  return out;
}

/* ────────────────────────── patronuses ──────────────────────────
 *
 * Five creatures of light, each placed so that it is in frame when the camera
 * has STOPPED, not glimpsed while it sweeps past.
 *
 * The first attempt scored positions along each camera path, which is why a
 * rabbit ended up sitting on the road the camera drives down and a bear ended
 * up behind a cottage. These were found instead by sampling only the settled
 * end pose of each scene and rejecting a candidate unless it is:
 *   - inside the frame, which on a portrait phone is a half-horizontal field of
 *     only 12-17 degrees and far narrower than it feels when authoring;
 *   - 10-52 m away, banded per species so each subtends a readable angle;
 *   - at least 3.5 m clear of the camera route, this scene's and the next;
 *   - unoccluded, by line of sight sampled against the terrain, every cottage
 *     and every pine.
 *
 * Two findings shaped the result. Scene 04 looks straight down the route Scene
 * 05 will drive, so nothing close to it is ever both framed and off-route - the
 * stag stands 35 m out instead, which it can carry because it is the tallest.
 * And Scenes 02 and 03 look at the same stretch of river from opposite ends, so
 * the only spot either can show is the ice; rather than stand two animals two
 * metres apart there, the doe takes it alone and is seen twice - once crossing,
 * once looking back from the ridge. That is better than two creatures.
 *
 * Life-size. At these distances the rabbit is the one that suffers for it,
 * reading around 25 px tall; the other four are 40 px or more.
 */
export type PatronusSpecies = 'rabbit' | 'fox' | 'doe' | 'stag' | 'bear';

export interface PatronusPlacement {
  species: PatronusSpecies;
  position: Vec3T;
  /** Body heading. Set three-quarter to the viewer, so the silhouette reads and
   *  the head turn is a turn rather than a creature already facing front. */
  rotationY: number;
  scale: number;
  /** Seconds between grazes, so the five are never in step. */
  grazePeriod: number;
  /** Distance at which it stops grazing and watches, in metres. Always wider
   *  than the measured viewing distance, so it is already watching by the time
   *  the camera settles. */
  noticeRange: number;
  seed: number;
}

/** species, position, the settled eye that frames it, graze period, notice range. */
const PATRONUS_SPOTS: readonly (readonly [
  PatronusSpecies,
  Vec3T,
  Vec3T,
  number,
  number,
])[] = [
  // Unchanged: these three were never reported wrong, so they stay exactly
  // where they were first placed.
  ['fox', [1.2, 0.0, -48.0], [7.0, 1.55, -22.0], 6.5, 26],
  ['doe', [5.6, -0.9, -62.8], [-3.2, 11.4, -99.0], 7.5, 44],
  ['stag', [2.7, 2.5, -87.6], [-1.0, 9.2, -124.0], 9.0, 44],

  // Moved. Both sat 5-6 m from where their scene's camera comes to rest, which
  // put them roughly 45 degrees off a 17-degree frame: out of shot when the
  // camera stopped, and swept past at close range while it travelled. Both are
  // now measured in frame and with a clear line of sight at the settled pose.
  ['rabbit', [5.5, 0.0, -37.9], [7.0, 1.55, -22.0], 5.5, 24],
  ['bear', [0.4, 0.0, -185.1], [0.0, 1.7, -171.0], 8.0, 22],
];

/** Three-quarter rather than broadside or head-on. */
const THREE_QUARTER = 1.15;

let patronusCache: PatronusPlacement[] | null = null;

export function patronusPlacements(): PatronusPlacement[] {
  if (patronusCache) return patronusCache;
  const rng = mulberry32(PROP_SEED ^ 0x9e37);

  patronusCache = PATRONUS_SPOTS.map(([species, position, eye, grazePeriod, noticeRange]) => ({
    species,
    position,
    rotationY: Math.atan2(eye[0] - position[0], eye[2] - position[2]) + THREE_QUARTER,
    scale: 1.0,
    grazePeriod,
    noticeRange,
    seed: Math.floor(rng() * 0x7fffffff),
  }));
  return patronusCache;
}
