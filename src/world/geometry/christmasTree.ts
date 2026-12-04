import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';
import { LANDMARKS } from '../../config/world';

/*
 * The hero tree and its crown star. Built once and memoised; ChristmasTree.tsx
 * wraps these in a group placed at LANDMARKS.bigTreeBase, so nothing here bakes
 * in world coordinates. Origin is the base centre on the ground.
 */

const HEIGHT = LANDMARKS.bigTreeHeight;
const BASE_R = LANDMARKS.bigTreeBaseRadius;
const TOP_R = 0.7;
const TIERS = 7;
const TIER_RADIAL = 10;
/** Each tier is taller than its step, so it overlaps the tier above and no gap shows. */
const TIER_H = 3.8;
/**
 * The lowest tier starts above the ground so the trunk shows beneath it. The
 * tree still tops out at HEIGHT.
 */
const SKIRT_Y0 = 1.0;
const TIER_STEP = (HEIGHT - SKIRT_Y0 - TIER_H) / (TIERS - 1);

const TRUNK_RADIAL = 6;
const TRUNK_HEIGHT = 2.0;

const GARLAND_TURNS = 6;
const GARLAND_Y0 = 1.4;
const GARLAND_Y1 = 13.2;
/** Centre-line offset outside the cone surface. Tube radius is 0.12, so the gap is 0.13. */
const GARLAND_OFFSET = 0.25;
const GARLAND_TUBE_R = 0.12;
const GARLAND_TUBULAR = 60;
const GARLAND_RADIAL = 4;
const GARLAND_LIGHTS = 120;

/** Lower fifth of the tree takes the ground occlusion. */
const BASE_AO_HEIGHT = 0.2 * HEIGHT;
const BASE_AO_DEPTH = 0.4;
/** Height below each tier's rim that gets the underside shade. */
const UNDERSIDE_BAND = 0.4;
const UNDERSIDE_DEPTH = 0.25;

const RAY_W = 0.14;
const RAY_L = 2.0;
/** Ray centres sit beyond the octahedron tip, so each ray starts inside the core. */
const RAY_CENTRE = 1.25;
/** Far-end scale. Tapers each ray to a point without a separate pyramid mesh. */
const RAY_TIP = 0.3;

const PINE = new THREE.Color(C.pine);
const SNOW = new THREE.Color(C.snow);
const DEEP = new THREE.Color(C.winterDeep);
const TRUNK_COLOUR = new THREE.Color(C.amber).multiplyScalar(0.45);
const GARLAND_COLOUR = new THREE.Color(C.pine)
  .multiplyScalar(0.75)
  .lerp(new THREE.Color(C.gold), 0.25);
const STAR_COLOUR = new THREE.Color(C.cream);
const scratch = new THREE.Color();

const UP = new THREE.Vector3(0, 1, 0);
const RAY_DIRS: readonly THREE.Vector3[] = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

interface Tier {
  readonly base: number;
  readonly radius: number;
}

const TIER_LIST: readonly Tier[] = Array.from({ length: TIERS }, (_, i) => ({
  base: SKIRT_Y0 + i * TIER_STEP,
  radius: BASE_R + ((TOP_R - BASE_R) * i) / (TIERS - 1),
}));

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
 * Pine body with the top quarter of each tier dusted toward snow. Dusting stops
 * at 0.8 rather than full snow so the tier tips still read as pine.
 * Local heights: runs before the tier is translated.
 */
function paintTier(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + TIER_H / 2) / TIER_H; // 0 at base, 1 at tip
    const dust = clamp01((t - 0.75) / 0.25) * 0.8;
    scratch.copy(PINE).lerp(SNOW, dust);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/**
 * Outer surface radius of the stacked tiers at height y. Tiers overlap, so the
 * outline is the largest tier radius that reaches y, not a single cone.
 */
function envelopeRadius(y: number): number {
  let r = 0;
  for (const tier of TIER_LIST) {
    const u = y - tier.base;
    if (u < 0 || u > TIER_H) continue;
    const at = tier.radius * (1 - u / TIER_H);
    if (at > r) r = at;
  }
  return r;
}

/**
 * The garland's centre line. It rides the tier envelope plus GARLAND_OFFSET, so
 * the tube wraps the tree instead of sinking into it. The light positions are
 * sampled from this same curve, so lights and tube cannot drift apart.
 */
class GarlandCurve extends THREE.Curve<THREE.Vector3> {
  // THREE.Curve's constructor is protected in its typings, so a subclass must
  // re-expose it before it can be instantiated.
  constructor() {
    super();
  }

  getPoint(t: number, target: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
    const y = GARLAND_Y0 + (GARLAND_Y1 - GARLAND_Y0) * t;
    const r = envelopeRadius(y) + GARLAND_OFFSET;
    const a = t * GARLAND_TURNS * Math.PI * 2;
    return target.set(Math.cos(a) * r, y, Math.sin(a) * r);
  }
}

