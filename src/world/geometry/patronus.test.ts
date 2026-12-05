// Patronus geometry: structural and silhouette assertions.
//
// The camera passes these animals at 18-28 m, so the only thing that reads is the
// outline. Each assertion below guards a relation that would be invisible on a
// desktop monitor and wrong on a phone: a leg floating above the ground, a stag
// shorter than a doe, a bear that reads as a deer because its head sits too high.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildPatronus } from './patronus';
import type { PatronusParts, PatronusSpecies } from './patronus';

const SPECIES: readonly PatronusSpecies[] = ['rabbit', 'fox', 'doe', 'stag', 'bear'];
const TRIANGLE_BUDGET = 400;
const TOTAL_BUDGET = 1800;

function triangles(g: THREE.BufferGeometry): number {
  const index = g.getIndex();
  return (index ? index.count : g.getAttribute('position').count) / 3;
}

function bodyBox(p: PatronusParts): THREE.Box3 {
  p.body.computeBoundingBox();
  if (!p.body.boundingBox) throw new Error('no body bounding box');
  return p.body.boundingBox.clone();
}

/** The head group placed at its pivot, in body space. */
function headBox(p: PatronusParts): THREE.Box3 {
  p.head.computeBoundingBox();
  if (!p.head.boundingBox) throw new Error('no head bounding box');
  return p.head.boundingBox.clone().translate(new THREE.Vector3(...p.headPivot));
}

function fullBox(p: PatronusParts): THREE.Box3 {
  return bodyBox(p).union(headBox(p));
}

/** Top of the head, the number the camera frames. Taken from geometry, not the field. */
function topOf(s: PatronusSpecies): number {
  return fullBox(buildPatronus(s)).max.y;
}

function headTopOf(s: PatronusSpecies): number {
  return headBox(buildPatronus(s)).max.y;
}

describe('patronus geometry builds', () => {
  it.each(SPECIES)('%s builds with body and head', (s) => {
    const p = buildPatronus(s);
    expect(triangles(p.body)).toBeGreaterThan(0);
    expect(triangles(p.head)).toBeGreaterThan(0);
  });

  it.each(SPECIES)('%s geometry is non-indexed and carries a colour attribute', (s) => {
    const p = buildPatronus(s);
    for (const g of [p.body, p.head]) {
      expect(g.getIndex(), 'patronus geometry must be non-indexed').toBeNull();
      const colour = g.getAttribute('color');
      expect(colour, 'needs a vertex colour attribute').toBeTruthy();
      expect(colour.count).toBe(g.getAttribute('position').count);
    }
  });

  it.each(SPECIES)('%s has finite coordinates everywhere', (s) => {
    const p = buildPatronus(s);
    for (const g of [p.body, p.head]) {
      const data = (g.getAttribute('position') as THREE.BufferAttribute).array;
      for (let i = 0; i < data.length; i++) {
        if (!Number.isFinite(data[i])) throw new Error(`position[${i}] is ${data[i]}`);
      }
    }
  });

  it('returns identical geometry on every call for a given species', () => {
    for (const s of SPECIES) {
      expect(buildPatronus(s)).toBe(buildPatronus(s));
    }
  });
});

describe('the animal stands on the ground', () => {
  it.each(SPECIES)('%s body bottom sits at y = 0', (s) => {
    // Legs run from y = 0. A body that floats leaves a visible gap under the
    // hooves, and one that sinks buries the feet in the snow.
    expect(Math.abs(bodyBox(buildPatronus(s)).min.y)).toBeLessThan(1e-3);
  });

  it.each(SPECIES)('%s overall height matches its height field within 5%%', (s) => {
    const p = buildPatronus(s);
    const top = fullBox(p).max.y;
    expect(Math.abs(top - p.height) / p.height).toBeLessThan(0.05);
  });

  it.each(SPECIES)('%s nose-to-tail length matches its length field within 15%%', (s) => {
    // The glow radius is derived from this, so a drifted length misplaces the halo.
    const p = buildPatronus(s);
    const box = fullBox(p);
    const measured = box.max.z - box.min.z;
    expect(Math.abs(measured - p.length) / p.length).toBeLessThan(0.15);
  });
});

describe('the silhouette reads as the right animal', () => {
  it('the stag stands taller than the doe, the doe than the fox, the fox than the rabbit', () => {
    expect(topOf('stag')).toBeGreaterThan(topOf('doe'));
    expect(topOf('doe')).toBeGreaterThan(topOf('fox'));
    expect(topOf('fox')).toBeGreaterThan(topOf('rabbit'));
  });

  it("the bear's head top is lower than the doe's, though the bear is heavier", () => {
    // The bear is carried low and broad. Head above the doe's would make it a
    // second deer at distance, which is exactly the confusion this avoids.
    expect(headTopOf('bear')).toBeLessThan(headTopOf('doe'));
  });

  it('the rabbit ears rise well above its head', () => {
    // The ears are the silhouette at distance. If they shrink into the skull the
    // rabbit reads as a blob.
    const p = buildPatronus('rabbit');
    const earRise = headBox(p).max.y - p.headPivot[1];
    expect(earRise).toBeGreaterThan(0.25);
  });
});

describe('triangle budget', () => {
  it.each(SPECIES)('%s stays under %i triangles', (s) => {
    const p = buildPatronus(s);
    const total = triangles(p.body) + triangles(p.head);
    expect(total, `${s} is ${total} triangles`).toBeLessThan(TRIANGLE_BUDGET);
  });

  it(`all five species together stay under ${TOTAL_BUDGET}`, () => {
    let total = 0;
    for (const s of SPECIES) {
      const p = buildPatronus(s);
      total += triangles(p.body) + triangles(p.head);
    }
    expect(total).toBeLessThan(TOTAL_BUDGET);
  });
});
