import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';
import { flakeTexture } from '../materials/halo';
import { mulberry32 } from '../placement';

/**
 * Small gold stars drifting upward along the walking path.
 *
 * Each star rises through a band from y=1 to y=4 and wraps back to the bottom,
 * so the field never empties. Twinkle is written into the vertex colours; with
 * additive blending, brightness in the colour is brightness on screen.
 */

const COUNT: Record<QualityTier, number> = { high: 40, balanced: 30, low: 20 };
const Z_NEAR = -50;
const Z_FAR = -180;
const Y_MIN = 1;
const Y_BAND = 3;
const X_SPREAD = 6;
const SEED = 0x73746172;

export interface StarParticlesProps {
  quality: QualityTier;
}

export function StarParticles({ quality }: StarParticlesProps): ReactElement {
  const count = COUNT[quality];

  const { geometry, material, state } = useMemo(() => {
    const rng = mulberry32(SEED);
    const pos = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const baseY = new Float32Array(count);
    const rise = new Float32Array(count);
    const phase = new Float32Array(count);
    const gold = new THREE.Color(C.gold);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() * 2 - 1) * X_SPREAD;
      baseY[i] = Y_MIN + rng() * Y_BAND;
      pos[i * 3 + 1] = baseY[i];
      pos[i * 3 + 2] = Z_NEAR + rng() * (Z_FAR - Z_NEAR);
      rise[i] = 0.05 + rng() * 0.08;
      phase[i] = rng() * Math.PI * 2;
      colours[i * 3] = gold.r;
      colours[i * 3 + 1] = gold.g;
      colours[i * 3 + 2] = gold.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.15,
      map: flakeTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: geo, material: mat, state: { baseY, rise, phase, gold } };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = geometry.getAttribute('color') as THREE.BufferAttribute;
    const { gold, baseY, rise, phase } = state;
    for (let i = 0; i < count; i++) {
      // The rise wraps at the band edges, so a star is a hard jump there. The
      // sine term takes its brightness to zero at both ends, which hides the jump.
      const travel = (baseY[i] - Y_MIN + t * rise[i]) % Y_BAND;
      pos.setY(i, Y_MIN + travel);
      const edge = Math.sin((Math.PI * travel) / Y_BAND);
      const twinkle = (0.45 + 0.55 * Math.sin(t * 2.1 + phase[i])) * edge;
      col.setXYZ(i, gold.r * twinkle, gold.g * twinkle, gold.b * twinkle);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  });

  return <points geometry={geometry} material={material} />;
}
