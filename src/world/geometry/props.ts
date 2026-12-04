import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';
import { LANDMARKS, terrainHeight } from '../../config/world';
import { snowmanPlacements } from '../placement';

/*
 * Procedural prop geometry: snowmen, presents and the static village dressing.
 * Same conventions as pine.ts: vertex colours painted by hand, merged where the
 * pieces allow it, memoised, and released through disposePropGeometries().
 */

const SNOW = new THREE.Color(C.snow);
const MUTED = new THREE.Color(C.winterMuted);
const DEEP = new THREE.Color(C.winterDeep);
const MIDNIGHT = new THREE.Color(C.midnight);
const RED = new THREE.Color(C.red);
const AMBER = new THREE.Color(C.amber);
const CREAM = new THREE.Color(C.cream);
const WHITE = new THREE.Color(1, 1, 1);
/* Wood tones follow the lantern and pine convention: amber, scaled down. */
const WOOD = new THREE.Color(C.amber).multiplyScalar(0.5);
const BARREL = new THREE.Color(C.amber).multiplyScalar(0.45);
const TWIG = new THREE.Color(C.amber).multiplyScalar(0.4);
const ICE = new THREE.Color(C.winterDeep).lerp(MUTED, 0.5);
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

/** Writes each vertex colour from its LOCAL position. Call before translating. */
function paintBy(
  g: THREE.BufferGeometry,
  fn: (x: number, y: number, z: number, out: THREE.Color) => void,
): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), pos.getZ(i), scratch);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/**
 * Merges pieces into one geometry. Indexed and non-indexed pieces cannot merge
 * together, so everything is flattened first. Consumes the pieces.
 */
function mergePieces(pieces: THREE.BufferGeometry[], label: string): THREE.BufferGeometry {
  const flat = pieces.map((p) => {
    if (!p.index) return p;
    const f = p.toNonIndexed();
    p.dispose();
    return f;
  });
  const merged = mergeGeometries(flat, false);
  for (const f of flat) f.dispose();
  if (!merged) {
    throw new Error(`${label}: merge failed`);
  }
  return merged;
}

const cache = new Map<string, THREE.BufferGeometry>();

function memo(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = cache.get(key);
  if (hit) return hit;
  const g = build();
  cache.set(key, g);
  return g;
}

export function disposePropGeometries(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

/* ─────────── snowmen ─────────── */

/* Ball stack, bottom to top. Each ball overlaps the one below so no seam shows. */
const BALLS = [
  { r: 0.62, y: 0.62 },
  { r: 0.45, y: 1.57 },
  { r: 0.32, y: 2.24 },
] as const;
const HEAD_Y = 2.24;
const ARM_TILT = 0.45;
const ARM_ANCHOR_X = 0.38;
const ARM_ANCHOR_Y = 1.66;
const ARM_HALF = 0.4;

function buildSnowman(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number): void => {
    g.translate(x, y, z);
    parts.push(g);
  };

  for (const b of BALLS) {
    const g = new THREE.IcosahedronGeometry(b.r, 0);
    // The lower third of each ball takes the shadow tone, so it reads as resting on snow.
    paintBy(g, (_x, y, _z, out) => {
      const low = clamp01((-b.r / 3 - y) / ((2 * b.r) / 3));
      out.copy(SNOW).lerp(MUTED, 0.6 * low);
    });
    add(g, 0, b.y, 0);
  }

  // Carrot nose: rotated so the tip points along +Z.
  const nose = new THREE.ConeGeometry(0.07, 0.3, 5);
  paintSolid(nose, RED);
  nose.rotateX(Math.PI / 2);
  add(nose, 0, HEAD_Y, 0.36);

  for (const side of [-1, 1]) {
    const eye = new THREE.BoxGeometry(0.05, 0.05, 0.04);
    paintSolid(eye, DEEP);
    add(eye, side * 0.1, HEAD_Y + 0.06, 0.29);
  }

  // Twig arms. The cylinder runs along +Y, so it is turned to point outward and slightly up.
  for (const side of [-1, 1]) {
    const arm = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 4);
    paintSolid(arm, TWIG);
    arm.rotateZ(side * (ARM_TILT - Math.PI / 2));
    add(
      arm,
      side * (ARM_ANCHOR_X + ARM_HALF * Math.cos(ARM_TILT)),
      ARM_ANCHOR_Y + ARM_HALF * Math.sin(ARM_TILT),
      0,
    );
  }

  if (variant === 0) {
    const brim = new THREE.BoxGeometry(0.5, 0.05, 0.5);
    paintSolid(brim, MIDNIGHT);
    add(brim, 0, 2.52, 0);
    const crown = new THREE.BoxGeometry(0.32, 0.36, 0.32);
    paintSolid(crown, MIDNIGHT);
    add(crown, 0, 2.725, 0);
  } else if (variant === 1) {
    const cap = new THREE.ConeGeometry(0.3, 0.45, 6);
    paintSolid(cap, RED);
    add(cap, 0, 2.585, 0);
  } else {
    // Bare head with a snow cap: a squashed icosahedron on the crown.
    const dome = new THREE.IcosahedronGeometry(0.3, 0);
    dome.scale(1, 0.4, 1);
    paintSolid(dome, SNOW);
    add(dome, 0, 2.48, 0);
  }

  return mergePieces(parts, `snowman variant ${variant}`);
}

