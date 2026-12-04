import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C } from '../../config/palette';
import { COTTAGES, WINDOW_SIZE } from './cottageSpec';
import type { CottageSpec } from './cottageSpec';

/*
 * One merged geometry per cottage variant. Origin is the base centre and local
 * +Z is the front: the window anchors in cottageSpec are written in that frame.
 *
 * Achieved triangle counts: variant 0 = 454 (4 windows, porch), variant 1 = 406
 * (4 windows), variant 2 = 358 (3 windows). The wall is 128 of each. It is
 * subdivided so the warm window bounce has vertices to land on; a bare box has
 * corners only and would show no bounce at all.
 */

/* Wall subdivisions: columns, rows, depth. Drives the vertex-painted bounce. */
const WALL_SEGMENTS = { width: 4, height: 4, depth: 2 } as const;

/* Window frame: four bars around the pane opening, not a solid box. A solid box
 * would sit in front of the emissive pane (which is centred on the same anchor)
 * and hide it. */
const FRAME_BAR = 0.08;
const FRAME_DEPTH = 0.08;

const ROOF_THICKNESS = 0.18;
const ROOF_EXTRA_WIDTH = 0.5;
const CAP_THICKNESS = 0.12;
const CAP_EXTRA_WIDTH = 0.7;
/* Snow sits this far above the roof surface. */
const CAP_LIFT = 0.1;
/* Stands in for a scalloped edge: the cap stops this far short of the eaves. */
const CAP_EAVES_GAP = 0.2;

const CHIMNEY_BELOW_EAVES = 0.4;
const CHIMNEY_CAP_HEIGHT = 0.08;
const CHIMNEY_CAP_OVERHANG = 0.03;

const DOOR_DEPTH = 0.1;
const PORCH_DEPTH = 1.2;
const PORCH_SLAB = 0.12;
const PORCH_POST = 0.12;
const PORCH_ROOF = 0.1;
/* Porch roof sits this far above the door head. */
const PORCH_CLEAR = 0.5;

/* Hand-painted occlusion and bounce, all in vertex colour. */
const GROUND_BAND = 0.25;
const GROUND_DARKEN = 0.4;
const UNDER_EAVE = 0.35;
const UNDER_EAVE_DARKEN = 0.3;
const BOUNCE_RADIUS = 1.1;
const BOUNCE_WARM = 0.35;

const WALL = new THREE.Color(C.amber).multiplyScalar(0.52);
const ROOF = new THREE.Color(C.winterDeep);
const SNOW = new THREE.Color(C.snow);
const CHIMNEY = new THREE.Color(C.winterMuted);
const DEEP = new THREE.Color(C.winterDeep);
const GOLD = new THREE.Color(C.gold);
const scratch = new THREE.Color();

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

function trimColour(trim: CottageSpec['trim']): THREE.Color {
  switch (trim) {
    case 'snow':
      return new THREE.Color(C.snow);
    case 'bronze':
      return new THREE.Color(C.amber);
    case 'berry':
      return new THREE.Color(C.red);
  }
}

/** A solid box centred on (x, y, z), painted one colour. */
function block(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  c: THREE.Color,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  paintSolid(g, c);
  g.translate(x, y, z);
  return g;
}

/** Wall box, bottom at y = 0, with the three hand-painted passes applied. */
function buildWall(spec: CottageSpec): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(
    spec.width,
    spec.eaves,
    spec.depth,
    WALL_SEGMENTS.width,
    WALL_SEGMENTS.height,
    WALL_SEGMENTS.depth,
  );
  paintSolid(g, WALL);
  g.translate(0, spec.eaves / 2, 0);
  shadeWall(g, spec);
  return g;
}

/*
 * Runs on the wall alone, before merging. After the merge the door, porch and
 * frames share the same vertex pool, and a height test would darken them too.
 * Positions are still in cottage space, so the window anchors apply directly.
 */
function shadeWall(g: THREE.BufferGeometry, spec: CottageSpec): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  const groundLimit = GROUND_BAND * spec.eaves;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    scratch.fromBufferAttribute(col, i);

    // Ground bounce: the lowest band fades toward the deep shadow tone.
    if (y < groundLimit) {
      scratch.lerp(DEEP, GROUND_DARKEN * (1 - Math.max(0, y) / groundLimit));
    }

    // Under-eave shade.
    const belowEaves = spec.eaves - y;
    if (belowEaves >= 0 && belowEaves < UNDER_EAVE) {
      scratch.lerp(DEEP, UNDER_EAVE_DARKEN * (1 - belowEaves / UNDER_EAVE));
    }

    // Window bounce: the nearest anchor sets the warmth, strongest at its centre.
    // This is what makes the glow read as light on the wall, not a sticker.
    let warm = 0;
    for (const w of spec.windows) {
      const dx = x - w.pos[0];
      const dy = y - w.pos[1];
      const dz = z - w.pos[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < BOUNCE_RADIUS) warm = Math.max(warm, 1 - d / BOUNCE_RADIUS);
    }
    if (warm > 0) scratch.lerp(GOLD, BOUNCE_WARM * warm);

    col.setXYZ(i, scratch.r, scratch.g, scratch.b);
  }
  col.needsUpdate = true;
}

