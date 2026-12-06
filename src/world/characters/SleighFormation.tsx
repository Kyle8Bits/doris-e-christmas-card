import { useRef } from 'react';
import type { ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { QualityTier } from '../../config/types';
import type { Channel, CharacterState } from '../../environment/channels';
import { SantaSleigh } from '../objects/SantaSleigh';
import { ReindeerFigure } from './Reindeer';
import type { ReindeerPose } from './Reindeer';
import { SantaFigure } from './Santa';
import type { SantaPose } from './Santa';

/*
 * Santa, sleigh and two reindeer as one unit. The group origin sits on the
 * ground. Channel santaPosition is Santa's seated height, so the origin is
 * placed SEAT_HEIGHT below it.
 *
 * Visibility, flight and departure all come from the channel in useFrame.
 * The inner figures get pose boxes that this component updates each frame.
 * Children face -z, the direction of travel. Santa and the sleigh sit in a
 * half-turn group because their front is +z.
 */

export interface SleighFormationProps {
  channels: { characters: Channel<CharacterState> };
  quality: QualityTier;
}

const SEAT_HEIGHT = 1.5;
const CLIMB_ACCEL = 1.2;
const DEPART_ACCEL_XZ = 1.5;
const DEPART_ACCEL_Y = 0.6;
const REINDEER_Z = -2.6;
const SANTA_LOCAL: [number, number, number] = [0, 0.75, 0];

function reindeerPose(x: number): ReindeerPose {
  return {
    visible: false,
    walking: false,
    trotting: false,
    flying: false,
    position: [x, 0, REINDEER_Z],
    heading: 0,
  };
}

export function SleighFormation({ channels, quality }: SleighFormationProps): ReactElement {
  const groupRef = useRef<Group>(null);
  const climb = useRef({ lift: 0, speed: 0 });
  const depart = useRef(0);
  const santaPose = useRef<SantaPose>({ visible: true, waving: false, position: SANTA_LOCAL });
  const leadPose = useRef<ReindeerPose>(reindeerPose(-0.75));
  const wingPose = useRef<ReindeerPose>(reindeerPose(0.75));

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const s = channels.characters.current;

    group.visible = s.sleighVisible;
    const flying = s.sleighFlying;
    const departing = s.sleighDeparting;

    if (!s.sleighVisible) {
      climb.current = { lift: 0, speed: 0 };
      depart.current = 0;
      return;
    }

    if (flying) {
      // Climbs with growing speed, so takeoff looks like a pull, not a lift.
      climb.current.speed += CLIMB_ACCEL * delta;
      climb.current.lift += climb.current.speed * delta;
    }
    if (departing) depart.current += delta;

    const t = depart.current;
    const [sx, sy, sz] = s.santaPosition;
    group.position.set(
      sx,
      sy - SEAT_HEIGHT + climb.current.lift + DEPART_ACCEL_Y * t * t,
      sz - DEPART_ACCEL_XZ * t * t,
    );

    santaPose.current.waving = departing;
    for (const pose of [leadPose.current, wingPose.current]) {
      pose.visible = true;
      pose.flying = flying;
    }
  });

  return (
    <group ref={groupRef}>
      <group rotation={[0, Math.PI, 0]}>
        <SantaSleigh quality={quality} />
        <SantaFigure pose={santaPose} quality={quality} />
      </group>
      <ReindeerFigure pose={leadPose} quality={quality} isLead />
      <ReindeerFigure pose={wingPose} quality={quality} />
    </group>
  );
}
