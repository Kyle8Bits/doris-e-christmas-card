import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';
import type { Channel } from '../../environment/channels';

/**
 * Northern lights: soft horizontal ribbons high in the cold sky.
 *
 * Each ribbon is a subdivided plane whose vertices are displaced on the CPU every
 * frame. The grid is only 20 columns by 1 row, so the per-frame cost is tiny and
 * the whole aurora stays under 200 triangles.
 */

/** Ribbon placement: height above the ground, depth, and wave phase. */
const RIBBONS = [
  { y: 84, z: -100, phase: 0.0, speed: 0.22, colour: C.auroraTeal, strength: 0.55 },
  { y: 92, z: -102, phase: 2.1, speed: 0.17, colour: C.lavender, strength: 0.45 },
  { y: 98, z: -104, phase: 4.2, speed: 0.26, colour: C.auroraTeal, strength: 0.35 },
] as const;

interface RibbonProps {
  intensity: Channel<number>;
  spec: (typeof RIBBONS)[number];
}

function AuroraRibbon({ intensity, spec }: RibbonProps): ReactElement {
  const meshRef = useRef<THREE.Mesh>(null);

  const { geometry, material, base } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(60, 3, 20, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    // The untouched grid is kept so each frame displaces from rest, not from the
    // previous frame's displacement, which would drift the ribbon over time.
    const baseCopy = new Float32Array(pos.array);
    const mat = new THREE.MeshBasicMaterial({
      color: spec.colour,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return { geometry: geo, material: mat, base: baseCopy };
  }, [spec]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const level = intensity.current;
    mesh.visible = level > 0;
    if (level <= 0) return;

    material.opacity = level * spec.strength;

    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const t = clock.elapsedTime * spec.speed + spec.phase;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      // Two sines at different wavelengths read as a curtain that folds, not a
      // single repeating sine. Y carries the vertical sway, Z the depth bend.
      const wave = Math.sin(x * 0.11 + t) * 1.3 + Math.sin(x * 0.047 - t * 0.6) * 0.8;
      pos.setXY(i, x, y + wave);
      pos.setZ(i, base[i * 3 + 2] + Math.cos(x * 0.07 + t * 0.8) * 2.2);
    }
    pos.needsUpdate = true;
  });

  return (
    <mesh ref={meshRef} geometry={geometry} material={material} position={[0, spec.y, spec.z]} />
  );
}

export interface AuroraProps {
  intensity: Channel<number>;
  quality: QualityTier;
}

export function Aurora({ intensity, quality }: AuroraProps): ReactElement {
  // Low tier keeps two ribbons; the third adds little to the read of the sky.
  const count = quality === 'low' ? 2 : RIBBONS.length;
  return (
    <group>
      {RIBBONS.slice(0, count).map((spec) => (
        <AuroraRibbon key={spec.y} intensity={intensity} spec={spec} />
      ))}
    </group>
  );
}