const GARLAND_CURVE = new GarlandCurve();

/**
 * Light positions on the garland, evenly spaced by arc length. Computed once at
 * module load.
 */
export const GARLAND_POINTS: readonly [number, number, number][] = GARLAND_CURVE.getSpacedPoints(
  GARLAND_LIGHTS - 1,
).map((p): [number, number, number] => [p.x, p.y, p.z]);

/** mergeGeometries needs every part indexed or every part non-indexed. */
function flatten(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) return g;
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
}

/**
 * Hand-painted occlusion on the merged, globally positioned geometry. Two
 * effects: the lowest fifth goes dark toward the ground, and the surface just
 * below each tier's rim goes dark so the tiers read as separate skirts.
 */
function shadeTree(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    scratch.fromBufferAttribute(col, i);
    if (y < BASE_AO_HEIGHT) {
      const fade = 1 - Math.max(0, y) / BASE_AO_HEIGHT;
      scratch.lerp(DEEP, BASE_AO_DEPTH * fade);
    }
    for (const tier of TIER_LIST) {
      const d = tier.base - y;
      if (d > 0 && d < UNDERSIDE_BAND) {
        scratch.lerp(DEEP, UNDERSIDE_DEPTH * (1 - d / UNDERSIDE_BAND));
        break; // Rims are a full tier apart, so at most one band applies.
      }
    }
    col.setXYZ(i, scratch.r, scratch.g, scratch.b);
  }
  col.needsUpdate = true;
}

function buildBody(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const tier of TIER_LIST) {
    // Open-ended: the tier above covers the base, so no cap is needed.
    const g = new THREE.ConeGeometry(tier.radius, TIER_H, TIER_RADIAL, 1, true);
    paintTier(g);
    g.translate(0, tier.base + TIER_H / 2, 0);
    parts.push(g);
  }

  // Centred on SKIRT_Y0: the bottom metre shows under the lowest tier.
  const trunk = new THREE.CylinderGeometry(0.4, 0.55, TRUNK_HEIGHT, TRUNK_RADIAL, 1, true);
  paintSolid(trunk, TRUNK_COLOUR);
  trunk.translate(0, SKIRT_Y0, 0);
  parts.push(trunk);

  const garland = new THREE.TubeGeometry(
    GARLAND_CURVE,
    GARLAND_TUBULAR,
    GARLAND_TUBE_R,
    GARLAND_RADIAL,
    false,
  );
  paintSolid(garland, GARLAND_COLOUR);
  parts.push(garland);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('buildTreeBodyGeometry: merge failed');
  }
  shadeTree(merged);
  return merged;
}

let bodyCache: THREE.BufferGeometry | null = null;

/**
 * Tree body. Budget: 7 tiers x 20 + trunk 12 + garland 480 = 632 triangles.
 * Tier triangles include the zero-area apex triangles that ConeGeometry emits.
 */
export function buildTreeBodyGeometry(): THREE.BufferGeometry {
  if (!bodyCache) bodyCache = buildBody();
  return bodyCache;
}

function buildStar(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const core = flatten(new THREE.OctahedronGeometry(0.9, 0));
  paintSolid(core, STAR_COLOUR);
  parts.push(core);

  const q = new THREE.Quaternion();
  for (const dir of RAY_DIRS) {
    const ray = flatten(new THREE.BoxGeometry(RAY_W, RAY_L, RAY_W));
    // Taper the far end (local +Y) before rotating it onto the axis.
    const pos = ray.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        pos.setX(i, pos.getX(i) * RAY_TIP);
        pos.setZ(i, pos.getZ(i) * RAY_TIP);
      }
    }
    pos.needsUpdate = true;
    q.setFromUnitVectors(UP, dir);
    ray.applyQuaternion(q);
    ray.translate(dir.x * RAY_CENTRE, dir.y * RAY_CENTRE, dir.z * RAY_CENTRE);
    paintSolid(ray, STAR_COLOUR);
    parts.push(ray);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('buildStarGeometry: merge failed');
  }
  return merged;
}

let starCache: THREE.BufferGeometry | null = null;

/**
 * Crown star: an octahedron core plus six thin rays. Budget: 8 + 6 x 12 = 80
 * triangles. Origin is the star centre.
 */
export function buildStarGeometry(): THREE.BufferGeometry {
  if (!starCache) starCache = buildStar();
  return starCache;
}

/** Disposes the shared tree and star geometries. Later builds rebuild them. */
export function disposeTreeGeometries(): void {
  if (bodyCache) {
    bodyCache.dispose();
    bodyCache = null;
  }
  if (starCache) {
    starCache.dispose();
    starCache = null;
  }
}
