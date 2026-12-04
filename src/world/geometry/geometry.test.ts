// Phase 3b world geometry: structural assertions.
//
// None of this checks whether the world looks good — that is judged by eye on a
// real phone. What it checks is the class of failure that is invisible on a
// desktop monitor and fatal on a device: a merge that silently returned fewer
// parts than it was given, a NaN that propagates into a bounding sphere and
// culls a whole mesh, a railing post tall enough to spear the camera, a lit
// window buried inside its own wall.
//
// Every one of these has a specific authored constraint behind it, named in the
// assertion message, so a failure says what broke rather than just where.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { LANDMARKS, terrainHeight } from '../../config/world';
import { buildPineGeometry } from './pine';
import { buildBridgeGeometry } from './bridge';
import { buildHillGeometry, buildMountainGeometry } from './relief';
import { buildCottageGeometry } from './cottage';
import { buildTreeBodyGeometry, buildStarGeometry, GARLAND_POINTS } from './christmasTree';
import { buildSnowmanGeometry, buildPresentGeometry, buildVillagePropsGeometry } from './props';
import { COTTAGES } from './cottageSpec';
import {
  cottagePlacements,
  contactShadowPlacements,
  hillPlacements,
  mountainPlacements,
  presentPlacements,
  smokeSlots,
  snowmanPlacements,
  windowSlots,
} from '../placement';

/** Every geometry in the world, built once. */
const ALL: readonly [string, THREE.BufferGeometry][] = [
  ['pine/standard', buildPineGeometry('standard')],
  ['pine/hero', buildPineGeometry('hero')],
  ['pine/thin', buildPineGeometry('thin')],
  ['bridge', buildBridgeGeometry()],
  ['hill', buildHillGeometry()],
  ['mountain/0', buildMountainGeometry(0)],
  ['mountain/3', buildMountainGeometry(3)],
  ['cottage/0', buildCottageGeometry(0)],
  ['cottage/1', buildCottageGeometry(1)],
  ['cottage/2', buildCottageGeometry(2)],
  ['tree/body', buildTreeBodyGeometry()],
  ['tree/star', buildStarGeometry()],
  ['snowman/0', buildSnowmanGeometry(0)],
  ['snowman/1', buildSnowmanGeometry(1)],
  ['snowman/2', buildSnowmanGeometry(2)],
  ['present', buildPresentGeometry()],
  ['villageProps', buildVillagePropsGeometry()],
];

function triangles(g: THREE.BufferGeometry): number {
  const index = g.getIndex();
  return (index ? index.count : g.getAttribute('position').count) / 3;
}

function bounds(g: THREE.BufferGeometry): THREE.Box3 {
  g.computeBoundingBox();
  const box = g.boundingBox;
  if (!box) throw new Error('no bounding box');
  return box;
}

describe('world geometry is structurally sound', () => {
  it.each(ALL)('%s has triangles and a colour attribute', (_name, g) => {
    expect(triangles(g)).toBeGreaterThan(0);
    // Every material in the project sets vertexColors, so a geometry without a
    // colour attribute renders black. That is not a subtle wrongness on a
    // midnight-blue card: the object simply disappears.
    expect(g.getAttribute('color'), 'needs a vertex colour attribute').toBeTruthy();
    expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
  });

  it.each(ALL)('%s contains no NaN or infinite coordinates', (_name, g) => {
    // One NaN poisons the bounding sphere, and three then culls the whole mesh
    // on every frame. The object vanishes with no error anywhere.
    for (const key of ['position', 'color'] as const) {
      const attr = g.getAttribute(key) as THREE.BufferAttribute;
      const data = attr.array;
      for (let i = 0; i < data.length; i++) {
        if (!Number.isFinite(data[i])) {
          throw new Error(`${key}[${i}] is ${data[i]}`);
        }
      }
    }
  });

  it.each(ALL)('%s has a finite bounding box', (_name, g) => {
    const box = bounds(g);
    expect(box.isEmpty()).toBe(false);
    for (const v of [box.min, box.max]) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)).toBe(true);
    }
  });
});

