import { useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { QualityTier, Vec3T } from '../../config/types';
import type { Channel, CharacterState } from '../../environment/channels';
import type { PoseBox } from './Santa';

/*
 * Low-poly reindeer. Origin at the ground under its hooves, head toward -z.
 * About 280 triangles at the balanced tier, well under the 600 budget.
 *
 * ReindeerFigure is the pure body, driven by a pose box read in useFrame.
 * Reindeer is the channel-driven wrapper that World mounts for the lead.
 */

export interface ReindeerPose {
  visible: boolean;
  walking: boolean;
  trotting: boolean;
  flying: boolean;
  position: Vec3T;
  /** Yaw in radians. The head points along -z at yaw 0. */
  heading: number;
}

const BROWN = '#6B4226';
const ANTLER = '#8B6914';
const NOSE = '#FF0000';

const BREATH_HZ = 0.5;
const BREATH_AMP = 0.005;
const WALK_RATE = 4.5;
const TROT_RATE = 9;
const WALK_AMP = 0.25;
const TROT_AMP = 0.45;
const FLY_LEG_BACK = -1.0;

/* Hip positions: [x, z]. Front legs at -z (head end), back legs at +z. */
const HIPS: readonly [number, number][] = [
  [-0.16, -0.42],
  [0.16, -0.42],
  [-0.16, 0.42],
  [0.16, 0.42],
];

export function ReindeerFigure({
  pose,
  quality,
  isLead = false,
}: {
  pose: PoseBox<ReindeerPose>;
  quality: QualityTier;
  isLead?: boolean;
}): ReactElement {
  const figureRef = useRef<Group>(null);
  const legRefs = useRef<(Group | null)[]>([]);
  const seg = quality === 'low' ? 4 : 5;

  useFrame(({ clock }) => {
    const fig = figureRef.current;
    if (!fig) return;
    const p = pose.current;
    fig.visible = p.visible;
    fig.position.set(p.position[0], p.position[1], p.position[2]);
    fig.rotation.y = p.heading;
    if (!p.visible) return;

    const t = clock.elapsedTime;
    fig.scale.y = 1 + BREATH_AMP * Math.sin(2 * Math.PI * BREATH_HZ * t);
    const rate = p.trotting ? TROT_RATE : WALK_RATE;
    const amp = p.trotting ? TROT_AMP : p.walking ? WALK_AMP : 0;
    // Diagonal pairs swing together: front-left with back-right, and the reverse.
    const phase = t * rate;
    legRefs.current.forEach((leg, i) => {
      if (!leg) return;
      if (p.flying) {
        leg.rotation.x = FLY_LEG_BACK;
      } else {
        const diagonal = i === 0 || i === 3 ? 0 : Math.PI;
        leg.rotation.x = amp * Math.sin(phase + diagonal);
      }
    });
  });

  const antlerTilt = 0.2;
  return (
    <group ref={figureRef} position={pose.current.position} visible={pose.current.visible}>
      {/* legs pivot at the hip so they can swing */}
      {HIPS.map(([x, z], i) => (
        <group
          key={`leg-${i}`}
          ref={(g) => {
            legRefs.current[i] = g;
          }}
          position={[x, 0.75, z]}
        >
          <mesh position={[0, -0.375, 0]}>
            <boxGeometry args={[0.1, 0.75, 0.1]} />
            <meshStandardMaterial color={BROWN} flatShading />
          </mesh>
        </group>
      ))}

      {/* torso, neck, head, ears, tail */}
      <mesh position={[0, 0.97, 0]}>
        <boxGeometry args={[0.5, 0.45, 1.25]} />
        <meshStandardMaterial color={BROWN} flatShading />
      </mesh>
      <mesh position={[0, 1.2, -0.55]} rotation={[-0.5, 0, 0]}>
        <boxGeometry args={[0.2, 0.42, 0.22]} />
        <meshStandardMaterial color={BROWN} flatShading />
      </mesh>
      <mesh position={[0, 1.5, -0.9]}>
        <boxGeometry args={[0.26, 0.28, 0.42]} />
        <meshStandardMaterial color={BROWN} flatShading />
      </mesh>
      {[-0.2, 0.2].map((x) => (
        <mesh key={`ear-${x}`} position={[x, 1.58, -0.85]} rotation={[0, 0, x * 2]}>
          <boxGeometry args={[0.22, 0.06, 0.12]} />
          <meshStandardMaterial color={BROWN} flatShading />
        </mesh>
      ))}
      <mesh position={[0, 1.05, 0.66]}>
        <boxGeometry args={[0.1, 0.12, 0.12]} />
        <meshStandardMaterial color={BROWN} flatShading />
      </mesh>

      {/* antlers: a main beam and a branch per side */}
      {[-1, 1].map((side) => (
        <group key={`antler-${side}`}>
          <mesh position={[side * 0.1, 1.75, -0.85]} rotation={[0, 0, side * antlerTilt]}>
            <cylinderGeometry args={[0.025, 0.03, 0.45, seg]} />
            <meshStandardMaterial color={ANTLER} flatShading />
          </mesh>
          <mesh position={[side * 0.22, 1.9, -0.9]} rotation={[0, 0, side * 0.8]}>
            <cylinderGeometry args={[0.02, 0.025, 0.22, seg]} />
            <meshStandardMaterial color={ANTLER} flatShading />
          </mesh>
        </group>
      ))}

      {isLead && (
        <mesh position={[0, 1.42, -1.12]}>
          <sphereGeometry args={[0.09, 6, 4]} />
          <meshStandardMaterial color={NOSE} flatShading />
        </mesh>
      )}
    </group>
  );
}

/*
 * Channel-driven lead reindeer for the standalone mount in World. While it
 * walks or trots it turns to face reindeerTarget; otherwise it keeps its last
 * heading.
 */
export function Reindeer({
  channels,
  quality,
  isLead = false,
}: {
  channels: { characters: Channel<CharacterState> };
  quality: QualityTier;
  isLead?: boolean;
}): ReactElement {
  const pose = useRef<ReindeerPose>({
    visible: false,
    walking: false,
    trotting: false,
    flying: false,
    position: [0, 0, 0],
    heading: 0,
  });

  useFrame(() => {
    const s = channels.characters.current;
    const p = pose.current;
    p.visible = s.reindeerVisible;
    p.walking = s.reindeerWalking;
    p.trotting = s.reindeerTrotting;
    p.flying = s.reindeerFlying;
    p.position = s.reindeerPosition;
    if (p.walking || p.trotting) {
      // Head points along -z at yaw 0, so yaw = atan2(-dx, -dz) faces the target.
      const dx = s.reindeerTarget[0] - s.reindeerPosition[0];
      const dz = s.reindeerTarget[2] - s.reindeerPosition[2];
      if (dx !== 0 || dz !== 0) p.heading = Math.atan2(-dx, -dz);
    }
  });

  return <ReindeerFigure pose={pose} quality={quality} isLead={isLead} />;
}
