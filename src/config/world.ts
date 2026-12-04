import type { Vec3T } from './types';

/*
 * World-space landmark data. Pure data: this module must NOT import three.
 * Other modules build the camera curve and terrain from these numbers.
 *
 * Units: 1 unit = 1 metre, Y up, the journey runs toward -Z.
 */

export const PATH_POINTS: readonly Vec3T[] = [
  [0, 0, 6],
  [2, 0, -6],
  [7.2, 0, -20],
  [4, 0, -32],
  [-6, 0.05, -45],
  [0, 0.2, -58],
  [0, 1.2, -71],
  [-2.6, 7.4, -90],
  [-3, 9, -100],
  [-1, 8.2, -120],
  [1.6, 3.4, -142],
  [0, 0, -158],
  [0, 0, -186],
  [0, 0, -197],
];

export const LANDMARKS = {
  forestEntrance: [0, 0, 0],
  bridgeCentre: [0, 1.2, -71],
  bridgeSpan: 18,
  bridgeWidth: 4.4,
  bridgeDeckY: 1.2,
  bridgeRailHeight: 1.05,
  riverCentreZ: -70,
  riverWidth: 14,
  riverIceY: -2.2,
  riverLength: 120,
  ridgeCrest: [-3, 9, -100],
  ridgeSlopeFromZ: -80,
  ridgeSlopeToZ: -100,
  vistaLip: [-1, 8.2, -120],
  villageGateZ: -152,
  villageGateClearHeight: 4.5,
  squareCentre: [0, 0, -198],
  squareRadius: 16,
  bigTreeBase: [0, 0, -200],
  bigTreeHeight: 14,
  bigTreeBaseRadius: 4.5,
  orbitCentre: [0, 5, -200],
  orbitRadius: 13.5,
  mountainRingInner: 300,
  mountainRingOuter: 430,
  worldHalfX: 70,
  worldMinZ: -260,
} as const;

/** Walkable path width in metres. */
export const PATH_WIDTH = 3.5;

/**
 * Nothing may be planted closer than this to the path. If violated, near-field
 * parallax becomes whip-pan clutter during the Scene 01 travel.
 */
export const TREE_CORRIDOR_HALF_WIDTH = 5.5;

/**
 * Minimum metres between any camera path sample and the terrain surface.
 * Asserted in dev. If violated, the camera clips into the ground.
 */
export const CAMERA_TERRAIN_CLEARANCE = 1.2;

/**
 * No trees in this rectangle. If violated, the ridge loses its line of sight
 * back to the bridge and Scene 03's emotional beat fails.
 */
export const LOOKBACK_EXCLUSION = {
  minX: -14,
  maxX: 14,
  minZ: -97,
  maxZ: -78,
} as const;

/**
 * No lanterns in this polar sector around the square. If violated, the
 * Scene 06 orbit (radius 13.5) passes through one.
 */
export const SQUARE_LANTERN_EXCLUSION = {
  minRadius: 12.5,
  maxRadius: 14.5,
  minAngleDeg: 100,
  maxAngleDeg: 180,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Gentle outer rim that closes the horizon beyond the world's flat core. */
function horizonRim(x: number, z: number): number {
  let rim = 0;
  const ax = Math.abs(x);
  if (ax > 50) {
    rim += clamp((ax - 50) * 0.25, 0, 20);
  }
  if (z < -250) {
    rim += clamp((-z - 250) * 0.3, 0, 20);
  }
  return rim;
}

const RIVER_FLOOR = -2.4;

/** terrainHeight at z = -80, the foot of the ridge slope. The upstream bank
 *  must start here or a cliff appears across the whole river. */
const RIDGE_FOOT = 1.4;

/** Channel depth along Z, for z in (-80, -62]. Independent of X: the river
 *  spans the world and fades into fog at both ends. */
function riverFloor(z: number): number {
  if (z <= -77) {
    // Upstream bank: ridge foot down to the ice.
    return RIDGE_FOOT + (RIVER_FLOOR - RIDGE_FOOT) * smoothstep(-80, -77, z);
  }
  if (z <= -64) {
    return RIVER_FLOOR;
  }
  // Downstream bank: ice back up to ground level.
  return RIVER_FLOOR - RIVER_FLOOR * smoothstep(-64, -62, z);
}

/** The single source of truth for ground height. Used by BOTH the terrain mesh
 *  generator and the dev-time camera clearance assertion, so they can never
 *  disagree. Must stay cheap and allocation-free. */
export function terrainHeight(x: number, z: number): number {
  // 1. Village floor. The horizon rim is applied here too; otherwise the
  //    z < -250 part of the rim could never run, since this branch covers it.
  if (z <= -150) {
    return horizonRim(x, z);
  }

  // 2. Descent from the vista lip down to the village floor (smoothstep).
  if (z <= -120) {
    return 8.2 * smoothstep(-150, -120, z);
  }

  // 3. Ridge plateau: 9 at z = -100 easing to 8.2 at z = -120 (linear).
  if (z <= -100) {
    const t = (-100 - z) / 20;
    return 9 - 0.8 * t;
  }

  // 4. Ridge slope: CONCAVE-UP, steep near the crest and shallow at the bottom.
  //    A convex shoulder here would occlude the bridge and destroy Scene 03.
  if (z <= -80) {
    const t = (-z - 80) / 20;
    return 1.4 + 7.6 * (t * t);
  }

  // 5. River channel.
  //
  //    The river runs along X, perpendicular to the journey, and the bridge
  //    crosses it. An earlier version bounded the channel in X instead
  //    (|x| <= 7, blending out to 11) while letting it run 18 m in Z, which
  //    carved a 22 x 18 m pit beside the path rather than a river: from the
  //    bridge the ice visibly ended 11 m to either side, and there was a 3.8 m
  //    vertical step at z = -80 where the pit met the ridge foot.
  //
  //    The bank profile below is continuous at both ends by construction: it
  //    leaves the ridge foot height exactly at z = -80 and reaches 0 exactly at
  //    z = -62, which is where branch 6 takes over.
  if (z <= -62) {
    return riverFloor(z) + horizonRim(x, z);
  }

  // 6. Flat ground with the horizon rim.
  return horizonRim(x, z);
}
