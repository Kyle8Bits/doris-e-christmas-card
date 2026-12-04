import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildMountainGeometry, disposeReliefGeometries } from '../geometry/relief';
import { getMaterial } from '../materials/registry';
import { mountainPlacements } from '../placement';

/*
 * The seven peaks become one geometry and one mesh, so the whole range costs a
 * single draw call. Each peak has its own seed, so no two silhouettes match.
 * Achieved: 35 triangles for the range (5 per peak).
 */
function buildRange(): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (const p of mountainPlacements()) {
    // Clone before transforming: the per-seed geometry is cached and shared.
    const g = buildMountainGeometry(p.seed).clone();
    g.scale(p.radius, p.height, p.radius);
    g.translate(p.position[0], p.position[1], p.position[2]);
    pieces.push(g);
  }
  const merged = mergeGeometries(pieces, false);
  for (const g of pieces) g.dispose();
  if (!merged) throw new Error('buildRange: merge failed');
  return merged;
}

export function Mountains(): ReactElement {
  const geometry = useMemo(() => buildRange(), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      disposeReliefGeometries();
    };
  }, [geometry]);

  return <mesh geometry={geometry} material={getMaterial('mountain')} />;
}
