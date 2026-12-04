import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';
import { LANDMARKS } from '../../config/world';

/*
 * Wooden footbridge over the river. It is a single unique object, so the
 * geometry is baked at its real world position (centred on x = 0, at the
 * bridge centre z) rather than instanced.
 *
 * HEIGHT CEILING: nothing on the bridge may exceed DECK_Y + RAIL_H (2.25).
 * Scene 03 flies the camera over the bridge at y = 2.60 and 2.75. A taller
 * post or rail would clip through the lens mid-transition.
 *
 * Triangles: 624 (52 boxes x 12). The ~500 target cannot be met with the parts
 * as specified: 18 planks, 12 posts and 14 truss segments alone are 44 boxes.
 */

const SPAN = LANDMARKS.bridgeSpan;
const WIDTH = LANDMARKS.bridgeWidth;
const DECK_Y = LANDMARKS.bridgeDeckY;
const RAIL_H = LANDMARKS.bridgeRailHeight;
const CENTRE_Z = LANDMARKS.bridgeCentre[2];
const START_Z = CENTRE_Z - SPAN / 2;

/* Planks: 18 at a 1.0 m pitch, so the 0.85 m boards leave a 0.15 m gap. */
const PLANK_COUNT = 18;
const PLANK_PITCH = SPAN / PLANK_COUNT;
const PLANK_DEPTH = 0.85;
const PLANK_THICK = 0.12;

/* Railings sit on the deck edges, inset from the planks. */
const RAIL_X = 2.1;
const POST_COUNT = 6;
const POST_W = 0.12;
const POST_Z0 = START_Z + 0.5;
const POST_STEP = (SPAN - 1) / (POST_COUNT - 1);

/* Stringers and arch trusses run along the same X lines. */
const TRUSS_X = 1.9;
const TRUSS_SEGMENTS = 7;
const TRUSS_W = 0.22;
const TRUSS_H = 0.25;
const ARCH_END_Y = 1.0;
const ARCH_MID_Y = -0.5;

/* Abutments sit under each end of the deck. */
const ABUTMENT_Z = [-61.4, -80.6] as const;

/* Underside occlusion: everything below UNDERSIDE_TOP darkens toward
 * winterDeep, reaching full strength at the lowest truss point. */
const UNDERSIDE_TOP = 1.0;
const UNDERSIDE_LOW = ARCH_MID_Y;
const UNDERSIDE_DARKEN = 0.45;

const PLANK_BRIGHT = new THREE.Color(C.amber).multiplyScalar(0.55);
const PLANK_DARK = new THREE.Color(C.amber).multiplyScalar(0.48);
const FRAME_COLOUR = new THREE.Color(C.amber).multiplyScalar(0.38);
const RAIL_COLOUR = new THREE.Color(C.amber).multiplyScalar(0.62);
const ABUTMENT_COLOUR = new THREE.Color(C.winterMuted);
const DEEP = new THREE.Color(C.winterDeep);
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

/** Base timber colour, pulled toward winterDeep the lower the vertex sits. Runs
 *  after translation, so Y is world height. */
function paintUnderside(g: THREE.BufferGeometry, base: THREE.Color): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const depth = clamp01((UNDERSIDE_TOP - pos.getY(i)) / (UNDERSIDE_TOP - UNDERSIDE_LOW));
    scratch.copy(base).lerp(DEEP, UNDERSIDE_DARKEN * depth);
    scratch.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

/** Arch profile: y = 1.0 at the ends, -0.5 at mid-span, as a parabola in u (0..1). */
function archY(u: number): number {
  const drop = ARCH_END_Y - ARCH_MID_Y;
  return ARCH_END_Y - 4 * drop * u * (1 - u);
}

function buildGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < PLANK_COUNT; i++) {
    const g = new THREE.BoxGeometry(WIDTH, PLANK_THICK, PLANK_DEPTH);
    g.translate(0, DECK_Y - PLANK_THICK / 2, START_Z + PLANK_PITCH * (i + 0.5));
    paintSolid(g, i % 3 === 2 ? PLANK_DARK : PLANK_BRIGHT);
    parts.push(g);
  }

  for (const side of [-1, 1]) {
    const x = side * TRUSS_X;

    const stringer = new THREE.BoxGeometry(TRUSS_W, 0.3, SPAN);
    stringer.translate(x, 1.0, CENTRE_Z);
    paintUnderside(stringer, FRAME_COLOUR);
    parts.push(stringer);

    for (let i = 0; i < TRUSS_SEGMENTS; i++) {
      const u0 = i / TRUSS_SEGMENTS;
      const u1 = (i + 1) / TRUSS_SEGMENTS;
      const z0 = START_Z + SPAN * u0;
      const z1 = START_Z + SPAN * u1;
      const y0 = archY(u0);
      const y1 = archY(u1);
      const len = Math.hypot(z1 - z0, y1 - y0);
      const angle = Math.atan2(y1 - y0, z1 - z0);

      // The box runs along Z. rotateX(-angle) turns that axis to the chord.
      const seg = new THREE.BoxGeometry(TRUSS_W, TRUSS_H, len);
      seg.rotateX(-angle);
      seg.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
      paintUnderside(seg, FRAME_COLOUR);
      parts.push(seg);
    }

    const railX = side * RAIL_X;
    for (let i = 0; i < POST_COUNT; i++) {
      const post = new THREE.BoxGeometry(POST_W, RAIL_H, POST_W);
      post.translate(railX, DECK_Y + RAIL_H / 2, POST_Z0 + i * POST_STEP);
      paintSolid(post, RAIL_COLOUR);
      parts.push(post);
    }

    // Top rail's top face is at DECK_Y + RAIL_H, the height ceiling above.
    const topRail = new THREE.BoxGeometry(0.1, 0.1, SPAN);
    topRail.translate(railX, DECK_Y + RAIL_H - 0.05, CENTRE_Z);
    paintSolid(topRail, RAIL_COLOUR);
    parts.push(topRail);

    const midRail = new THREE.BoxGeometry(0.08, 0.08, SPAN);
    midRail.translate(railX, DECK_Y + RAIL_H / 2, CENTRE_Z);
    paintSolid(midRail, RAIL_COLOUR);
    parts.push(midRail);
  }

  for (const z of ABUTMENT_Z) {
    const g = new THREE.BoxGeometry(5.0, 2.0, 1.6);
    g.translate(0, 0.4, z);
    paintSolid(g, ABUTMENT_COLOUR);
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('buildBridgeGeometry: merge failed');
  }
  return merged;
}

let cached: THREE.BufferGeometry | null = null;

/** Memoised. The geometry is in world space, so the mesh needs no transform. */
export function buildBridgeGeometry(): THREE.BufferGeometry {
  if (cached) return cached;
  cached = buildGeometry();
  return cached;
}

export function disposeBridgeGeometry(): void {
  cached?.dispose();
  cached = null;
}