/**
 * Three variants, origin at the base centre. Achieved triangle counts:
 * variant 0 = 150, variant 1 = 138, variant 2 = 146 (budget ~290).
 */
export function buildSnowmanGeometry(variant: number): THREE.BufferGeometry {
  return memo(`snowman:${variant}`, () => buildSnowman(variant));
}

/* ─────────── presents ─────────── */

/**
 * ONE shared geometry, origin at the base centre. Achieved: 60 triangles
 * (body 12, ribbons 24, bow 24). The brief's ~36 leaves out the bow.
 *
 * The body is painted WHITE, not a colour. Presents.tsx gives each instance a
 * colour, and that multiplies the whole instance. A pre-tinted body would be
 * multiplied twice and come out muddy. The ribbons are cream for the same
 * reason: they take the instance tint with the body.
 */
export function buildPresentGeometry(): THREE.BufferGeometry {
  return memo('present', () => {
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number): void => {
      g.translate(x, y, z);
      parts.push(g);
    };

    const body = new THREE.BoxGeometry(0.7, 0.55, 0.7);
    paintSolid(body, WHITE);
    add(body, 0, 0.275, 0);

    const ribbonA = new THREE.BoxGeometry(0.12, 0.57, 0.72);
    paintSolid(ribbonA, CREAM);
    add(ribbonA, 0, 0.275, 0);

    const ribbonB = new THREE.BoxGeometry(0.72, 0.57, 0.12);
    paintSolid(ribbonB, CREAM);
    add(ribbonB, 0, 0.275, 0);

    // Bow: two thin loops crossing on the lid.
    for (const yaw of [-0.7, 0.7]) {
      const loop = new THREE.BoxGeometry(0.3, 0.09, 0.09);
      paintSolid(loop, CREAM);
      loop.rotateY(yaw);
      add(loop, 0, 0.6, 0);
    }

    return mergePieces(parts, 'present');
  });
}

/* ─────────── village dressing ─────────── */

/**
 * Hand-painted ambient occlusion: the lowest 25% of the whole village (global
 * height) is pulled toward winterDeep by up to 35%, fading to zero at the 25%
 * line. Runs on the merged geometry, so it covers every piece at once.
 */
function shadeBase(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const span = 0.25 * (hi - lo);
  const limit = lo + span;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y >= limit) continue;
    const fade = 1 - (y - lo) / span;
    scratch.fromBufferAttribute(col, i).lerp(DEEP, 0.35 * fade);
    col.setXYZ(i, scratch.r, scratch.g, scratch.b);
  }
  col.needsUpdate = true;
}

