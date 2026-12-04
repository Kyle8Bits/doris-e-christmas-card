import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';

export type PineVariant = 'standard' | 'hero' | 'thin';

interface ConeSpec {
  readonly radius: number;
  readonly height: number;
  readonly centreY: number;
}

interface PineSpec {
  readonly radial: number;
  readonly cones: readonly ConeSpec[];
  readonly trunk: {
    readonly rTop: number;
    readonly rBottom: number;
    readonly height: number;
    readonly centreY: number;
  };
}

const TRUNK_RADIAL = 5;

const SPECS: Record<PineVariant, PineSpec> = {
  standard: {
    radial: 6,
    cones: [
      { radius: 1.6, height: 3.2, centreY: 1.6 },
      { radius: 1.2, height: 2.8, centreY: 3.4 },
      { radius: 0.8, height: 2.4, centreY: 5.2 },
    ],
    trunk: { rTop: 0.12, rBottom: 0.16, height: 1.4, centreY: 0.7 },
  },
  hero: {
    radial: 7,
    cones: [
      { radius: 2.6, height: 4.2, centreY: 3.3 },
      { radius: 2.0, height: 3.6, centreY: 5.7 },
      { radius: 1.45, height: 3.2, centreY: 8.0 },
      { radius: 0.9, height: 2.9, centreY: 11.05 },
    ],
    trunk: { rTop: 0.16, rBottom: 0.22, height: 1.6, centreY: 0.8 },
  },
  thin: {
    radial: 5,
    cones: [
      { radius: 1.1, height: 3.6, centreY: 2.8 },
      { radius: 0.7, height: 2.9, centreY: 5.05 },
    ],
    trunk: { rTop: 0.1, rBottom: 0.13, height: 1.2, centreY: 0.6 },
  },
};

const PINE = new THREE.Color(C.pine);
const SNOW = new THREE.Color(C.snow);
const DEEP = new THREE.Color(C.winterDeep);
const TRUNK_COLOUR = new THREE.Color(C.amber).multiplyScalar(0.5);
const scratch = new THREE.Color();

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

/** Pine body colour, with the top 25% of the cone's LOCAL height lerped to snow. */
function paintCone(g: THREE.BufferGeometry, height: number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) + height / 2) / height; // 0 at base, 1 at tip
    const snow = clamp01((t - 0.75) / 0.25);
    scratch.copy(PINE).lerp(SNOW, snow);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/**
 * Hand-painted ambient occlusion: the lowest 30% of the whole tree (global
 * height) is pulled toward winterDeep by up to 35%, fading to zero at the
 * 30% line. Runs on the merged geometry, after translation.
 */
function shadeBase(g: THREE.BufferGeometry, top: number): void {
  const limit = 0.3 * top;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y >= limit) continue;
    const fade = 1 - Math.max(0, y) / limit;
    scratch.fromBufferAttribute(col, i).lerp(DEEP, 0.35 * fade);
    col.setXYZ(i, scratch.r, scratch.g, scratch.b);
  }
  col.needsUpdate = true;
}

function buildGeometry(variant: PineVariant): THREE.BufferGeometry {
  const spec = SPECS[variant];
  const top = Math.max(...spec.cones.map((c) => c.centreY + c.height / 2));
  const pieces: THREE.BufferGeometry[] = [];

  for (const cone of spec.cones) {
    // Open-ended: the base is hidden inside the tree, so no cap is needed.
    const g = new THREE.ConeGeometry(cone.radius, cone.height, spec.radial, 1, true);
    paintCone(g, cone.height); // local height, before translating
    g.translate(0, cone.centreY, 0);
    pieces.push(g);
  }

  const t = spec.trunk;
  const trunk = new THREE.CylinderGeometry(t.rTop, t.rBottom, t.height, TRUNK_RADIAL, 1, true);
  paintSolid(trunk, TRUNK_COLOUR);
  trunk.translate(0, t.centreY, 0);
  pieces.push(trunk);

  const merged = mergeGeometries(pieces, false);
  for (const p of pieces) p.dispose();
  if (!merged) {
    throw new Error(`buildPineGeometry: merge failed for variant "${variant}"`);
  }
  shadeBase(merged, top);
  return merged;
}

const cache = new Map<PineVariant, THREE.BufferGeometry>();

/** Standard ~28 tris, hero ~38 tris, thin ~20 tris. Memoised per variant. */
export function buildPineGeometry(variant: PineVariant): THREE.BufferGeometry {
  const hit = cache.get(variant);
  if (hit) return hit;
  const g = buildGeometry(variant);
  cache.set(variant, g);
  return g;
}

export function disposePineGeometries(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
