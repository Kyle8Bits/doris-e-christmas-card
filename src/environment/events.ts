// The environment event runtime.
//
// Scenes author their choreography as typed data in config/scenes.ts: lanterns
// lighting one after another back down the travelled path, cottage windows
// warming as the camera passes, the tree filling with light from base to crown.
// This module turns that data into timed writes on the channels in
// ./channels.ts, and nothing else.
//
// Two properties make it safe to run alongside a camera transition:
//
// It is driven by accumulated frame delta, not by timers. A backgrounded tab
// stops the render loop, so the schedule simply stops advancing; it cannot
// drift ahead of the camera, and it cannot fire into a scene the user has
// already left. The plan forbids timeout chains as the primary sequencing
// mechanism, and this is why.
//
// It writes only channels. It never touches the camera, React state, or a
// message. Every channel has exactly one writer, which is what keeps the four
// animation layers from fighting over the same property.
//
// Pure except for the channel writes: no three, no React, no DOM.

import type { EnvEvent, MotionProfile, SceneConfig, Vec3T } from '../config/types';
import type { EnvChannels, SnowState } from './channels';
import { MAX_EVENT_HOLD } from '../state/TransitionGate';
import { lanternPlacements, windowSlots } from '../world/placement';
import type { CottageZone } from '../world/placement';

/** Ramp used when reduced motion collapses a staggered reveal to a state change. */
const REDUCED_RAMP = 0.25;

/** Reduced motion keeps the snow as atmosphere but thins it heavily. */
const REDUCED_SNOW_SCALE = 0.15;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/* ─────────── zone resolution ───────────
 *
 * Scenes name zones ('forest', 'street', 'square'); the channels are flat
 * arrays. The mapping is derived from the placement data rather than written
 * out by hand, so moving a lantern cannot silently drop it out of every zone
 * and leave it permanently dark. */

/** Lanterns south of this Z are village lanterns rather than forest ones. */
const VILLAGE_Z = -140;

/** Square lanterns are seeded from 100 up by the placement layer. */
const SQUARE_SEED_BASE = 100;

let lanternZones: Record<'forest' | 'street' | 'square', readonly number[]> | null = null;

function lanternIndices(zone: 'forest' | 'street' | 'square'): readonly number[] {
  if (!lanternZones) {
    const forest: number[] = [];
    const street: number[] = [];
    const square: number[] = [];
    lanternPlacements().forEach((p, i) => {
      if (p.seed >= SQUARE_SEED_BASE) square.push(i);
      else if (p.position[2] <= VILLAGE_Z) street.push(i);
      else forest.push(i);
    });
    lanternZones = { forest, street, square };
  }
  return lanternZones[zone];
}

let windowZones: Map<CottageZone | 'all', readonly number[]> | null = null;

function windowIndices(zone: CottageZone | 'all'): readonly number[] {
  if (!windowZones) {
    const slots = windowSlots();
    const all = slots.map((_, i) => i);
    windowZones = new Map<CottageZone | 'all', readonly number[]>([
      ['all', all],
      ['street', all.filter((i) => slots[i].zone === 'street')],
      ['square', all.filter((i) => slots[i].zone === 'square')],
      ['background', all.filter((i) => slots[i].zone === 'background')],
    ]);
  }
  return windowZones.get(zone) ?? [];
}

/* ─────────── tracks ───────────
 *
 * One track per authored event. A staggered reveal is a single track that
 * computes each index's own progress inline, rather than one track per lantern:
 * 103 tracks a scene would all be stepped every frame to the same effect. */

type ArrayChannel = 'lanternLit' | 'windowLit';
type ScalarChannel = 'treeLights' | 'starLit' | 'smokeRate' | 'riverShimmer' | 'pathTrail';

interface ArrayTrack {
  readonly kind: 'array';
  readonly channel: ArrayChannel;
  readonly indices: readonly number[];
  /** Value each index held when this scene was scheduled, so a re-schedule
   *  continues from the current state instead of snapping back to zero. */
  readonly from: Float32Array;
  readonly delay: number;
  readonly stagger: number;
  readonly ramp: number;
  readonly to: number;
}

interface ScalarTrack {
  readonly kind: 'scalar';
  readonly channel: ScalarChannel;
  readonly from: number;
  readonly delay: number;
  readonly ramp: number;
  readonly to: number;
}

interface SnowTrack {
  readonly kind: 'snow';
  readonly fromDensity: number;
  readonly fromWind: number;
  readonly delay: number;
  readonly ramp: number;
  readonly toDensity: number;
  readonly toWind: number;
}

interface MotesTrack {
  readonly kind: 'motes';
  readonly from: number;
  readonly delay: number;
  readonly ramp: number;
  readonly to: number;
  readonly centre: Vec3T;
  readonly radius: number;
}

interface ShootingStarTrack {
  readonly kind: 'shootingStar';
  readonly delay: number;
  readonly duration: number;
  readonly from: Vec3T;
  readonly to: Vec3T;
}

