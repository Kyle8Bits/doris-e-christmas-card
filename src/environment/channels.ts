// The mutable channels the environment layer writes and the world reads.
//
// Every one of these is a plain object behind a `{ current }` box, never React
// state. The orchestrator mutates them inside its own useFrame and the world
// objects read them inside theirs, so illuminating 79 windows one at a time
// costs zero renders. That is the whole reason the environment layer can run
// during a camera transition without competing with it.
//
// Pure data and types only: this module imports nothing from three or React, so
// the 2D fallback could consume the same channel shapes if it ever needs to.

import type { Vec3T } from '../config/types';

/** A boxed mutable value. Deliberately the same shape as a React ref, so a
 *  component may be handed either without caring which it got. */
export interface Channel<T> {
  current: T;
}

export function channel<T>(initial: T): Channel<T> {
  return { current: initial };
}

export interface MotesState {
  /** 0..1 of the tier's mote budget. */
  density: number;
  centre: Vec3T;
  radius: number;
}

export interface ShootingStarState {
  /** 0..1 along the authored arc. Outside a run this stays at 1. */
  progress: number;
  from: Vec3T;
  to: Vec3T;
  /** False whenever the streak must not draw at all. */
  visible: boolean;
}

export interface FireworksState {
  /** While false the system draws nothing and launches nothing. */
  active: boolean;
  origin: Vec3T;
  /** Horizontal scatter of successive burst origins, in metres. */
  spread: number;
  /** Bursts in the opening volley. */
  count: number;
  /** Seconds between those opening bursts. */
  interval: number;
  /** Random re-launch window after the volley. Both zero disables looping,
   *  which is how a scene gets exactly `count` bursts and no more. */
  minInterval: number;
  maxInterval: number;
  /** Bumped every time a new scene schedules fireworks, so the component can
   *  restart its own sequence without comparing every other field. */
  generation: number;
}

export interface SnowState {
  /** 0..1 of the tier's flake budget. */
  density: number;
  /** Lateral drift, world units per second. */
  windX: number;
}

/** V2 character visibility and animation triggers. Written by the event
 *  scheduler, read by character components in useFrame. */
export interface CharacterState {
  santaVisible: boolean;
  santaWaving: boolean;
  santaDeparting: boolean;
  santaPosition: Vec3T;
  reindeerVisible: boolean;
  reindeerWalking: boolean;
  reindeerTrotting: boolean;
  reindeerFlying: boolean;
  reindeerPosition: Vec3T;
  reindeerTarget: Vec3T;
  sleighVisible: boolean;
  sleighFlying: boolean;
  sleighDeparting: boolean;
  /** While true the formation sits exactly on `sleighPosition` and ignores the
   *  climb and departure physics: a flyby's path is authored, not simulated. */
  sleighFlyby: boolean;
  /** Where a flyby has reached. Deliberately separate from `santaPosition`,
   *  which stages the village departure: a flyby that wrote through to it would
   *  leave the later takeoff starting from wherever the flyby ended. */
  sleighPosition: Vec3T;
  /** Formation yaw in radians. The team points along -z at yaw 0. */
  sleighHeading: number;
  footprintsVisible: number;
}

/**
 * Every channel the environment layer owns, created once per experience.
 *
 * Sizes for the two array channels come from the placement layer, so a channel
 * is always exactly as long as the thing it drives; a world object that reads
 * past the end would otherwise silently get `undefined` and render unlit.
 */
export interface EnvChannels {
  /** Per-lantern illumination, 0..1, indexed by `lanternPlacements()` order. */
  lanternLit: Channel<Float32Array>;
  /** Per-window illumination, 0..1, indexed by `windowSlots()` order. */
  windowLit: Channel<Float32Array>;
  /** Big tree light-up, 0..1, read as a base-to-crown sweep height. */
  treeLights: Channel<number>;
  /** Star ignition, 0..1. Scales the star, its halo and its streaks. */
  starLit: Channel<number>;
  /** Chimney smoke rate, 0..1. At 0 the puffs scale away entirely. */
  smokeRate: Channel<number>;
  /** Frozen river sheen, 0..1. */
  riverShimmer: Channel<number>;
  /** How far along the master path reads as travelled, 0..1. */
  pathTrail: Channel<number>;
  snow: Channel<SnowState>;
  motes: Channel<MotesState>;
  shootingStar: Channel<ShootingStarState>;
  fireworks: Channel<FireworksState>;
  // V2 channels
  auroraIntensity: Channel<number>;
  ornamentSparkle: Channel<number>;
  magicRibbon: Channel<number>;
  sleighTrail: Channel<number>;
  celebrationFade: Channel<number>;
  festiveLights: Channel<number>;
  characters: Channel<CharacterState>;
}

