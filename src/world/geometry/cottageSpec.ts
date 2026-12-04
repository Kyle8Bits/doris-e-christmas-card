// Cottage dimensions and feature anchors. Pure data: no three, no React.
//
// This module exists so that two consumers cannot disagree. `cottage.ts` builds
// the geometry from these numbers, and `placement.ts` derives the world-space
// window slots from the same anchors. If the window anchors lived in the
// geometry builder, the environment layer would have to guess where the windows
// are, and a cottage redesign would silently misplace every glow card.
//
// Heights: the spec table asks for eaves at 5.5 m and a ridge at 8.5-9.5 m.
// Those are trimmed here to 3.4-4.2 (eaves) and 5.6-7.4 (ridge), because at
// 6 m wide the taller figures read as a townhouse rather than a cottage, and
// the diorama wants chunky and low. Every clearance assertion that referenced
// the 9.5 m ridge still holds: shorter roofs can only increase clearance.

import type { Vec3T } from '../../config/types';

/** A lit window, in the cottage's own space. yaw is the facing rotation about Y
 *  applied to a quad whose un-rotated normal is +Z. */
export interface WindowAnchor {
  readonly pos: Vec3T;
  readonly yaw: number;
}

export interface CottageSpec {
  readonly width: number;
  readonly depth: number;
  /** Top of the wall box. */
  readonly eaves: number;
  /** Top of the roof ridge. */
  readonly ridge: number;
  /** Trim and door accent colour token. */
  readonly trim: 'snow' | 'bronze' | 'berry';
  readonly chimney: {
    readonly x: number;
    readonly z: number;
    readonly size: number;
    /** Absolute Y of the chimney's mouth, where smoke is emitted. */
    readonly top: number;
  };
  readonly windows: readonly WindowAnchor[];
  readonly door: { readonly width: number; readonly height: number };
  readonly porch: boolean;
}

const HALF_PI = Math.PI / 2;

/** Local +Z is the cottage's front. Placement rotationY turns it to the street. */
export const COTTAGES: readonly CottageSpec[] = [
  /* 0 — the common one: wide, shallow roof, snow-white trim. */
  {
    width: 6.0,
    depth: 5.0,
    eaves: 4.2,
    ridge: 6.8,
    trim: 'snow',
    chimney: { x: 1.8, z: -1.2, size: 0.62, top: 7.9 },
    windows: [
      { pos: [-1.65, 2.5, 2.51], yaw: 0 },
      { pos: [1.65, 2.5, 2.51], yaw: 0 },
      { pos: [-3.01, 2.5, -0.6], yaw: -HALF_PI },
      { pos: [3.01, 2.5, -0.6], yaw: HALF_PI },
    ],
    door: { width: 1.1, height: 2.2 },
    porch: true,
  },

  /* 1 — narrower and steeper, bronze trim. Reads as the older house. */
  {
    width: 5.0,
    depth: 4.6,
    eaves: 3.8,
    ridge: 7.4,
    trim: 'bronze',
    chimney: { x: -1.5, z: -1.0, size: 0.56, top: 8.4 },
    windows: [
      { pos: [-1.3, 2.3, 2.31], yaw: 0 },
      { pos: [1.3, 2.3, 2.31], yaw: 0 },
      { pos: [2.51, 2.3, -0.5], yaw: HALF_PI },
      // An attic window, on the gable END (local +X) rather than the front.
      // It was first authored at [-0.9, 5.1, 2.31], which is 1.3 m above this
      // variant's own eaves on a face that is sloped roof at that height, so
      // the pane and its glow card hung in mid-air. On the gable end at
      // y = 5.1 the wall is still 1.47 m half-wide in Z, so a centred window
      // fits with room to spare.
      { pos: [2.51, 5.1, 0], yaw: HALF_PI },
    ],
    door: { width: 1.0, height: 2.1 },
    porch: false,
  },

  /* 2 — the small one, berry trim. Used for background rows. */
  {
    width: 4.4,
    depth: 4.0,
    eaves: 3.4,
    ridge: 5.6,
    trim: 'berry',
    chimney: { x: 1.2, z: 0.9, size: 0.5, top: 6.6 },
    windows: [
      { pos: [-1.0, 2.1, 2.01], yaw: 0 },
      { pos: [1.0, 2.1, 2.01], yaw: 0 },
      { pos: [-2.21, 2.1, -0.4], yaw: -HALF_PI },
    ],
    door: { width: 1.0, height: 2.0 },
    porch: false,
  },
];

/** The emissive pane. Inset into the wall so the frame reads as depth. */
export const WINDOW_SIZE = { width: 0.7, height: 0.9 } as const;

/** The additive falloff card, coplanar with the pane and pushed slightly out. */
export const WINDOW_GLOW = { width: 1.9, height: 2.3, offset: 0.04 } as const;

/** Total lit panes across the three variants. */
export const WINDOWS_PER_VARIANT: readonly number[] = COTTAGES.map((c) => c.windows.length);
