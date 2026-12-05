// Patronus animal proportions and light palette. Pure data: no three, no React.
//
// Every number is in metres, feet at y = 0, animal facing +Z. The builder turns
// these into primitives, and patronus.test.ts asserts the silhouette relations
// the camera depends on: the stag over the doe, the bear's head under the doe's.
// The animals are light rather than fur, so the only colours here are the glow
// ramp at the bottom of this file.

import type { Vec3T } from '../../config/types';

export type PatronusSpecies = 'rabbit' | 'fox' | 'doe' | 'stag' | 'bear';

/** A sphere scaled by its radii, so a torso, a skull or an ear is one primitive. */
export interface PatronusEllipsoid {
  readonly kind: 'ellipsoid';
  readonly centre: Vec3T;
  /** Half-extents along X, Y, Z. */
  readonly radii: Vec3T;
  /** Sphere tessellation [width, height]. Triangles = 2 * width * (height - 1). */
  readonly segments: readonly [number, number];
}

/** A tapered cylinder. A zero radius at `to` makes a cone: snouts and triangular ears. */
export interface PatronusLimb {
  readonly kind: 'limb';
  readonly from: Vec3T;
  readonly to: Vec3T;
  /** [radius at `from`, radius at `to`]. */
  readonly radius: readonly [number, number];
  readonly radial: number;
}

export type PatronusShape = PatronusEllipsoid | PatronusLimb;

export interface PatronusLegs {
  /** Leg centre offset from the midline. Mirrored to -x. */
  readonly x: number;
  readonly front: number;
  readonly rear: number;
  /** Ground to top. Long enough to reach up into the torso's footprint, not just
   *  its lowest point: a barrel's underside curves up toward the legs, so a leg
   *  stopping at the lowest point shows as a gap under the body. */
  readonly length: number;
  readonly radius: readonly [number, number];
  readonly radial: number;
}

export interface PatronusSpec {
  readonly length: number;
  readonly height: number;
  /** Top of the back. Where the belly-to-back glow ramp peaks. */
  readonly shoulder: number;
  /** Neck joint in body space. The head group is built about the origin here. */
  readonly headPivot: Vec3T;
  readonly torso: PatronusEllipsoid;
  readonly neck: PatronusLimb;
  readonly legs: PatronusLegs;
  readonly tail: readonly PatronusShape[];
  /** Head shapes on the midline, head-local, origin at the neck joint. */
  readonly head: readonly PatronusShape[];
  /** Head shapes on the +X side only. The builder mirrors each to -X, so a pair
   *  of ears or antlers cannot end up asymmetric from a typo. */
  readonly headPairs: readonly PatronusShape[];
}

/*
 * Glow ramp, hex. Dim at the feet, brightest at the head and the top of the
 * back, so the form survives as one glowing material. The head stop is close to
 * white so the face still reads at distance where the body has gone to a blur.
 */
export const PATRONUS_RAMP = {
  feet: '#5d7ea6',
  belly: '#9dbfe3',
  back: '#d8eeff',
  head: '#fbffff',
} as const;

const RABBIT: PatronusSpec = {
  length: 0.42,
  height: 0.5,
  shoulder: 0.24,
  headPivot: [0, 0.21, 0.11],
  torso: { kind: 'ellipsoid', centre: [0, 0.17, 0], radii: [0.07, 0.07, 0.12], segments: [7, 5] },
  neck: { kind: 'limb', from: [0, 0.19, 0.07], to: [0, 0.21, 0.11], radius: [0.045, 0.04], radial: 5 },
  legs: { x: 0.045, front: 0.08, rear: -0.08, length: 0.16, radius: [0.02, 0.017], radial: 5 },
  tail: [{ kind: 'ellipsoid', centre: [0, 0.17, -0.13], radii: [0.04, 0.04, 0.04], segments: [5, 4] }],
  head: [
    { kind: 'ellipsoid', centre: [0, 0.03, 0.02], radii: [0.06, 0.06, 0.065], segments: [6, 4] },
    { kind: 'ellipsoid', centre: [0, -0.01, 0.085], radii: [0.03, 0.03, 0.035], segments: [5, 4] },
  ],
  // The ears are the silhouette at distance. Their lower end is buried in the
  // skull, so no daylight shows between ear and head.
  headPairs: [
    { kind: 'ellipsoid', centre: [0.028, 0.17, -0.01], radii: [0.02, 0.12, 0.025], segments: [5, 4] },
  ],
};