/** Roof slope for one side. Local +Y is the outward normal, local +Z runs eaves to ridge. */
function roofSlab(
  spec: CottageSpec,
  side: 1 | -1,
  width: number,
  thickness: number,
  length: number,
  lift: number,
  ridgeward: number,
  c: THREE.Color,
): THREE.BufferGeometry {
  const run = spec.depth / 2;
  const rise = spec.ridge - spec.eaves;
  const slope = Math.hypot(run, rise);

  const g = new THREE.BoxGeometry(width, thickness, length);
  paintSolid(g, c);
  g.rotateX(side * Math.atan2(rise, run));

  // Mid-slope point, pushed along the normal by `lift`, slid toward the ridge by `ridgeward`.
  const nY = run / slope;
  const nZ = (side * rise) / slope;
  const rY = rise / slope;
  const rZ = (-side * run) / slope;
  const midY = spec.eaves + rise / 2;
  const midZ = (side * run) / 2;
  g.translate(0, midY + nY * lift + rY * ridgeward, midZ + nZ * lift + rZ * ridgeward);
  return g;
}

/** Triangle closing the open end of the roof at x. The ridge runs along X, so these face +-X. */
function gableFill(spec: CottageSpec, x: number): THREE.BufferGeometry {
  const hz = spec.depth / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([x, spec.eaves, -hz, x, spec.eaves, hz, x, spec.ridge, 0]),
      3,
    ),
  );
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
  // Winding chosen so the normal points outward on each end.
  g.setIndex(x > 0 ? [0, 2, 1] : [0, 1, 2]);
  g.computeVertexNormals();
  paintSolid(g, WALL);
  return g;
}

/** Four bars forming a window frame around a WINDOW_SIZE opening, in local space. */
function frameBars(c: THREE.Color): THREE.BufferGeometry[] {
  const iw = WINDOW_SIZE.width;
  const ih = WINDOW_SIZE.height;
  const t = FRAME_BAR;
  return [
    block(iw + 2 * t, t, FRAME_DEPTH, 0, ih / 2 + t / 2, 0, c),
    block(iw + 2 * t, t, FRAME_DEPTH, 0, -(ih / 2 + t / 2), 0, c),
    block(t, ih, FRAME_DEPTH, -(iw / 2 + t / 2), 0, 0, c),
    block(t, ih, FRAME_DEPTH, iw / 2 + t / 2, 0, 0, c),
  ];
}

function buildGeometry(spec: CottageSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trim = trimColour(spec.trim);
  const halfW = spec.width / 2;
  const frontZ = spec.depth / 2;
  const slope = Math.hypot(spec.depth / 2, spec.ridge - spec.eaves);

  parts.push(buildWall(spec));

  for (const side of [1, -1] as const) {
    parts.push(roofSlab(spec, side, spec.width + ROOF_EXTRA_WIDTH, ROOF_THICKNESS, slope, 0, 0, ROOF));
  }
  parts.push(gableFill(spec, -halfW), gableFill(spec, halfW));

  // Snow cap: sits on the roof, a little wider, stopping short of the eaves.
  const capLift = ROOF_THICKNESS / 2 + CAP_LIFT + CAP_THICKNESS / 2;
  for (const side of [1, -1] as const) {
    parts.push(
      roofSlab(
        spec,
        side,
        spec.width + CAP_EXTRA_WIDTH,
        CAP_THICKNESS,
        slope - CAP_EAVES_GAP,
        capLift,
        CAP_EAVES_GAP / 2,
        SNOW,
      ),
    );
  }

  // Chimney: from just inside the wall up to its mouth, then the snow cap on top.
  const ch = spec.chimney;
  const base = spec.eaves - CHIMNEY_BELOW_EAVES;
  parts.push(block(ch.size, ch.top - base, ch.size, ch.x, (base + ch.top) / 2, ch.z, CHIMNEY));
  const capSize = ch.size + 2 * CHIMNEY_CAP_OVERHANG;
  parts.push(
    block(capSize, CHIMNEY_CAP_HEIGHT, capSize, ch.x, ch.top + CHIMNEY_CAP_HEIGHT / 2, ch.z, SNOW),
  );

  // Door, bottom on the ground, embedded in the front wall.
  parts.push(
    block(spec.door.width, spec.door.height, DOOR_DEPTH, 0, spec.door.height / 2, frontZ, trim),
  );

  for (const w of spec.windows) {
    for (const bar of frameBars(trim)) {
      bar.rotateY(w.yaw);
      bar.translate(w.pos[0], w.pos[1], w.pos[2]);
      parts.push(bar);
    }
  }

  if (spec.porch) {
    const slabW = spec.width * 0.6;
    const slabZ = frontZ + PORCH_DEPTH / 2;
    const roofY = spec.door.height + PORCH_CLEAR;
    const postH = roofY - PORCH_SLAB;
    const postZ = frontZ + PORCH_DEPTH - PORCH_POST / 2;
    parts.push(block(slabW, PORCH_SLAB, PORCH_DEPTH, 0, PORCH_SLAB / 2, slabZ, WALL));
    for (const sx of [-1, 1]) {
      parts.push(
        block(
          PORCH_POST,
          postH,
          PORCH_POST,
          sx * (slabW / 2 - PORCH_POST / 2),
          PORCH_SLAB + postH / 2,
          postZ,
          WALL,
        ),
      );
    }
    parts.push(block(slabW + 0.3, PORCH_ROOF, PORCH_DEPTH, 0, roofY + PORCH_ROOF / 2, slabZ, SNOW));
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('buildCottageGeometry: merge failed');
  }
  return merged;
}

const cache = new Map<number, THREE.BufferGeometry>();

/** Memoised per variant index into COTTAGES. */
export function buildCottageGeometry(variant: number): THREE.BufferGeometry {
  const hit = cache.get(variant);
  if (hit) return hit;
  const spec = COTTAGES[variant];
  if (!spec) throw new Error(`buildCottageGeometry: no cottage variant ${variant}`);
  const g = buildGeometry(spec);
  cache.set(variant, g);
  return g;
}

export function disposeCottageGeometries(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
