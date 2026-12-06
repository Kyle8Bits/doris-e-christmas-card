import { useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { C } from '../../config/palette';
import type { QualityTier } from '../../config/types';
import type { Channel, CharacterState } from '../../environment/channels';
import { getMaterial } from '../materials/registry';
import { SantaSleigh } from '../objects/SantaSleigh';
import { ReindeerFigure } from './Reindeer';
import type { ReindeerPose } from './Reindeer';
import { SantaFigure } from './Santa';
import type { SantaPose } from './Santa';

/*
 * Santa, sleigh and six reindeer as one unit, in three pairs ahead of the
 * sleigh. Children face -z, the direction of travel; Santa and the sleigh sit
 * in a half-turn group because their front is +z.
 *
 * Two modes, both driven from the channel in useFrame:
 *
 *   flyby   — the group sits exactly on sleighPosition with an authored yaw.
 *             The path is authored, so no physics runs at all.
 *   ground  — the group origin sits SEAT_HEIGHT below santaPosition, which is
 *             Santa's seated height, and climb and departure accelerate it.
 *
 * The team carries its own light. A scene-04 flyby happens ~50 m from the
 * camera against a dark sky, where unlit low-poly geometry reads as a grey
 * smudge; the halo planes and the point light are what make it legible, and
 * they are the reason the flyby is worth having.
 */

export interface SleighFormationProps {
  channels: { characters: Channel<CharacterState> };
  quality: QualityTier;
}

const SEAT_HEIGHT = 1.5;
const CLIMB_ACCEL = 1.2;
const DEPART_ACCEL_XZ = 1.5;
const DEPART_ACCEL_Y = 0.6;
const SANTA_LOCAL: [number, number, number] = [0, 0.75, 0];

/** Three pairs, nose to tail. Lead pair furthest from the sleigh. */
const REINDEER_ROWS: readonly number[] = [-2.6, -4.9, -7.2];
const REINDEER_HALF_SPAN = 0.75;

/** Halo planes, as [x, y, z, radius]. Spread along the team so the glow reads
 *  as one lit object rather than a lamp bolted to the sleigh. */
const HALOS: readonly [number, number, number, number][] = [
  [0, 0.9, 0.2, 3.4],
  [0, 0.9, -3.6, 2.8],
  [0, 0.9, -7.0, 2.4],
];

const GLOW_HZ = 0.8;
const GLOW_BASE = 0.82;
const GLOW_AMP = 0.18;
const LIGHT_INTENSITY = 26;
const LIGHT_DISTANCE = 22;

function reindeerPose(x: number, z: number): ReindeerPose {
  return {
    visible: false,
    walking: false,
    trotting: false,
    flying: false,
    position: [x, 0, z],
    heading: 0,
  };
}

export function SleighFormation({ channels, quality }: SleighFormationProps): ReactElement {
  const groupRef = useRef<Group>(null);
  const haloRef = useRef<Group>(null);
  const climb = useRef({ lift: 0, speed: 0 });
  const depart = useRef(0);
  const santaPose = useRef<SantaPose>({ visible: true, waving: false, position: SANTA_LOCAL });

  /* One pose box per reindeer, in render order: lead pair first. These are the
   * boxes the figures read every frame, so they must outlive a render. */
  const teamRef = useRef<{ current: ReindeerPose }[]>(
    REINDEER_ROWS.flatMap((z) => [
      { current: reindeerPose(-REINDEER_HALF_SPAN, z) },
      { current: reindeerPose(REINDEER_HALF_SPAN, z) },
    ]),
  );

  useFrame(({ clock, camera }, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const s = channels.characters.current;

    group.visible = s.sleighVisible;
    if (!s.sleighVisible) {
      climb.current = { lift: 0, speed: 0 };
      depart.current = 0;
      return;
    }

    if (s.sleighFlyby) {
      climb.current = { lift: 0, speed: 0 };
      depart.current = 0;
      const [fx, fy, fz] = s.sleighPosition;
      group.position.set(fx, fy, fz);
      group.rotation.y = s.sleighHeading;
    } else {
      const [sx, sy, sz] = s.santaPosition;
      group.rotation.y = 0;
      if (s.sleighFlying) {
        // Climbs with growing speed, so takeoff looks like a pull, not a lift.
        climb.current.speed += CLIMB_ACCEL * delta;
        climb.current.lift += climb.current.speed * delta;
      }
      if (s.sleighDeparting) depart.current += delta;
      const t = depart.current;
      group.position.set(
        sx,
        sy - SEAT_HEIGHT + climb.current.lift + DEPART_ACCEL_Y * t * t,
        sz - DEPART_ACCEL_XZ * t * t,
      );
    }

    santaPose.current.waving = s.sleighDeparting || s.sleighFlyby;
    const flying = s.sleighFlying;
    for (const box of teamRef.current) {
      box.current.visible = true;
      box.current.flying = flying;
    }

    /* Yaw-billboard the halo planes, and breathe the glow so it never reads as
     * a flat decal. The group's own yaw is subtracted: the planes are its
     * children, so a flyby's heading would otherwise turn them edge-on. */
    const halo = haloRef.current;
    if (halo) {
      halo.rotation.y =
        Math.atan2(camera.position.x - group.position.x, camera.position.z - group.position.z) -
        group.rotation.y;
      const pulse = GLOW_BASE + GLOW_AMP * Math.sin(clock.elapsedTime * 2 * Math.PI * GLOW_HZ);
      halo.scale.setScalar(pulse);
    }
  });

  return (
    <group ref={groupRef}>
      <group rotation={[0, Math.PI, 0]}>
        <SantaSleigh quality={quality} />
        <SantaFigure pose={santaPose} quality={quality} />
      </group>

      {teamRef.current.map((box, i) => (
        <ReindeerFigure
          key={i}
          pose={box}
          quality={quality}
          /* Only the front-left reindeer gets the red nose. */
          isLead={i === 0}
        />
      ))}

      {/* The glow. Additive planes carry it on every tier; the point light is
          the part that actually shades the geometry, so it is the one thing
          dropped on low. */}
      <group ref={haloRef}>
        {HALOS.map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} material={getMaterial('haloAdditive')}>
            <planeGeometry args={[r * 2, r * 2]} />
          </mesh>
        ))}
      </group>
      {quality !== 'low' && (
        <pointLight
          position={[0, 1.2, -3.4]}
          color={C.gold}
          intensity={LIGHT_INTENSITY}
          distance={LIGHT_DISTANCE}
          decay={2}
        />
      )}
    </group>
  );
}