export function createChannels(lanternCount: number, windowCount: number): EnvChannels {
  return {
    lanternLit: channel(new Float32Array(lanternCount)),
    windowLit: channel(new Float32Array(windowCount)),
    treeLights: channel(0),
    starLit: channel(0),
    smokeRate: channel(0),
    riverShimmer: channel(0),
    pathTrail: channel(0),
    snow: channel<SnowState>({ density: 0, windX: 0 }),
    motes: channel<MotesState>({ density: 0, centre: [0, 2, 0], radius: 12 }),
    shootingStar: channel<ShootingStarState>({
      progress: 1,
      from: [0, 0, 0],
      to: [0, 0, 0],
      visible: false,
    }),
    fireworks: channel<FireworksState>({
      active: false,
      origin: [0, 30, -200],
      spread: 24,
      count: 3,
      interval: 1.4,
      minInterval: 0,
      maxInterval: 0,
      generation: 0,
    }),
    // V2 channels
    auroraIntensity: channel(0),
    ornamentSparkle: channel(0),
    magicRibbon: channel(0),
    sleighTrail: channel(0),
    celebrationFade: channel(1),
    festiveLights: channel(0),
    characters: channel<CharacterState>({
      santaVisible: false, santaWaving: false, santaDeparting: false,
      santaPosition: [3, 1.5, -178] as Vec3T,
      reindeerVisible: false, reindeerWalking: false, reindeerTrotting: false, reindeerFlying: false,
      reindeerPosition: [5, 0, -80] as Vec3T, reindeerTarget: [0, 0, -170] as Vec3T,
      sleighVisible: false, sleighFlying: false, sleighDeparting: false,
      sleighFlyby: false, sleighPosition: [0, 20, -176] as Vec3T, sleighHeading: 0,
      footprintsVisible: 0,
    }),
  };
}

/**
 * Returns every channel to the state a cold load starts in.
 *
 * Replay depends on this being complete. The lanterns and windows that lit
 * during the first run must go dark again, or the second run opens on a village
 * that is already warm and the whole cool-to-warm arc is gone. The arrays are
 * filled in place rather than replaced, because the world objects hold the same
 * Float32Array and would keep reading the old one.
 */
export function resetChannels(c: EnvChannels): void {
  c.lanternLit.current.fill(0);
  c.windowLit.current.fill(0);
  c.treeLights.current = 0;
  c.starLit.current = 0;
  c.smokeRate.current = 0;
  c.riverShimmer.current = 0;
  c.pathTrail.current = 0;
  c.snow.current = { density: 0, windX: 0 };
  c.motes.current = { density: 0, centre: [0, 2, 0], radius: 12 };
  c.shootingStar.current = { progress: 1, from: [0, 0, 0], to: [0, 0, 0], visible: false };
  c.fireworks.current = {
    ...c.fireworks.current,
    active: false,
    minInterval: 0,
    maxInterval: 0,
  };
  // V2 channels
  c.auroraIntensity.current = 0;
  c.ornamentSparkle.current = 0;
  c.magicRibbon.current = 0;
  c.sleighTrail.current = 0;
  c.celebrationFade.current = 1;
  c.festiveLights.current = 0;
  c.characters.current = {
    santaVisible: false, santaWaving: false, santaDeparting: false,
    santaPosition: [3, 1.5, -178],
    reindeerVisible: false, reindeerWalking: false, reindeerTrotting: false, reindeerFlying: false,
    reindeerPosition: [5, 0, -80], reindeerTarget: [0, 0, -170],
    sleighVisible: false, sleighFlying: false, sleighDeparting: false,
    sleighFlyby: false, sleighPosition: [0, 20, -176], sleighHeading: 0,
    footprintsVisible: 0,
  };
}
