import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { C } from '../../config/palette';
import type { QualityTier, Vec3T } from '../../config/types';
import type { Channel } from '../../environment/channels';
import { flakeTexture } from '../materials/halo';

/**
 * A golden wake behind the sleigh.
 *
 * The points form a history: index 0 is the newest sample at the origin and the
 * last index is the oldest. Each emission shifts the history back by one slot and
 * writes the origin into slot 0. Brightness falls off with slot index, and that
 * fall-off is baked into the vertex colours once, so only positions change per
 * frame.
 */

const TRAIL_COUNT: Record<QualityTier, number> = { high: 100, balanced: 75, low: 50 };
/* Emission rate. Time-based, so a 30 fps device and a 120 fps device lay the
 * same trail length. */
const EMIT_INTERVAL = 1 / 60;
const MAX_DT = 0.05;

export interface SleighTrailProps {
  intensity: Channel<number>;
  origin: Channel<Vec3T>;
  quality: QualityTier;
}

export function SleighTrail({ intensity, origin, quality }: SleighTrailProps): ReactElement {
  const pointsRef = useRef<THREE.Points>(null);
  const count = TRAIL_COUNT[quality];

  const { geometry, material, history } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const gold = new THREE.Color(C.ornamentGold);
    for (let i = 0; i < count; i++) {
      // Fade is quadratic in slot index, so the near wake is bright and the far
      // end dissolves before it reaches the eye.
      const k = Math.pow(1 - i / count, 2);
      colours[i * 3] = gold.r * k;
      colours[i * 3 + 1] = gold.g * k;
      colours[i * 3 + 2] = gold.b * k;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.3,
      map: flakeTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry: geo, material: mat, history: positions };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Accumulates real time between emissions. Reset when the trail is switched
  // off, so the first emission after a restart is not a burst.
  const timer = useRef(0);
  const wasOn = useRef(false);

  useFrame((_, delta) => {
    const points = pointsRef.current;
    if (!points) return;
    const level = intensity.current;
    points.visible = level > 0;
    material.opacity = level;

    if (level <= 0) {
      wasOn.current = false;
      timer.current = 0;
      return;
    }

    const [ox, oy, oz] = origin.current;
    if (!wasOn.current) {
      // Fill the whole history with the origin so the trail starts as a short
      // cluster at the sleigh rather than a line from world zero.
      for (let i = 0; i < count; i++) {
        history[i * 3] = ox;
        history[i * 3 + 1] = oy;
        history[i * 3 + 2] = oz;
      }
      wasOn.current = true;
    }

    timer.current += Math.min(delta, MAX_DT);
    if (timer.current >= EMIT_INTERVAL) {
      timer.current -= EMIT_INTERVAL;
      history.copyWithin(3, 0, (count - 1) * 3);
      history[0] = ox;
      history[1] = oy;
      history[2] = oz;
    }

    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}
