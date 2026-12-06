import { useEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshBasicMaterial, MultiplyBlending } from 'three';
import type { Group } from 'three';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';
import type { Channel, CharacterState } from '../../environment/channels';
import { pathPointAt } from '../placement';
import { groundHeight } from './Terrain';

/*
 * Hoof prints in the snow along the forest stretch of the path. Ten flat ovals,
 * alternating either side of the centreline. About 80 triangles.
 *
 * One shared multiply material carries the opacity. The opacity is written
 * from footprintsVisible in useFrame, so it changes without a React render.
 */

export interface ReindeerFootprintsProps {
  channels: { characters: Channel<CharacterState> };
  quality: QualityTier;
}

const PRINT_COUNT = 10;
const Z_NEAR = -20;
const Z_FAR = -60;
const SIDE_OFFSET = 0.45;
const HOOF_WIDTH = 0.12;
const HOOF_LENGTH = 0.17;
const LIFT = 0.07;
const SAMPLES = 1000;

interface Print {
  position: [number, number, number];
  heading: number;
}

/* Samples the path, then picks the point nearest each target z. */
function footprintPrints(): Print[] {
  const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => pathPointAt(i / SAMPLES));
  const prints: Print[] = [];
  for (let i = 0; i < PRINT_COUNT; i++) {
    const zTarget = Z_NEAR + (i * (Z_FAR - Z_NEAR)) / (PRINT_COUNT - 1);
    let best = 0;
    for (let s = 1; s < samples.length; s++) {
      if (Math.abs(samples[s][2] - zTarget) < Math.abs(samples[best][2] - zTarget)) best = s;
    }
    const u = best / SAMPLES;
    const [px, , pz] = pathPointAt(u);
    const [ax, , az] = pathPointAt(Math.max(0, u - 0.002));
    const [bx, , bz] = pathPointAt(Math.min(1, u + 0.002));
    const tx = bx - ax;
    const tz = bz - az;
    const len = Math.hypot(tx, tz) || 1;
    const side = i % 2 === 0 ? -SIDE_OFFSET : SIDE_OFFSET;
    const x = px + (-tz / len) * side;
    const z = pz + (tx / len) * side;
    prints.push({
      position: [x, groundHeight(x, z) + LIFT, z],
      heading: Math.atan2(tx, tz),
    });
  }
  return prints;
}

export function ReindeerFootprints({ channels }: ReindeerFootprintsProps): ReactElement {
  const prints = useMemo(() => footprintPrints(), []);
  const groupRef = useRef<Group>(null);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color: C.winterDeep,
        blending: MultiplyBlending,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(() => {
    const v = channels.characters.current.footprintsVisible;
    if (groupRef.current) groupRef.current.visible = v > 0.001;
    material.opacity = v;
  });

  return (
    <group ref={groupRef}>
      {prints.map((p, i) => (
        <group key={i} position={p.position} rotation={[0, p.heading, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[HOOF_WIDTH, HOOF_LENGTH, 1]} material={material}>
            <circleGeometry args={[1, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
