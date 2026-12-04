import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import type { QualityTier } from '../../config/types';
import { buildPineGeometry, disposePineGeometries } from '../geometry/pine';
import type { PineVariant } from '../geometry/pine';
import { getMaterial } from '../materials/registry';
import { PINE_COUNT, pinePlacements } from '../placement';
import type { Placement } from '../placement';

const VARIANTS: readonly PineVariant[] = ['standard', 'hero', 'thin'];

/* Module-level scratch: one Object3D reused for every instance. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

function splitByVariant(all: readonly Placement[]): Placement[][] {
  const out: Placement[][] = [[], [], []];
  for (const p of all) {
    out[p.variant].push(p);
  }
  return out;
}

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
  const groups = useMemo(() => splitByVariant(pinePlacements(PINE_COUNT, quality)), [quality]);
  const geometries = useMemo(() => VARIANTS.map((v) => buildPineGeometry(v)), []);
  const material = getMaterial('pine');

  const meshRefs = [
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
    useRef<THREE.InstancedMesh>(null),
  ];

  useLayoutEffect(() => {
    groups.forEach((list, v) => {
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
  }, [groups]);

  useEffect(() => {
    return () => {
      disposePineGeometries();
    };
  }, []);

  return (
    <group>
      {VARIANTS.map((v, i) => (
        <instancedMesh
          key={v}
          ref={meshRefs[i]}
          args={[geometries[i], material, groups[i].length]}
        />
      ))}
    </group>
  );
}