function buildVillageProps(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number): void => {
    g.translate(x, y, z);
    parts.push(g);
  };
  const gy = (x: number, z: number): number => terrainHeight(x, z);

  /*
   * Gate arch. HARD CONSTRAINT: the camera passes UNDER this lintel at y ≈ 2.1
   * with |x| < 1.5 in scene 05, and LANDMARKS.villageGateClearHeight is 4.5. The
   * lintel underside sits at 4.525. Any lower and the camera clips the arch
   * mid-transition.
   */
  const GATE_Z = LANDMARKS.villageGateZ;
  for (const x of [-3.2, 3.2]) {
    const post = new THREE.BoxGeometry(0.5, 5.0, 0.5);
    paintSolid(post, WOOD);
    add(post, x, gy(x, GATE_Z) + 2.5, GATE_Z);
  }
  const lintel = new THREE.BoxGeometry(7.4, 0.45, 0.6);
  paintSolid(lintel, WOOD);
  add(lintel, 0, 4.75, GATE_Z);
  const gateCap = new THREE.BoxGeometry(7.0, 0.12, 0.7);
  paintSolid(gateCap, SNOW);
  add(gateCap, 0, 5.035, GATE_Z);

  /* Street fences. Pickets at 1.2 m spacing, both sides, z = -156 to -189.6. */
  const snowmen = snowmanPlacements();
  const PICKET_X = 5.0;
  const PICKET_STEP = 1.2;
  const PICKET_COUNT = 29;
  for (const side of [-1, 1]) {
    const x = side * PICKET_X;
    for (let k = 0; k < PICKET_COUNT; k++) {
      const z = -156 - k * PICKET_STEP;
      // Skip pickets that would run through a snowman standing on the fence line.
      if (snowmen.some((s) => Math.hypot(s.position[0] - x, s.position[2] - z) < 1.0)) continue;
      const picket = new THREE.BoxGeometry(0.08, 0.7, 0.08);
      // Top edge takes the snow tone, so each picket reads as capped without extra geometry.
      paintBy(picket, (_x, y, _z, out) => {
        out.copy(WOOD).lerp(SNOW, clamp01((y - 0.28) / 0.07));
      });
      add(picket, x, gy(x, z) + 0.35, z);
    }
    const rail = new THREE.BoxGeometry(0.06, 0.06, 34);
    paintSolid(rail, WOOD);
    add(rail, x, gy(x, -173) + 0.45, -173);
  }

  /* Market stalls: counter, four posts, and a red-amber-red canopy with snow on top. */
  const STALLS: readonly (readonly [number, number])[] = [
    [-9, -192],
    [9, -192],
    [-9, -184],
  ];
  const CANOPY = [
    { dx: -0.93, colour: RED },
    { dx: 0, colour: AMBER },
    { dx: 0.93, colour: RED },
  ];
  for (const [sx, sz] of STALLS) {
    const base = gy(sx, sz);
    const counter = new THREE.BoxGeometry(2.4, 0.9, 1.0);
    paintSolid(counter, WOOD);
    add(counter, sx, base + 0.45, sz);

    for (const dx of [-1.1, 1.1]) {
      for (const dz of [-0.45, 0.45]) {
        const post = new THREE.BoxGeometry(0.12, 2.6, 0.12);
        paintSolid(post, WOOD);
        add(post, sx + dx, base + 1.3, sz + dz);
      }
    }

    for (const strip of CANOPY) {
      const g = new THREE.BoxGeometry(0.93, 0.08, 1.8);
      paintBy(g, (_x, y, _z, out) => {
        out.copy(strip.colour);
        if (y > 0) out.lerp(SNOW, 0.85);
      });
      // Tilted so the front edge sits lower than the back.
      g.rotateX(0.22);
      add(g, sx + strip.dx, base + 2.75, sz);
    }
  }

  /* Barrels, scattered by the stalls. */
  const BARRELS: readonly (readonly [number, number])[] = [
    [-11.6, -190.6],
    [-6.9, -193.8],
    [11.6, -193.2],
    [6.9, -190.4],
  ];
  for (const [x, z] of BARRELS) {
    const barrel = new THREE.CylinderGeometry(0.35, 0.35, 0.8, 7);
    paintSolid(barrel, BARREL);
    add(barrel, x, gy(x, z) + 0.4, z);
  }

  /* Bandstand: octagonal floor, six posts, and a conical roof with a snow tip. */
  const BS_X = 6;
  const BS_Z = -212;
  const bsBase = gy(BS_X, BS_Z);
  const floor = new THREE.CylinderGeometry(3.0, 3.0, 0.35, 8);
  paintSolid(floor, WOOD);
  add(floor, BS_X, bsBase + 0.175, BS_Z);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const post = new THREE.BoxGeometry(0.2, 2.45, 0.2);
    paintSolid(post, WOOD);
    add(post, BS_X + 2.5 * Math.cos(a), bsBase + 0.35 + 1.225, BS_Z + 2.5 * Math.sin(a));
  }
  // Apex must point up: radiusTop 0, radiusBottom 3.4.
  const roof = new THREE.CylinderGeometry(0, 3.4, 1.2, 8);
  paintBy(roof, (_x, y, _z, out) => {
    const t = (y + 0.6) / 1.2;
    out.copy(RED).lerp(SNOW, clamp01((t - 0.75) / 0.25));
  });
  add(roof, BS_X, bsBase + 3.4, BS_Z);

  /* Skating pond: flat ice, with a low snow rim of 16 boxes laid tangent to the edge. */
  const PX = -11;
  const PZ = -214;
  const POND_R = 6.5;
  const pondBase = gy(PX, PZ);
  const pond = new THREE.CircleGeometry(POND_R, 16);
  pond.rotateX(-Math.PI / 2);
  paintSolid(pond, ICE);
  add(pond, PX, pondBase + 0.03, PZ);
  for (let k = 0; k < 16; k++) {
    const t = (k / 16) * Math.PI * 2;
    const rim = new THREE.BoxGeometry(2.2, 0.2, 0.8);
    paintSolid(rim, SNOW);
    // Long axis along the tangent at angle t, which is (-sin t, cos t): reached by yaw -t - PI/2.
    rim.rotateY(-t - Math.PI / 2);
    add(rim, PX + POND_R * Math.cos(t), pondBase + 0.1, PZ + POND_R * Math.sin(t));
  }

  const merged = mergePieces(parts, 'village props');
  shadeBase(merged);
  return merged;
}

/**
 * Static village dressing as one merged geometry with world coordinates baked
 * in. Not instanced: it is a single unique object. Achieved: 1460 triangles
 * (budget ~3000).
 */
export function buildVillagePropsGeometry(): THREE.BufferGeometry {
  return memo('village', buildVillageProps);
}
