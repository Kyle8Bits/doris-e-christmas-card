import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { buildHillGeometry, disposeReliefGeometries } from '../geometry/relief';
import { getMaterial } from '../materials/registry';
import { hillPlacements } from '../placement';
import type { ReliefPlacement } from '../placement';

/* Module-level scratch: one Object3D reused for every instance. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

/*
 * Culling box for the instanced mesh. Three cannot infer it from instance
 * matrices. The 1.25 margin covers the jittered base ring at any Y rotation;
 * the 0.5 height factor covers the jittered crown (unit top is 0.47).
 */
function boundsSphere(list: readonly ReliefPlacement[]): THREE.Sphere {
  const box = new THREE.Box3();
  for (const p of list) {
    const [x, y, z] = p.position;
    const r = p.radius * 1.25;
    box.expandByPoint(boundsTmp.set(x - r, y, z - r));
    box.expandByPoint(boundsTmp.set(x + r, y + p.height * 0.5, z + r));
  }
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

export function Hills(): ReactElement {
  const placements = hillPlacements();
  const geometry = useMemo(() => buildHillGeometry(), []);
  const material = getMaterial('snow');
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    // The unit hill is radius 1 and already flattened, so the placement's radius
    // and height map straight onto X/Z and Y.
    placements.forEach((p, i) => {
      dummy.position.set(p.position[0], p.position[1], p.position[2]);
      dummy.rotation.set(0, p.rotationY, 0);
      dummy.scale.set(p.radius, p.height, p.radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = boundsSphere(placements);
  }, [placements]);

  useEffect(() => {
    return () => {
      disposeReliefGeometries();
    };
  }, []);

  return <instancedMesh ref={meshRef} args={[geometry, material, placements.length]} />;
}
