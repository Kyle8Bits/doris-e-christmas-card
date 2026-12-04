import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityTier } from '../../config/types';
import { QUALITY } from '../../config/quality';
import { buildPineGeometry, disposePineGeometries } from '../geometry/pine';
import type { PineVariant } from '../geometry/pine';
import { getMaterial } from '../materials/registry';
import { PINE_COUNT, distanceToPath, pinePlacements } from '../placement';
import type { Placement } from '../placement';

const VARIANTS: readonly PineVariant[] = ['standard', 'hero', 'thin'];

/* Tip travel in world units. Larger reads as rubber on low-poly cones. */
const SWAY_TIP_M = 0.08;
/* Mirrors the far-band threshold in placement.ts. 'near' sways only inside it. */
const FAR_BAND_M = 25;

/*
 * Vertex-side sway. Injected after <project_vertex>, so the displacement is
 * applied to mvPosition after instanceMatrix has already rotated and scaled the
 * tree. That makes the push a world-space vector: every tree leans the same way
 * in the wind, whatever its Y rotation. Injecting before <begin_vertex> would
 * displace in tree-local space, so each tree would sway along its own rotated
 * axes and the forest would look like it has no common wind.
 */
const SWAY_UNIFORMS = /* glsl */ `
uniform float uTime;
uniform float uSway;
attribute float aSwayTip;

float pineHash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
`;

const SWAY_BODY = /* glsl */ `
float live = uSway * step(0.001, aSwayTip);
// Bend follows local height squared, so the base stays planted and the tip does
// most of the travel. aSwayTip is this tree's own top, so every variant bends
// to the same shape with one shared material.
float bend = clamp(max(transformed.y, 0.0) / max(aSwayTip, 0.001), 0.0, 1.0);
bend *= bend;
// Phase comes from the instance translation, so neighbours do not move in unison.
float phase = pineHash(instanceMatrix[3].xyz) * 6.2831853;
// Two periods, one per axis, so the motion reads as wind rather than a metronome.
vec3 push = vec3(sin(uTime * 1.10 + phase), 0.0, sin(uTime * 0.77 + phase * 1.3));
mvPosition.xyz += (viewMatrix * vec4(push * (${SWAY_TIP_M.toFixed(3)} * bend * live), 0.0)).xyz;
gl_Position = projectionMatrix * mvPosition;
`;

interface SwayMaterial {
  readonly material: THREE.MeshLambertMaterial;
  readonly uTime: { value: number };
  readonly uSway: { value: number };
}

/*
 * A private copy of 'pine'. The shared one also colours the decorated Christmas
 * tree, whose lights and ornaments are separate meshes that would not follow a
 * bending trunk. clone() copies every setting, and onBeforeCompile is set on
 * the copy only.
 */
function createSwayMaterial(): SwayMaterial {
  const material = getMaterial('pine').clone() as THREE.MeshLambertMaterial;
  const uTime = { value: 0 };
  const uSway = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uSway = uSway;
    // Both anchors exist in meshlambert.glsl.js (line 6 and line 39) in three r187.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SWAY_UNIFORMS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${SWAY_BODY}`);
  };
  return { material, uTime, uSway };
}

/* Mounted only while sway is on, so the 'off' tier never runs this per frame. */
function SwayClock({ uTime }: { uTime: { value: number } }): null {
  useFrame((state) => {
    uTime.value = state.clock.elapsedTime;
  });
  return null;
}

function splitByVariant(all: readonly Placement[]): Placement[][] {
  const out: Placement[][] = [[], [], []];
  for (const p of all) {
    out[p.variant].push(p);
  }
  return out;
}

/* Module-level scratch: one Object3D reused for every instance. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

/** Culling sphere for one instanced mesh. Three cannot infer it from instances. */
function boundsSphere(list: readonly Placement[]): THREE.Sphere | null {
  if (list.length === 0) return null;
  const box = new THREE.Box3();
  for (const p of list) {
    const [x, y, z] = p.position;
    box.expandByPoint(boundsTmp.set(x, y, z));
    // Hero trees reach about 16 m above their base after scaling.
    box.expandByPoint(boundsTmp.set(x, y + 16, z));
  }
  box.expandByScalar(4);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

export function PineForest({ quality }: { quality: QualityTier }): ReactElement {
  const swayMode = QUALITY[quality].treeSway;
  const swayOn = swayMode !== 'off';

  const groups = useMemo(() => splitByVariant(pinePlacements(PINE_COUNT, quality)), [quality]);
  const geometries = useMemo(() => VARIANTS.map((v) => buildPineGeometry(v)), []);
  const tipHeights = useMemo(
    () =>
      geometries.map((g) => {
        g.computeBoundingBox();
        return g.boundingBox?.max.y ?? 1;
      }),
    [geometries],
  );
  const sway = useMemo(() => createSwayMaterial(), []);

  const meshRefs = [
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
  ];

  useLayoutEffect(() => {
    groups.forEach((list, v) => {
      // Per-instance tree top, or 0 to hold a tree still. The near/far split is
      // carried per instance rather than by separate meshes, which would add
      // draw calls.
      const swayTip = new Float32Array(list.length);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const far = swayMode === 'near' && distanceToPath(p.position[0], p.position[2]) > FAR_BAND_M;
        swayTip[i] = far ? 0 : tipHeights[v];
      }
      geometries[v].setAttribute('aSwayTip', new THREE.InstancedBufferAttribute(swayTip, 1));

      const mesh = meshRefs[v].current;
      if (!mesh) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.position.set(p.position[0], p.position[1], p.position[2]);
        dummy.rotation.set(0, p.rotationY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = boundsSphere(list);
    });
  }, [groups, geometries, swayMode, tipHeights]);

  useLayoutEffect(() => {
    sway.uSway.value = swayOn ? 1 : 0;
  }, [sway, swayOn]);

  useEffect(() => {
    return () => {
      disposePineGeometries();
    };
  }, []);

  useEffect(() => {
    return () => {
      sway.material.dispose();
    };
  }, [sway]);

  return (
    <group>
      {swayOn && <SwayClock uTime={sway.uTime} />}
      {VARIANTS.map((v, i) => (
        <instancedMesh
          key={v}
          ref={meshRefs[i]}
          args={[geometries[i], sway.material, groups[i].length]}
        />
      ))}
    </group>
  );
}
