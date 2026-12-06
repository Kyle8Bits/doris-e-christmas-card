import { useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide } from 'three';
import type { Group } from 'three';
import { C } from '../../config/palette';
import type { QualityTier, Vec3T } from '../../config/types';
import type { Channel, CharacterState } from '../../environment/channels';

/*
 * Low-poly Santa, origin at the feet, facing +z. About 600 triangles at the
 * balanced tier. Geometry is declared in JSX, so R3F builds it once and
 * disposes it on unmount.
 *
 * SantaFigure is the pure body. It reads a pose box in useFrame, so values
 * written by a parent between renders take effect without a React render.
 * Santa is the channel-driven wrapper that World mounts.
 */

export interface SantaPose {
  visible: boolean;
  waving: boolean;
  position: Vec3T;
}

export interface PoseBox<T> {
  current: T;
}

const BREATH_HZ = 0.5;
const BREATH_AMP = 0.005;
const WAVE_REST = 0.15;
const WAVE_UP = 2.2;
const WAVE_SWING = 0.35;
const WAVE_RATE = 5;

export function SantaFigure({
  pose,
  quality,
}: {
  pose: PoseBox<SantaPose>;
  quality: QualityTier;
}): ReactElement {
  const figureRef = useRef<Group>(null);
  const armRef = useRef<Group>(null);
  const seg = quality === 'low' ? 6 : 8;

  useFrame(({ clock }) => {
    const fig = figureRef.current;
    if (!fig) return;
    const p = pose.current;
    fig.visible = p.visible;
    fig.position.set(p.position[0], p.position[1], p.position[2]);
    if (!p.visible) return;
    const t = clock.elapsedTime;
    fig.scale.y = 1 + BREATH_AMP * Math.sin(2 * Math.PI * BREATH_HZ * t);
    if (armRef.current) {
      armRef.current.rotation.z = p.waving
        ? WAVE_UP + WAVE_SWING * Math.sin(t * WAVE_RATE)
        : WAVE_REST;
    }
  });

  // One arm, drawn twice (left at rest, right raised for the wave).
  const arm = (
    <>
      <mesh position={[0, -0.35, 0]}>
        <cylinderGeometry args={[0.12, 0.1, 0.7, seg]} />
        <meshStandardMaterial color={C.crimson} flatShading />
      </mesh>
      <mesh position={[0, -0.68, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.08, seg]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>
      <mesh position={[0, -0.8, 0]}>
        <sphereGeometry args={[0.12, 6, 4]} />
        <meshStandardMaterial color={C.midnight} flatShading />
      </mesh>
    </>
  );

  return (
    <group ref={figureRef} position={pose.current.position} visible={pose.current.visible}>
      {/* boots */}
      {[-0.2, 0.2].map((x) => (
        <mesh key={`boot-${x}`} position={[x, 0.1, 0.02]}>
          <boxGeometry args={[0.24, 0.2, 0.36]} />
          <meshStandardMaterial color={C.midnight} flatShading />
        </mesh>
      ))}

      {/* coat body, hem trim, collar */}
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.42, 0.5, 1.0, seg]} />
        <meshStandardMaterial color={C.crimson} flatShading />
      </mesh>
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.52, 0.52, 0.1, seg]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>
      <mesh position={[0, 1.17, 0]}>
        <cylinderGeometry args={[0.44, 0.44, 0.1, seg]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>

      {/* belt (open ring) and gold buckle */}
      <mesh position={[0, 0.82, 0]}>
        <cylinderGeometry args={[0.47, 0.47, 0.12, seg, 1, true]} />
        <meshStandardMaterial color={C.midnight} flatShading side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.82, 0.48]}>
        <boxGeometry args={[0.12, 0.1, 0.02]} />
        <meshStandardMaterial color={C.gold} flatShading />
      </mesh>

      {/* gift sack on the back */}
      <mesh position={[0, 0.9, -0.5]} scale={[1, 0.9, 1]}>
        <sphereGeometry args={[0.4, seg, 6]} />
        <meshStandardMaterial color={C.amber} flatShading />
      </mesh>

      {/* arms: left at rest, right animated for waving */}
      <group position={[-0.46, 1.05, 0]} rotation={[0, 0, -0.2]}>{arm}</group>
      <group ref={armRef} position={[0.46, 1.05, 0]}>{arm}</group>

      {/* head, beard (apex down), hat with trim and pompom */}
      <mesh position={[0, 1.5, 0]}>
        <sphereGeometry args={[0.26, seg, 6]} />
        <meshStandardMaterial color={C.cream} flatShading />
      </mesh>
      <mesh position={[0, 1.36, 0.12]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.24, 0.5, seg]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>
      <mesh position={[0, 2.02, 0]}>
        <coneGeometry args={[0.3, 0.6, seg]} />
        <meshStandardMaterial color={C.crimson} flatShading />
      </mesh>
      <mesh position={[0, 1.74, 0]}>
        <cylinderGeometry args={[0.29, 0.29, 0.1, seg]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>
      <mesh position={[0, 2.33, 0]}>
        <sphereGeometry args={[0.09, 6, 4]} />
        <meshStandardMaterial color={C.snow} flatShading />
      </mesh>
    </group>
  );
}

/* Channel-driven Santa for the standalone mount in World. */
export function Santa({
  channels,
  quality,
}: {
  channels: { characters: Channel<CharacterState> };
  quality: QualityTier;
}): ReactElement {
  const pose = useRef<SantaPose>({ visible: false, waving: false, position: [0, 0, 0] });

  useFrame(() => {
    const s = channels.characters.current;
    const p = pose.current;
    p.visible = s.santaVisible;
    p.waving = s.santaWaving;
    p.position = s.santaPosition;
  });

  return <SantaFigure pose={pose} quality={quality} />;
}
