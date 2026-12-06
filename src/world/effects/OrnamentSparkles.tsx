import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';
import type { Channel } from '../../environment/channels';
import { createSparkleMaterial } from '../materials/sparkle';
import { mulberry32 } from '../placement';

/**
 * Sparkles scattered through the volume of the tree.
 *
 * Positions are written once, since the tree volume never moves. Size and alpha
 * are rewritten each frame so every point twinkles on its own rate and phase.
 */

/* Tree footprint: base at y=2 and apex at y=12, centred on the tree. */
const CENTRE_X = 0;
const CENTRE_Z = -198;
const BASE_Y = 2;
const TOP_Y = 12;
const BASE_RADIUS = 2.6;
const SEED = 0x6f726e61;

const SPARKLE_COUNT: Record<QualityTier, number> = { high: 32, balanced: 24, low: 16 };

export interface OrnamentSparklesProps {
  intensity: Channel<number>;
  quality: QualityTier;
}

export function OrnamentSparkles({ intensity, quality }: OrnamentSparklesProps): ReactElement {
  const pointsRef = useRef<THREE.Points>(null);
  const count = SPARKLE_COUNT[quality];

  const { geometry, material, phase, rate, baseSize } = useMemo(() => {
    const rng = mulberry32(SEED);
    const tints = [C.ornamentGold, C.crimson, C.winterSky].map((c) => new THREE.Color(c));
    const pos = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const phaseArr = new Float32Array(count);
    const rateArr = new Float32Array(count);
    const sizeArr = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      // Height first, then a radius that narrows toward the apex. The sqrt spreads
      // points through the cone's area rather than bunching them on its axis.
      const t = rng();
      const r = BASE_RADIUS * (1 - t) * Math.sqrt(rng());
      const a = rng() * Math.PI * 2;
      pos[i * 3] = CENTRE_X + Math.cos(a) * r;
      pos[i * 3 + 1] = BASE_Y + t * (TOP_Y - BASE_Y);
      pos[i * 3 + 2] = CENTRE_Z + Math.sin(a) * r;

      const tint = tints[i % tints.length];
      colours[i * 3] = tint.r;
      colours[i * 3 + 1] = tint.g;
      colours[i * 3 + 2] = tint.b;

      sizeArr[i] = 0.6 + rng() * 0.6;
      phaseArr[i] = rng() * Math.PI * 2;
      rateArr[i] = 1.2 + rng() * 1.6;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colours, 3));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(new Float32Array(count), 1));

    const mat = createSparkleMaterial();
    return { geometry: geo, material: mat, phase: phaseArr, rate: rateArr, baseSize: sizeArr };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const points = pointsRef.current;
    if (!points) return;
    const level = intensity.current;
    points.visible = level > 0;
    material.uniforms.uOpacity.value = level;
    if (level <= 0) return;

    const t = clock.elapsedTime;
    const size = geometry.getAttribute('aSize') as THREE.BufferAttribute;
    const alpha = geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const wave = 0.5 + 0.5 * Math.sin(t * rate[i] + phase[i]);
      size.setX(i, baseSize[i] * (0.5 + 0.5 * wave));
      alpha.setX(i, 0.2 + 0.8 * wave);
    }
    size.needsUpdate = true;
    alpha.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}