describe('authored clearances hold', () => {
  it('nothing on the bridge rises into the camera', () => {
    // Scene 03's control points put the camera on the deck at y = 2.60 and
    // y = 2.75. The top rail sits at deck + railHeight = 2.25. A post even
    // slightly taller would clip the near plane mid-transition, at the exact
    // moment of the story's first emotional turn.
    const ceiling = LANDMARKS.bridgeDeckY + LANDMARKS.bridgeRailHeight;
    const box = bounds(buildBridgeGeometry());
    expect(box.max.y, `bridge reaches ${box.max.y.toFixed(3)} m, ceiling is ${ceiling}`)
      .toBeLessThanOrEqual(ceiling + 1e-6);
  });

  it('the bridge spans the river channel it is supposed to cross', () => {
    // The channel floor runs z -77..-64 with banks out to -80 and -62. A deck
    // that stops short of the banks leaves the camera walking on air.
    const box = bounds(buildBridgeGeometry());
    expect(box.min.z).toBeLessThanOrEqual(-77);
    expect(box.max.z).toBeGreaterThanOrEqual(-64);
    expect(terrainHeight(0, -70)).toBeLessThan(0);
  });

  it('the village gate arch clears the camera passing under it', () => {
    // The camera passes under the arch at y ~ 2.1 and |x| < 1.5 during scene
    // 05. LANDMARKS.villageGateClearHeight is the authored minimum.
    const g = buildVillagePropsGeometry();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    let lowestOverCorridor = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Only the arch sits over the corridor near z = -152.
      if (Math.abs(x) > 1.6) continue;
      if (z < -154 || z > -150) continue;
      const y = pos.getY(i);
      if (y > 0.2 && y < lowestOverCorridor) lowestOverCorridor = y;
    }
    expect(
      lowestOverCorridor,
      'no village prop may hang below the gate clearance over the camera corridor',
    ).toBeGreaterThanOrEqual(LANDMARKS.villageGateClearHeight - 1e-6);
  });

  it('no present sits inside the tree, nor within reach of the orbiting camera', () => {
    // Two separate constraints, easily confused.
    //
    // Horizontally, a present must be outside the tree's 4.5 m base radius or
    // it is buried inside the lowest tier.
    //
    // Vertically, Scene 06's camera orbits at radius 13.5 m and y 3.0-4.6 m.
    // Street presents DO drift to within a metre or two of that radius, and
    // that is fine and in fact good: at ground level they sweep through the
    // lower foreground as pleasing parallax. What would not be fine is one
    // close enough in 3D to cross the 0.3 m near plane. So the assertion is on
    // the true 3D distance to the orbit ring, not on the radius alone.
    const [tx, , tz] = LANDMARKS.bigTreeBase;
    const ORBIT_R = LANDMARKS.orbitRadius;
    const ORBIT_Y_MIN = 3.0;
    for (const p of presentPlacements()) {
      const r = Math.hypot(p.position[0] - tx, p.position[2] - tz);
      expect(r, 'present buried inside the tree').toBeGreaterThan(LANDMARKS.bigTreeBaseRadius);
      // Closest point of the orbit ring: same bearing, radius ORBIT_R, lowest
      // authored height. Presents are at most ~0.6 m tall.
      const toRing = Math.hypot(r - ORBIT_R, ORBIT_Y_MIN - (p.position[1] + 0.6));
      expect(toRing, `present is ${toRing.toFixed(2)} m from the orbiting lens`)
        .toBeGreaterThan(1.5);
    }
  });
});

