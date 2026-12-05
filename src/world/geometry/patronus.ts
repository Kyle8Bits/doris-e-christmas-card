import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PATRONUS_RAMP, PATRONUS_SPECS } from './patronusSpec';
import type {
  PatronusEllipsoid,
  PatronusLimb,
  PatronusShape,
  PatronusSpec,
  PatronusSpecies,
} from './patronusSpec';

export type { PatronusSpecies } from './patronusSpec';

export interface PatronusParts {
  /** Body, neck, legs, tail. Origin at the FEET, animal facing +Z. */
  body: THREE.BufferGeometry;
  /** Head, snout, ears, and antlers for the stag. Origin at the NECK JOINT so
   *  the caller can rotate this group to graze and to look around. Facing +Z. */
  head: THREE.BufferGeometry;
  /** Where the head group sits in body-local coordinates. */
  headPivot: readonly [number, number, number];
  /** Standing height at the top of the head, metres. */
  height: number;
  /** Body length nose-to-tail, metres. Used for the ground glow radius. */
  length: number;
}

const FEET = new THREE.Color(PATRONUS_RAMP.feet);
const BELLY = new THREE.Color(PATRONUS_RAMP.belly);
const BACK = new THREE.Color(PATRONUS_RAMP.back);
const HEAD = new THREE.Color(PATRONUS_RAMP.head);
const scratch = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/*
 * Every primitive is converted to non-indexed before merging. The material is
 * flat-shaded, and computeVertexNormals on an unshared vertex pool gives each
 * triangle its own face normal, which is what a faceted low-poly look needs.
 * A shared pool would average normals across a seam and soften the facets.
 */
function finishPart(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
}

function ellipsoidGeometry(s: PatronusEllipsoid): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, s.segments[0], s.segments[1]);
  g.scale(s.radii[0], s.radii[1], s.radii[2]);
  g.translate(s.centre[0], s.centre[1], s.centre[2]);
  return finishPart(g);
}

/** Open-ended: both ends sit inside a torso or skull, so no caps are needed. */
function limbGeometry(s: PatronusLimb): THREE.BufferGeometry {
  const a = new THREE.Vector3(...s.from);
  const b = new THREE.Vector3(...s.to);
  const axis = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(s.radius[1], s.radius[0], axis.length(), s.radial, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, axis.normalize());
  const m = new THREE.Matrix4().compose(
    a.clone().add(b).multiplyScalar(0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return finishPart(g);
}

function shapeGeometry(s: PatronusShape): THREE.BufferGeometry {
  return s.kind === 'ellipsoid' ? ellipsoidGeometry(s) : limbGeometry(s);
}

/*
 * Mirrors a shape by moving its endpoints, not by scaling the mesh. A reflected
 * mesh would have inward-facing normals, because the winding flips. Rebuilding
 * from the mirrored endpoints keeps every face outward.
 */
function mirrorX(s: PatronusShape): PatronusShape {
  if (s.kind === 'ellipsoid') {
    return { ...s, centre: [-s.centre[0], s.centre[1], s.centre[2]] };
  }
  return {
    ...s,
    from: [-s.from[0], s.from[1], s.from[2]],
    to: [-s.to[0], s.to[1], s.to[2]],
  };
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('buildPatronus: merge failed');
  }
  merged.computeVertexNormals();
  return merged;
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

/*
 * Height-driven ramp: feet to belly over the lower half of the shoulder height,
 * belly to back over the upper half. Keyed on height rather than on the part,
 * so the neck, the legs and the tail all share one continuous gradient and no
 * seam shows where two primitives meet.
 */
function paintBody(g: THREE.BufferGeometry, shoulder: number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  const half = shoulder * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < half) {
      scratch.copy(FEET).lerp(BELLY, clamp01(y / half));
    } else {
      scratch.copy(BELLY).lerp(BACK, clamp01((y - half) / half));
    }
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

function buildBody(spec: PatronusSpec): THREE.BufferGeometry {
  const { legs } = spec;
  const parts: THREE.BufferGeometry[] = [
    ellipsoidGeometry(spec.torso),
    limbGeometry(spec.neck),
    ...spec.tail.map(shapeGeometry),
  ];
  for (const sx of [1, -1]) {
    for (const z of [legs.front, legs.rear]) {
      parts.push(
        limbGeometry({
          kind: 'limb',
          from: [sx * legs.x, 0, z],
          to: [sx * legs.x, legs.length, z],
          radius: legs.radius,
          radial: legs.radial,
        }),
      );
    }
  }
  const g = mergeParts(parts);
  paintBody(g, spec.shoulder);
  return g;
}

function buildHead(spec: PatronusSpec): THREE.BufferGeometry {
  const shapes = [...spec.head, ...spec.headPairs, ...spec.headPairs.map(mirrorX)];
  const g = mergeParts(shapes.map(shapeGeometry));
  paintSolid(g, HEAD);
  return g;
}

function buildPatronusParts(species: PatronusSpecies): PatronusParts {
  const spec = PATRONUS_SPECS[species];
  if (!spec) throw new Error(`buildPatronus: no species "${species}"`);
  return {
    body: buildBody(spec),
    head: buildHead(spec),
    headPivot: spec.headPivot,
    height: spec.height,
    length: spec.length,
  };
}

const cache = new Map<PatronusSpecies, PatronusParts>();

/** Memoised per species. The geometry is deterministic: no seed, same output every call. */
export function buildPatronus(species: PatronusSpecies): PatronusParts {
  const hit = cache.get(species);
  if (hit) return hit;
  const parts = buildPatronusParts(species);
  cache.set(species, parts);
  return parts;
}