interface FireworksTrack {
  readonly kind: 'fireworks';
  readonly delay: number;
  readonly origin: Vec3T;
  readonly spread: number;
  readonly count: number;
  readonly interval: number;
  readonly minInterval: number;
  readonly maxInterval: number;
  fired: boolean;
}

interface LodTrack {
  readonly kind: 'lod';
  readonly delay: number;
  readonly preset: 'near' | 'aerial';
  fired: boolean;
}

type Track =
  | ArrayTrack
  | ScalarTrack
  | SnowTrack
  | MotesTrack
  | ShootingStarTrack
  | FireworksTrack
  | LodTrack;

/** The longest a track can still be changing something. */
function trackEnd(t: Track): number {
  switch (t.kind) {
    case 'array':
      return t.delay + Math.max(0, t.indices.length - 1) * t.stagger + t.ramp;
    case 'scalar':
    case 'snow':
    case 'motes':
      return t.delay + t.ramp;
    case 'shootingStar':
      return t.delay + t.duration;
    case 'fireworks':
      // The opening volley. A looping firework scene never "completes", which
      // is correct: the loop is ambient, not part of the transition.
      return t.delay + t.count * t.interval;
    case 'lod':
      return t.delay;
  }
}

/* ─────────── compilation ─────────── */

export interface EnvSchedule {
  readonly sceneId: number;
  readonly tracks: readonly Track[];
  /** Seconds since this scene's events started. */
  elapsed: number;
  /** When every track has finished its authored motion. */
  readonly duration: number;
  /** When the transition gate should stop waiting on this scene's events: the
   *  authored duration, capped at the camera's own duration plus
   *  MAX_EVENT_HOLD. The cap never binds for the scenes as authored - a test
   *  asserts that - but a mistuned event must not be able to make the card
   *  ignore taps for six seconds. */
  readonly gateAt: number;
  /** Set once lodSwap has been requested, for the Phase 8b consumer. */
  lodPreset: 'near' | 'aerial' | null;
}

/**
 * Turns one scene's authored events into a steppable schedule.
 *
 * Current channel values are captured here, not at the first step, so that a
 * scene scheduled while a previous ramp was still running continues smoothly
 * from wherever it had reached.
 */
export function compile(
  scene: SceneConfig,
  profile: MotionProfile,
  channels: EnvChannels,
): EnvSchedule {
  const reduced = profile === 'reduced';
  const tracks: Track[] = [];

  for (const event of scene.events) {
    switch (event.type) {
      case 'lanterns': {
        const indices = lanternIndices(event.zone);
        tracks.push(arrayTrack('lanternLit', indices, event, reduced, channels));
        break;
      }
      case 'windows': {
        const indices = windowIndices(event.zone);
        tracks.push(arrayTrack('windowLit', indices, event, reduced, channels));
        break;
      }
      case 'treeLights':
        tracks.push({
          kind: 'scalar',
          channel: 'treeLights',
          from: channels.treeLights.current,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.to,
        });
        break;
      case 'starIgnite':
        tracks.push({
          kind: 'scalar',
          channel: 'starLit',
          from: channels.starLit.current,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.to,
        });
        break;
      case 'pathTrail':
        tracks.push({
          kind: 'scalar',
          channel: 'pathTrail',
          from: channels.pathTrail.current,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.to,
        });
        break;
      case 'riverShimmer':
        tracks.push({
          kind: 'scalar',
          channel: 'riverShimmer',
          from: channels.riverShimmer.current,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.to,
        });
        break;
      case 'chimneySmoke':
        tracks.push({
          kind: 'scalar',
          channel: 'smokeRate',
          from: channels.smokeRate.current,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.rate,
        });
        break;
      case 'snowfall':
        tracks.push({
          kind: 'snow',
          fromDensity: channels.snow.current.density,
          fromWind: channels.snow.current.windX,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          toDensity: reduced ? event.density * REDUCED_SNOW_SCALE : event.density,
          toWind: reduced ? 0 : event.windX,
        });
        break;
      case 'motes':
        tracks.push({
          kind: 'motes',
          from: channels.motes.current.density,
          delay: event.delay,
          ramp: reduced ? REDUCED_RAMP : event.ramp,
          to: event.density,
          centre: event.centre,
          radius: event.radius,
        });
        break;
      case 'shootingStar':
        // Omitted entirely under reduced motion: a streak crossing the sky is
        // exactly the kind of large unexpected movement the preference asks to
        // be spared, and the story beat survives without it.
        if (!reduced) {
          tracks.push({
            kind: 'shootingStar',
            delay: event.delay,
            duration: event.duration,
            from: event.from,
            to: event.to,
          });
        }
        break;
      case 'fireworks':
        // Still scheduled under reduced motion. The Fireworks component renders
        // a static golden glow in that profile rather than animating, so the
        // celebration still reads.
        tracks.push({
          kind: 'fireworks',
          delay: event.delay,
          origin: event.origin,
          spread: event.spread,
          count: event.count,
          interval: event.interval,
          minInterval: event.loop?.minInterval ?? 0,
          maxInterval: event.loop?.maxInterval ?? 0,
          fired: false,
        });
        break;
      case 'lodSwap':
        // Registered rather than ignored. The aerial preset is a Phase 8b
        // fill-rate optimisation for the scene 08 frame, where nothing culls;
        // recording the request here means the consumer can be added without
        // touching the authored config, and means this event type is not
        // silently doing nothing in the meantime.
        tracks.push({ kind: 'lod', delay: event.delay, preset: event.preset, fired: false });
        break;
    }
  }

  const duration = tracks.reduce((max, t) => Math.max(max, trackEnd(t)), 0);
  const gateAt = Math.min(duration, scene.camera.duration + MAX_EVENT_HOLD);
  return { sceneId: scene.id, tracks, elapsed: 0, duration, gateAt, lodPreset: null };
}