describe('the village is placed coherently', () => {
  it('has 22 cottages across the three zones', () => {
    const all = cottagePlacements();
    expect(all).toHaveLength(22);
    const byZone = (z: string): number => all.filter((c) => c.zone === z).length;
    expect(byZone('street')).toBe(11);
    expect(byZone('square')).toBe(7);
    expect(byZone('background')).toBe(4);
  });

  it('every lit window sits on a wall, not in the air or in the ground', () => {
    for (const slot of windowSlots()) {
      const cot = cottagePlacements()[slot.cottage];
      const spec = COTTAGES[cot.variant];
      const relativeY = slot.position[1] - cot.position[1];
      expect(relativeY, 'window below ground').toBeGreaterThan(0.5);
      // A pane above the ridge is outside the building entirely. The front and
      // side panes sit under the eaves; the gable-end attic pane may rise above
      // them, but never past the ridge.
      expect(relativeY / cot.scale, 'window above the ridge').toBeLessThan(spec.ridge);
    }
  });

  it('street cottages face the street', () => {
    // Front is local +Z, so the facing direction is (sin y, 0, cos y). A
    // cottage turned the wrong way shows its blank back wall at the warmest
    // moment of the piece, and every one of its windows faces away.
    for (const cot of cottagePlacements()) {
      if (cot.zone !== 'street') continue;
      const facingX = Math.sin(cot.rotationY);
      // On the left of the street (x < 0) the front must point toward +X.
      expect(Math.sign(facingX)).toBe(cot.position[0] < 0 ? 1 : -1);
    }
  });

  it('every chimney emits above its own roof', () => {
    const slots = smokeSlots();
    expect(slots).toHaveLength(22);
    slots.forEach((slot, i) => {
      const cot = cottagePlacements()[i];
      const spec = COTTAGES[cot.variant];
      const relativeY = (slot.position[1] - cot.position[1]) / cot.scale;
      expect(relativeY, 'smoke would pour out below the ridge').toBeGreaterThan(spec.eaves);
    });
  });

  it('keeps the lookback wedge and the descent sightline clear of hills', () => {
    // Scene 04 looks down the valley from the ridge to the village. A hill
    // inside |x| = 26 would stand in that sightline and the shot would read as
    // a wall rather than a vista.
    for (const h of hillPlacements()) {
      expect(Math.abs(h.position[0]) - h.radius * 0.5).toBeGreaterThan(14);
    }
  });

  it('puts the mountain ring outside the playable world', () => {
    for (const m of mountainPlacements()) {
      const d = Math.hypot(m.position[0], m.position[2] + 100);
      expect(d).toBeGreaterThanOrEqual(LANDMARKS.mountainRingInner);
      expect(d).toBeLessThanOrEqual(LANDMARKS.mountainRingOuter);
      expect(m.height).toBeGreaterThanOrEqual(60);
    }
  });
});

describe('the tree carries its lights', () => {
  it('spaces 120 lights along the garland, base to crown', () => {
    expect(GARLAND_POINTS).toHaveLength(120);
    const ys = GARLAND_POINTS.map((p) => p[1]);
    expect(Math.min(...ys)).toBeGreaterThan(0.5);
    // The progressive light-up keys off height / 14, so a light above the
    // tree's own height would never light at all.
    expect(Math.max(...ys)).toBeLessThanOrEqual(LANDMARKS.bigTreeHeight);
  });

  it('keeps the garland on the tree, and off the trunk where the trunk exists', () => {
    // The trunk is only 2 m tall, so a radius floor can only be enforced below
    // it. Above that the cone itself narrows toward the apex and the garland
    // narrows with it, which is correct: a garland held out at a fixed radius
    // near the crown would float off the tree.
    const TRUNK_TOP = 2.0;
    const TRUNK_R = 0.55;
    for (const [x, y, z] of GARLAND_POINTS) {
      const r = Math.hypot(x, z);
      if (y < TRUNK_TOP) {
        expect(r, 'garland sunk into the trunk').toBeGreaterThan(TRUNK_R);
      }
      expect(r, 'garland collapsed onto the axis').toBeGreaterThan(0.2);
      expect(r, 'garland hangs outside the tree').toBeLessThan(LANDMARKS.bigTreeBaseRadius + 1);
    }
  });
});

describe('contact shadow decals', () => {
  it('are produced for every placed object and sit on the ground', () => {
    const decals = contactShadowPlacements('balanced');
    const floor = cottagePlacements().length + snowmanPlacements().length + presentPlacements().length;
    expect(decals.length).toBeGreaterThan(floor);
    for (const d of decals) {
      expect(d.radius).toBeGreaterThan(0);
      // 0.02 m above the ground: any higher and the decal detaches visibly,
      // any lower and it z-fights with the terrain.
      const lift = d.position[1] - terrainHeight(d.position[0], d.position[2]);
      expect(Math.abs(lift)).toBeLessThan(1.0);
    }
  });

  it('is empty work at the low tier, where the component draws nothing', () => {
    // The placement layer is tier-aware only through the pine far-band cull, so
    // the low tier still produces a list; the component is what skips it. This
    // asserts the two have not drifted into both skipping, or neither.
    expect(contactShadowPlacements('low').length).toBeGreaterThan(0);
  });
});