const FOX: PatronusSpec = {
  length: 0.75,
  height: 0.55,
  shoulder: 0.4,
  headPivot: [0, 0.42, 0.18],
  torso: { kind: 'ellipsoid', centre: [0, 0.33, 0], radii: [0.08, 0.07, 0.18], segments: [7, 5] },
  neck: { kind: 'limb', from: [0, 0.36, 0.12], to: [0, 0.42, 0.18], radius: [0.05, 0.04], radial: 5 },
  legs: { x: 0.04, front: 0.12, rear: -0.12, length: 0.32, radius: [0.022, 0.016], radial: 5 },
  // The bushy tail is a chain of tapered segments: it swells in the middle and
  // is carried low, curving down toward the tip.
  tail: [
    { kind: 'limb', from: [0, 0.36, -0.14], to: [0, 0.32, -0.22], radius: [0.045, 0.065], radial: 5 },
    { kind: 'limb', from: [0, 0.32, -0.22], to: [0, 0.26, -0.31], radius: [0.065, 0.07], radial: 5 },
    { kind: 'limb', from: [0, 0.26, -0.31], to: [0, 0.19, -0.39], radius: [0.07, 0.05], radial: 5 },
    { kind: 'limb', from: [0, 0.19, -0.39], to: [0, 0.16, -0.44], radius: [0.05, 0.02], radial: 5 },
  ],
  head: [
    { kind: 'ellipsoid', centre: [0, 0, 0], radii: [0.06, 0.055, 0.07], segments: [6, 4] },
    { kind: 'limb', from: [0, -0.01, 0.04], to: [0, -0.02, 0.16], radius: [0.035, 0], radial: 5 },
  ],
  // A three-sided cone: a triangular ear reads as a fox at a glance, a rounded
  // one reads as a rabbit.
  headPairs: [
    { kind: 'limb', from: [0.045, 0.02, -0.005], to: [0.05, 0.13, -0.01], radius: [0.05, 0], radial: 3 },
  ],
};

const DOE: PatronusSpec = {
  length: 1.25,
  height: 1.45,
  shoulder: 0.98,
  headPivot: [0, 1.25, 0.46],
  torso: { kind: 'ellipsoid', centre: [0, 0.85, 0], radii: [0.16, 0.13, 0.38], segments: [7, 5] },
  neck: { kind: 'limb', from: [0, 0.92, 0.28], to: [0, 1.25, 0.46], radius: [0.075, 0.06], radial: 6 },
  legs: { x: 0.1, front: 0.22, rear: -0.22, length: 0.8, radius: [0.035, 0.025], radial: 5 },
  tail: [{ kind: 'ellipsoid', centre: [0, 0.88, -0.4], radii: [0.05, 0.05, 0.06], segments: [5, 4] }],
  head: [
    { kind: 'ellipsoid', centre: [0, 0, 0.04], radii: [0.065, 0.075, 0.1], segments: [7, 5] },
    { kind: 'ellipsoid', centre: [0, -0.05, 0.13], radii: [0.045, 0.05, 0.07], segments: [6, 4] },
  ],
  // Large and oval, set out to the side. The doe has no antlers: they are what
  // separates her from the stag at distance.
  headPairs: [
    { kind: 'ellipsoid', centre: [0.07, 0.1, -0.02], radii: [0.03, 0.1, 0.05], segments: [5, 4] },
  ],
};