function arrayTrack(
  channel: ArrayChannel,
  indices: readonly number[],
  event: Extract<EnvEvent, { type: 'lanterns' | 'windows' }>,
  reduced: boolean,
  channels: EnvChannels,
): ArrayTrack {
  const source = channels[channel].current;
  const from = new Float32Array(indices.length);
  for (let k = 0; k < indices.length; k++) from[k] = source[indices[k]] ?? 0;
  return {
    kind: 'array',
    channel,
    indices,
    from,
    delay: event.delay,
    // Reduced motion collapses the sequence to a single state change: the
    // spec asks for "an instant state change, no stagger".
    stagger: reduced ? 0 : event.stagger,
    ramp: reduced ? REDUCED_RAMP : event.ramp,
    to: event.to,
  };
}

/* ─────────── stepping ───────────
 *
 * Allocation-free. Called once per frame from a single useFrame, before any
 * world object reads a channel. */

export function step(schedule: EnvSchedule, channels: EnvChannels, dt: number): void {
  // Clamped the same way the camera director clamps its own delta, so a long
  // task or a tab restore produces a brief slowdown rather than a jump that
  // skips a whole lantern sequence.
  schedule.elapsed += dt < 0 ? 0 : dt > 0.05 ? 0.05 : dt;
  const t = schedule.elapsed;

  for (const track of schedule.tracks) {
    switch (track.kind) {
      case 'array': {
        const target = channels[track.channel].current;
        for (let k = 0; k < track.indices.length; k++) {
          const local = track.ramp > 0 ? (t - track.delay - k * track.stagger) / track.ramp : 1;
          if (local <= 0) continue;
          const i = track.indices[k];
          if (i >= target.length) continue;
          const e = smoothstep(local);
          target[i] = track.from[k] + (track.to - track.from[k]) * e;
        }
        break;
      }
      case 'scalar': {
        const e = progress(t, track.delay, track.ramp);
        if (e === null) break;
        channels[track.channel].current = track.from + (track.to - track.from) * e;
        break;
      }
      case 'snow': {
        const e = progress(t, track.delay, track.ramp);
        if (e === null) break;
        const s: SnowState = channels.snow.current;
        s.density = track.fromDensity + (track.toDensity - track.fromDensity) * e;
        s.windX = track.fromWind + (track.toWind - track.fromWind) * e;
        break;
      }
      case 'motes': {
        const e = progress(t, track.delay, track.ramp);
        if (e === null) break;
        const m = channels.motes.current;
        m.density = track.from + (track.to - track.from) * e;
        // The authored tuple is assigned by reference: the component eases
        // toward it itself, so a hard write here costs nothing and allocates
        // nothing.
        m.centre = track.centre;
        m.radius = track.radius;
        break;
      }
      case 'shootingStar': {
        const local = (t - track.delay) / track.duration;
        const s = channels.shootingStar.current;
        if (local < 0 || local > 1) {
          s.visible = false;
          break;
        }
        s.visible = true;
        s.progress = local;
        s.from = track.from;
        s.to = track.to;
        break;
      }
      case 'fireworks': {
        if (track.fired || t < track.delay) break;
        track.fired = true;
        const f = channels.fireworks.current;
        f.active = true;
        f.origin = track.origin;
        f.spread = track.spread;
        f.count = track.count;
        f.interval = track.interval;
        f.minInterval = track.minInterval;
        f.maxInterval = track.maxInterval;
        // The component restarts its own sequence on a generation change, so
        // it never has to diff the rest of these fields.
        f.generation += 1;
        break;
      }
      case 'lod': {
        if (track.fired || t < track.delay) break;
        track.fired = true;
        schedule.lodPreset = track.preset;
        break;
      }
    }
  }
}

/** Eased progress of a delayed ramp, or null while it has not started. */
function progress(t: number, delay: number, ramp: number): number | null {
  if (t < delay) return null;
  if (ramp <= 0) return 1;
  return smoothstep((t - delay) / ramp);
}

/** True once every authored track has finished its motion. Consumed by scenes
 *  whose completion condition is `cameraTimelineAndEvents`. */
export function isComplete(schedule: EnvSchedule): boolean {
  return schedule.elapsed >= schedule.duration;
}
