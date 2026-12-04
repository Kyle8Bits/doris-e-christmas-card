import { useEffect, useMemo } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { LANDMARKS, PATH_WIDTH, terrainHeight } from '../../config/world';
import type { Channel } from '../../environment/channels';
import { pathPointAt } from '../placement';
import { groundHeight } from './Terrain';

const SEGMENTS = 160;
const LIFT = 0.04;
const EDGE_BAND = 0.35;
const HALF = PATH_WIDTH / 2;

/* Four columns across the ribbon: outer edge, edge-band inner, band inner, outer edge. */
const COLS = [-HALF, -HALF + EDGE_BAND, HALF - EDGE_BAND, HALF];

/* The travelled stretch is warmed in the shader. The edge is soft so the boundary
 * reads as light fading on snow, not a seam. The mix and gain stay small: the
 * path should look lit from within, not glow. */
const TRAIL_EDGE = 0.03;
const TRAIL_MIX = 0.32;
const TRAIL_GAIN = 1.1;

/**
 * Ribbon along the path. Each row is four vertices: the two outer columns are
 * the darker edge band, the two inner columns are plain snow. Heights come from
 * the same ground function as the terrain mesh, so the path sits on it. Over
 * the river (ground below -1) it sits at bridge-deck height instead.
 *
 * Each vertex also carries its path parameter `aU`, the same u the trail
 * channel is expressed in, so the shader can decide travelled or not per pixel.
 */
function buildRibbon(): THREE.BufferGeometry {
  const rows = SEGMENTS + 1;
  const cols = COLS.length;
  const positions = new Float32Array(rows * cols * 3);
  const colours = new Float32Array(rows * cols * 3);
  const along = new Float32Array(rows * cols);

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

      along[r * cols + k] = u;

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
  g.setAttribute('aU', new THREE.BufferAttribute(along, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * A private copy of the 'snowLit' settings, not the shared singleton. The trail
 * hook changes the compiled program, and the singleton is used elsewhere. The
 * polygon offset is copied too: the ribbon must still win the depth test
 * against the terrain under it.
 */
function createPathMaterial(trailUniform: { value: number }, warmUniform: { value: THREE.Color }) {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(1.12, 1.12, 1.12),
    roughness: 0.95,
    metalness: 0,
    vertexColors: true,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTrail = trailUniform;
    shader.uniforms.uWarm = warmUniform;

    // Chunk names checked against three r187 meshphysical.glsl.js.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aU;\nvarying float vU;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = aU;');

    // Warm the diffuse before lighting, after vertex colour has been applied in
    // color_fragment, so the warm tint still goes through the scene lights.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vU;\nuniform float uTrail;\nuniform vec3 uWarm;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float lit = 1.0 - smoothstep(uTrail - ${TRAIL_EDGE}, uTrail, vU);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWarm, lit * ${TRAIL_MIX}) * mix(1.0, ${TRAIL_GAIN}, lit);`,
      );
  };

  return material;
}

export function SnowPath({ trail }: { trail: Channel<number> }): ReactElement {
  const geometry = useMemo(() => buildRibbon(), []);

  const { material, trailUniform } = useMemo(() => {
    const trailUniform = { value: 0 };
    const warmUniform = { value: new THREE.Color(C.cream) };
    return { material: createPathMaterial(trailUniform, warmUniform), trailUniform };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    trailUniform.value = trail.current;
  });

  return <mesh geometry={geometry} material={material} />;
}