const STAG: PatronusSpec = {
  length: 1.55,
  height: 1.95,
  shoulder: 1.28,
  headPivot: [0, 1.4, 0.55],
  torso: { kind: 'ellipsoid', centre: [0, 1.12, 0], radii: [0.22, 0.16, 0.46], segments: [7, 5] },
  neck: { kind: 'limb', from: [0, 1.2, 0.34], to: [0, 1.4, 0.55], radius: [0.13, 0.1], radial: 6 },
  legs: { x: 0.14, front: 0.3, rear: -0.3, length: 1.1, radius: [0.05, 0.035], radial: 6 },
  tail: [{ kind: 'ellipsoid', centre: [0, 1.08, -0.48], radii: [0.06, 0.06, 0.06], segments: [4, 3] }],
  head: [
    { kind: 'ellipsoid', centre: [0, 0.03, 0.06], radii: [0.1, 0.11, 0.15], segments: [7, 5] },
    { kind: 'ellipsoid', centre: [0, -0.05, 0.21], radii: [0.07, 0.07, 0.09], segments: [5, 4] },
  ],
  // A beam that sweeps out to about 0.46 m from the midline, with a brow tine
  // and a second tine on the outer half. Four limbs a side: enough to read as a
  // branching antler at 20 m, and the pair costs 64 triangles.
  headPairs: [
    { kind: 'ellipsoid', centre: [0.11, 0.1, -0.02], radii: [0.035, 0.07, 0.05], segments: [5, 4] },
    { kind: 'limb', from: [0.05, 0.1, 0.02], to: [0.22, 0.32, 0], radius: [0.03, 0.022], radial: 4 },
    { kind: 'limb', from: [0.22, 0.32, 0], to: [0.45, 0.38, -0.05], radius: [0.022, 0.012], radial: 4 },
    { kind: 'limb', from: [0.22, 0.32, 0], to: [0.3, 0.55, 0.02], radius: [0.02, 0.01], radial: 4 },
    { kind: 'limb', from: [0.36, 0.35, -0.02], to: [0.4, 0.52, -0.04], radius: [0.018, 0.01], radial: 4 },
  ],
};

// The bear's head is carried low and is broad, not tall. Its top sits below the
// doe's, although the bear is the heavier animal: at distance that inversion is
// what reads as a bear rather than a deer.
const BEAR: PatronusSpec = {
  length: 1.45,
  height: 1.15,
  shoulder: 0.98,
  headPivot: [0, 0.86, 0.46],
  torso: { kind: 'ellipsoid', centre: [0, 0.68, 0], radii: [0.28, 0.3, 0.48], segments: [7, 5] },
  neck: { kind: 'limb', from: [0, 0.76, 0.34], to: [0, 0.86, 0.46], radius: [0.18, 0.16], radial: 6 },
  legs: { x: 0.17, front: 0.28, rear: -0.28, length: 0.56, radius: [0.1, 0.09], radial: 6 },
  tail: [{ kind: 'ellipsoid', centre: [0, 0.62, -0.54], radii: [0.07, 0.07, 0.07], segments: [4, 3] }],
  head: [
    { kind: 'ellipsoid', centre: [0, 0.07, 0.1], radii: [0.2, 0.22, 0.2], segments: [7, 5] },
    { kind: 'ellipsoid', centre: [0, -0.06, 0.28], radii: [0.11, 0.09, 0.09], segments: [6, 4] },
  ],
  headPairs: [
    { kind: 'ellipsoid', centre: [0.15, 0.22, -0.02], radii: [0.06, 0.06, 0.06], segments: [5, 4] },
  ],
};

export const PATRONUS_SPECS: Record<PatronusSpecies, PatronusSpec> = {
  rabbit: RABBIT,
  fox: FOX,
  doe: DOE,
  stag: STAG,
  bear: BEAR,
};
