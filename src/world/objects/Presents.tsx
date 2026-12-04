import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { C } from '../../config/palette';
import { buildPresentGeometry, disposePropGeometries } from '../geometry/props';
import { getMaterial } from '../materials/registry';
import { presentPlacements } from '../placement';
import type { Placement } from '../placement';

/* Indexed by Placement.variant. Tints the whole instance, see buildPresentGeometry. */
const PAINT: readonly THREE.Color[] = [C.red, C.pine, C.gold, C.cream].map(
  (hex) => new THREE.Color(hex),
);

/* Module-level scratch: one Object3D reused for every instance. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

/* Culling sphere for the instanced mesh. Three cannot infer it from instances. */
function boundsSphere(list: readonly Placement[]): THREE.Sphere | null {
  if (list.length === 0) return null;
  const box = new THREE.Box3();
  for (const p of list) {
    const [x, y, z] = p.position;
    box.expandByPoint(boundsTmp.set(x, y, z));
    // A present is under a metre tall after scaling.
    box.expandByPoint(boundsTmp.set(x, y + 1, z));
  }
  box.expandByScalar(1);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

/*
 * Presents never animate, so matrices and colours are written once, in a layout
 * effect. There is deliberately no useFrame here.
 */
export function Presents(): ReactElement {
  const placements = useMemo(() => presentPlacements(), []);
  const geometry = useMemo(() => buildPresentGeometry(), []);
  const material = getMaterial('wood');
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.position[0], p.position[1], p.position[2]);
      dummy.rotation.set(0, p.rotationY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, PAINT[p.variant]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = boundsSphere(placements);
  }, [placements]);

  useEffect(() => {
    return () => {
      disposePropGeometries();
    };
  }, []);

  return (
    <instancedMesh ref={meshRef} args={[geometry, material, placements.length]} />
  );
}
