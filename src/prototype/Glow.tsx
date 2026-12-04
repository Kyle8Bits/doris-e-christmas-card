import * as THREE from 'three';
import { createHaloTexture } from './halo';

type Vec3 = [number, number, number];

/** Additive, untonemapped halo sprite. Glow comes from this, not from bloom. */
export function GlowSprite({ position, scale, color }: { position: Vec3; scale: number; color: string }) {
  const halo = createHaloTexture();
  return (
    <sprite position={position} scale={scale}>
      <spriteMaterial
        map={halo}
        color={color}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </sprite>
  );
}

export function Lantern({ position }: { position: Vec3 }) {
  const [x, y, z] = position;
  return (
    <group>
      <mesh position={[x, y, z]}>
        <boxGeometry args={[0.22, 0.26, 0.22]} />
        <meshBasicMaterial color="#E8C580" toneMapped={false} />
      </mesh>
      <GlowSprite position={[x, y, z]} scale={2.4} color="#E8C580" />
      {/* Post spans ground (y = 0) up to the lantern's centre. */}
      <mesh position={[x, y - 1.1, z]}>
        <cylinderGeometry args={[0.07, 0.09, 2.2, 5]} />
        <meshLambertMaterial color="#B18B58" flatShading />
      </mesh>
    </group>
  );
}

export function InstancedLanterns({ positions }: { positions: Vec3[] }) {
  return (
    <>
      {positions.map((p, i) => (
        <Lantern key={i} position={p} />
      ))}
    </>
  );
}
