import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import * as THREE from 'three';
import { QUALITY } from '../../config/quality';
import type { QualityTier } from '../../config/types';
import { getMaterial } from '../materials/registry';
import { contactShadowPlacements } from '../placement';
import type { ShadowDecal } from '../placement';

/*
 * Contact shadows: one flat multiply-blended decal per object, lying on the ground.
 *
 * With no shadow map in this project, these decals are the only thing stopping
 * every object from looking like it is floating. That is the failure mode that
 * kills unshadowed low-poly scenes, so this component is not optional polish.
 */

/* Module-level scratch: one Object3D reused for every instance. */
const dummy = new THREE.Object3D();
const boundsTmp = new THREE.Vector3();

const EMPTY: readonly ShadowDecal[] = [];

/* Golden-ratio fraction, so neighbouring indices get well-spread yaws. */
const GOLDEN = 0.618033988749895;
const YAW_RANGE = 0.9;

/** Small per-instance yaw, in [-0.45, 0.45] rad. Breaks the gradient's squareness repeating. */
function yawFor(i: number): number {
  const f = i * GOLDEN;
  return (f - Math.floor(f) - 0.5) * YAW_RANGE;
}

/** Culling sphere. Each decal reaches its radius in X and Z, plus a margin for the yaw. */
function boundsSphere(list: readonly ShadowDecal[]): THREE.Sphere | null {
  if (list.length === 0) return null;
  const box = new THREE.Box3();
  for (const d of list) {
    const [x, y, z] = d.position;
    const r = d.radius * 1.5;
    box.expandByPoint(boundsTmp.set(x - r, y, z - r));
    box.expandByPoint(boundsTmp.set(x + r, y, z + r));
  }
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  return sphere;
}

export function ContactShadows({ quality }: { quality: QualityTier }): ReactElement {
  const enabled = QUALITY[quality].contactShadows;
  const decals = useMemo(
    () => (enabled ? contactShadowPlacements(quality) : EMPTY),
    [enabled, quality],
  );
  // Unit quad, lying flat: the decal's radius is applied per instance.
  const geometry = useMemo(() => {
    if (!enabled) return null;
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [enabled]);
  const material = getMaterial('contactShadow');
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  // Decals never move, so matrices are written once. There is deliberately no useFrame here.
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < decals.length; i++) {
      const d = decals[i];
      dummy.position.set(d.position[0], d.position[1], d.position[2]);
      dummy.rotation.set(0, yawFor(i), 0);
      dummy.scale.set(d.radius * 2, 1, d.radius * 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = boundsSphere(decals);
  }, [decals]);

  if (!geometry) return <group />;

  return <instancedMesh ref={meshRef} args={[geometry, material, decals.length]} />;
}
