import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { LANDMARKS, PATH_WIDTH, terrainHeight } from '../../config/world';
import { getMaterial } from '../materials/registry';
import { pathPointAt } from '../placement';
import { groundHeight } from './Terrain';

const SEGMENTS = 160;
const LIFT = 0.04;
const EDGE_BAND = 0.35;
const HALF = PATH_WIDTH / 2;

/* Four columns across the ribbon: outer edge, edge-band inner, band inner, outer edge. */
const COLS = [-HALF, -HALF + EDGE_BAND, HALF - EDGE_BAND, HALF];

/**
 * Ribbon along the path. Each row is four vertices: the two outer columns are
 * the darker edge band, the two inner columns are plain snow. Heights come from
 * the same ground function as the terrain mesh, so the path sits on it. Over
 * the river (ground below -1) it sits at bridge-deck height instead.
 */
function buildRibbon(): THREE.BufferGeometry {
  const rows = SEGMENTS + 1;
  const cols = COLS.length;
  const positions = new Float32Array(rows * cols * 3);
  const colours = new Float32Array(rows * cols * 3);

  const snow = new THREE.Color(C.snow);
  const edge = new THREE.Color(C.snow).lerp(new THREE.Color(C.winterMuted), 0.45);
  const scratch = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const u = r / SEGMENTS;
    const p = pathPointAt(u);
    const a = pathPointAt(u - 0.002);
    const b = pathPointAt(u + 0.002);
    const tx = b[0] - a[0];
    const tz = b[2] - a[2];
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    for (let k = 0; k < cols; k++) {
      const s = COLS[k];
      const x = p[0] + nx * s;
      const z = p[2] + nz * s;
      const ground = terrainHeight(x, z);
      const y = (ground < -1 ? LANDMARKS.bridgeDeckY : groundHeight(x, z)) + LIFT;

      const v = (r * cols + k) * 3;
      positions[v] = x;
      positions[v + 1] = y;
      positions[v + 2] = z;

      scratch.copy(k === 0 || k === cols - 1 ? edge : snow);
      scratch.toArray(colours, v);
    }
  }

  // Winding gives +Y normals (the path runs toward -Z).
  const indices: number[] = [];
  for (let r = 0; r < SEGMENTS; r++) {
    for (let k = 0; k < cols - 1; k++) {
      const a = r * cols + k;
      const b = a + 1;
      const d = a + cols;
      const c = d + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function SnowPath(): ReactElement {
  const geometry = useMemo(() => buildRibbon(), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <mesh geometry={geometry} material={getMaterial('snowLit')} />;
}
