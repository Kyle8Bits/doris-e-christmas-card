import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../../config/palette';
import type { QualityTier, Vec3T } from '../../config/types';
import type { Channel } from '../../environment/channels';

/**
 * A glowing gold ring that circles the Christmas tree.
 *
 * The outer group carries the spin about world Y. The inner torus is tilted off
 * the horizontal, so the ring precesses around the tree rather than turning like
 * a flat disc on its own axis.
 */

const TREE_POSITION: Vec3T = [0, 7, -198];
/* Radians from horizontal. The torus axis is Z by default, so PI/2 lays it flat. */
const TILT = Math.PI / 2 - 0.35;
const SPIN_RATE = 0.3;
const MAX_DT = 0.05;

export interface MagicRibbonProps {
  intensity: Channel<number>;
  quality: QualityTier;
}

export function MagicRibbon({ intensity }: MagicRibbonProps): ReactElement {
  const groupRef = useRef<THREE.Group>(null);

  const { geometry, material } = useMemo(() => {
    // 3 radial × 16 tubular × 2 = 96 triangles, under the 100 budget.
    const geo = new THREE.TorusGeometry(2.8, 0.12, 3, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: C.gold,
      emissive: C.gold,
      emissiveIntensity: 1.6,
      roughness: 0.4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    return { geometry: geo, material: mat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const level = intensity.current;
    group.visible = level > 0;
    if (level <= 0) return;
    material.opacity = level;
    group.rotation.y += SPIN_RATE * Math.min(delta, MAX_DT);
  });

  return (
    <group ref={groupRef} position={TREE_POSITION}>
      <mesh geometry={geometry} material={material} rotation={[TILT, 0, 0]} />
    </group>
  );
}
