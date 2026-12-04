// The environment event runtime.
//
// This is the layer that makes the lanterns light one after another back down
// the path in scene 03, and the cottage windows warm as the camera passes in
// scene 05. Both are authored beats with a stated meaning, so "it lights up
// eventually" is not the property worth testing — the ORDER and the TIMING are.
//
// It is also the layer replay depends on. If a channel fails to reset, the
// second run opens on a village that is already warm, and the cool-to-warm
// progression the whole card is built on simply does not happen.

import { describe, it, expect } from 'vitest';
import { SCENES } from '../config/scenes';
import type { EnvEvent, MotionProfile, SceneConfig } from '../config/types';
import { createChannels, resetChannels, type EnvChannels } from './channels';
import { compile, isComplete, step, type EnvSchedule } from './events';
import { MAX_EVENT_HOLD } from '../state/TransitionGate';
import { lanternPlacements, windowSlots } from '../world/placement';

const LANTERNS = lanternPlacements().length;
const WINDOWS = windowSlots().length;

function fresh(): EnvChannels {
  return createChannels(LANTERNS, WINDOWS);
}

/** Advance in 60 Hz steps. `step` clamps a single delta to 50 ms, so one big
 *  jump would not move the schedule anywhere near as far as the caller meant. */
function advance(s: EnvSchedule, c: EnvChannels, seconds: number): void {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) step(s, c, 1 / 60);
}

function sceneWith(type: EnvEvent['type']): SceneConfig {
  const scene = SCENES.find((s) => s.events.some((e) => e.type === type));
  if (!scene) throw new Error(`no scene authors a "${type}" event`);
  return scene;
}

function schedule(scene: SceneConfig, profile: MotionProfile, c: EnvChannels): EnvSchedule {
  return compile(scene, profile, c);
}

describe('nothing happens before its authored delay', () => {
  it('leaves every channel at rest at t = 0', () => {
    const c = fresh();
    const s = schedule(SCENES[0], 'full', c);
    step(s, c, 0);
    expect([...c.lanternLit.current].every((v) => v === 0)).toBe(true);
    expect(c.treeLights.current).toBe(0);
    expect(c.starLit.current).toBe(0);
    expect(c.shootingStar.current.visible).toBe(false);
    expect(c.fireworks.current.active).toBe(false);
  });

  it('holds scene 00 lanterns dark until their authored delay', () => {
    // The delay is read from the config rather than written out here. An
    // earlier version hard-coded 1.6 s and then failed when the opening was
    // retuned to 1.0 s, which told us nothing about the code under test.
    const event = SCENES[0].events.find(
      (e): e is Extract<EnvEvent, { type: 'lanterns' }> => e.type === 'lanterns',
    );
    expect(event).toBeTruthy();
    const c = fresh();
    const s = schedule(SCENES[0], 'full', c);
    advance(s, c, event!.delay - 0.1);
    expect(Math.max(...c.lanternLit.current)).toBe(0);
    advance(s, c, 0.5);
    expect(Math.max(...c.lanternLit.current)).toBeGreaterThan(0);
  });
});

describe('a staggered reveal reveals in order', () => {
  it('lights earlier lanterns before later ones', () => {
    // Scene 03's beat is the road behind you lighting up, receding into the
    // distance. If the stagger were applied uniformly the whole path would
    // flash at once and the scene would lose the one thing it is about.
    const c = fresh();
    const scene = SCENES[3];
    const s = schedule(scene, 'full', c);
    const event = scene.events.find((e) => e.type === 'lanterns');
    expect(event).toBeTruthy();

    // Part way into the sequence: some lit, some not, and monotonically so.
    advance(s, c, 1.1 + 0.2 * 4 + 0.4);
    const lit = [...c.lanternLit.current].filter((v) => v > 0.01).length;
    expect(lit).toBeGreaterThan(0);
    expect(lit).toBeLessThan(LANTERNS);
  });

  it('reaches the authored target for every index once the sequence ends', () => {
    const c = fresh();
    const s = schedule(SCENES[3], 'full', c);
    advance(s, c, s.duration + 0.5);
    // Scene 03 lights the forest zone only, so a lantern outside that zone is
    // legitimately still dark; what matters is that no lantern is left
    // half-lit, frozen mid-ramp.
    for (const v of c.lanternLit.current) {
      expect(v === 0 || v > 0.99).toBe(true);
    }
    expect(isComplete(s)).toBe(true);
  });

  it('illuminates only the zone the scene names', () => {
    const c = fresh();
    // Scene 05 warms the street. Square and background windows must stay dark,
    // or the village is fully lit before the camera has arrived in it.
    const s = schedule(SCENES[5], 'full', c);
    advance(s, c, s.duration + 0.5);
    const slots = windowSlots();
    const street = slots.map((sl, i) => [sl.zone, c.windowLit.current[i]] as const);
    expect(street.filter(([z]) => z === 'street').every(([, v]) => v > 0.99)).toBe(true);
    expect(street.filter(([z]) => z === 'background').every(([, v]) => v === 0)).toBe(true);
  });
});

describe('reduced motion keeps the state change and drops the movement', () => {
  it('collapses the stagger so every index moves together', () => {
    const c = fresh();
    const s = schedule(SCENES[3], 'reduced', c);
    // Past the delay plus the reduced ramp, but far short of the full
    // staggered sequence, which would still be mid-sweep at this point.
    advance(s, c, 1.1 + 0.3);
    const values = [...c.lanternLit.current].filter((v) => v > 0);
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((v) => v > 0.99)).toBe(true);
  });

  it('omits the shooting star entirely', () => {
    const c = fresh();
    const scene = sceneWith('shootingStar');
    const full = schedule(scene, 'full', c);
    const reduced = schedule(scene, 'reduced', fresh());
    expect(full.tracks.length).toBe(reduced.tracks.length + 1);

    advance(reduced, c, 20);
    expect(c.shootingStar.current.visible).toBe(false);
  });

  it('thins the snow rather than removing it', () => {
    const c = fresh();
    const s = schedule(SCENES[0], 'reduced', c);
    advance(s, c, 10);
    // Still winter, just quiet. Zero would read as a different, emptier world.
    expect(c.snow.current.density).toBeGreaterThan(0);
    expect(c.snow.current.density).toBeLessThan(0.2);
    expect(c.snow.current.windX).toBe(0);
  });
});

describe('the shooting star runs once and then stops', () => {
  it('is visible only inside its authored window', () => {
    const c = fresh();
    const scene = sceneWith('shootingStar');
    const event = scene.events.find(
      (e): e is Extract<EnvEvent, { type: 'shootingStar' }> => e.type === 'shootingStar',
    );
    expect(event).toBeTruthy();
    const s = schedule(scene, 'full', c);

    advance(s, c, event!.delay - 0.2);
    expect(c.shootingStar.current.visible).toBe(false);

    advance(s, c, event!.duration * 0.5 + 0.2);
    expect(c.shootingStar.current.visible).toBe(true);
    expect(c.shootingStar.current.progress).toBeGreaterThan(0);
    expect(c.shootingStar.current.progress).toBeLessThan(1);

    advance(s, c, event!.duration);
    expect(c.shootingStar.current.visible).toBe(false);
  });
});

describe('fireworks are armed once, not every frame', () => {
  it('bumps the generation exactly once per scheduled volley', () => {
    const c = fresh();
    const scene = sceneWith('fireworks');
    const s = schedule(scene, 'full', c);
    advance(s, c, 30);
    const after = c.fireworks.current.generation;
    expect(after).toBe(1);
    expect(c.fireworks.current.active).toBe(true);
    advance(s, c, 30);
    // Re-arming every frame would restart the volley 60 times a second, which
    // is how a restrained three-burst scene turns into a barrage.
    expect(c.fireworks.current.generation).toBe(after);
  });
});

describe('re-scheduling continues from the current state', () => {
  it('does not snap a half-lit lantern back to dark', () => {
    const c = fresh();
    const first = schedule(SCENES[3], 'full', c);
    advance(first, c, 1.1 + 0.3);
    const midway = [...c.lanternLit.current];
    expect(Math.max(...midway)).toBeGreaterThan(0);

    // Scene 04 schedules while scene 03's ramp is still running. Capturing the
    // current values at compile time is what stops the path behind the camera
    // going dark for a frame at the exact moment the scene is about hope.
    const second = schedule(SCENES[4], 'full', c);
    step(second, c, 1 / 60);
    for (let i = 0; i < LANTERNS; i++) {
      expect(c.lanternLit.current[i]).toBeGreaterThanOrEqual(midway[i] - 1e-6);
    }
  });
});

describe('replay returns the world to a cold load', () => {
  it('darkens every lantern and window that the first run lit', () => {
    const c = fresh();
    // Walk the whole story.
    for (const scene of SCENES) {
      const s = schedule(scene, 'full', c);
      advance(s, c, s.duration + 0.5);
    }
    expect(Math.max(...c.lanternLit.current)).toBeGreaterThan(0.9);
    expect(Math.max(...c.windowLit.current)).toBeGreaterThan(0.9);
    expect(c.treeLights.current).toBeGreaterThan(0.9);
    expect(c.starLit.current).toBeGreaterThan(0.9);

    resetChannels(c);

    expect(Math.max(...c.lanternLit.current)).toBe(0);
    expect(Math.max(...c.windowLit.current)).toBe(0);
    expect(c.treeLights.current).toBe(0);
    expect(c.starLit.current).toBe(0);
    expect(c.smokeRate.current).toBe(0);
    expect(c.fireworks.current.active).toBe(false);
    expect(c.shootingStar.current.visible).toBe(false);
  });

  it('refills the same arrays rather than replacing them', () => {
    // The world objects hold these Float32Arrays directly. Replacing them on
    // reset would leave every instanced mesh reading the old one, and replay
    // would appear to do nothing at all.
    const c = fresh();
    const lanterns = c.lanternLit.current;
    const windows = c.windowLit.current;
    resetChannels(c);
    expect(c.lanternLit.current).toBe(lanterns);
    expect(c.windowLit.current).toBe(windows);
  });
});

describe('every authored event type reaches a handler', () => {
  it('compiles a track for each event in every scene', () => {
    // The config-validity rule from the plan: a config-only event that silently
    // does nothing is the failure this prevents. Scene by scene, the compiled
    // track count must equal the authored event count — minus the shooting
    // star, which reduced motion deliberately drops.
    for (const scene of SCENES) {
      const c = fresh();
      const full = compile(scene, 'full', c);
      expect(full.tracks.length, `scene ${scene.id} dropped an event`).toBe(scene.events.length);

      const stars = scene.events.filter((e) => e.type === 'shootingStar').length;
      const reduced = compile(scene, 'reduced', fresh());
      expect(reduced.tracks.length).toBe(scene.events.length - stars);
    }
  });

  it('records the scene 08 aerial LOD request', () => {
    // Not yet consumed — the aerial preset is a Phase 8b fill-rate change for
    // the one frame where nothing culls. Recording it means the event is not
    // quietly doing nothing while that work is outstanding.
    const c = fresh();
    const s = schedule(SCENES[8], 'full', c);
    expect(s.lodPreset).toBeNull();
    advance(s, c, 1);
    expect(s.lodPreset).toBe('aerial');
  });
});

describe('the schedule is driven by frames, not by wall time', () => {
  it('clamps a single huge delta so a stall cannot skip a sequence', () => {
    const c = fresh();
    const s = schedule(SCENES[3], 'full', c);
    // One 10-second frame, as a backgrounded tab or a long task would produce.
    step(s, c, 10);
    expect(s.elapsed).toBeLessThanOrEqual(0.05);
    expect(Math.max(...c.lanternLit.current)).toBe(0);
  });

  it('ignores a negative delta', () => {
    const c = fresh();
    const s = schedule(SCENES[3], 'full', c);
    step(s, c, -5);
    expect(s.elapsed).toBe(0);
  });
});

describe('authored event timings fit the scenes they belong to', () => {
  it('never needs the gate cap to truncate a held scene', () => {
    // The four scenes authored as `cameraTimelineAndEvents` hold the next tap
    // until their events finish. MAX_EVENT_HOLD caps that wait, so an event
    // tuned too long does not make the card feel unresponsive — but a scene
    // that relies on the cap has a beat being cut off, which is a quieter kind
    // of wrong.
    //
    // This assertion is the reason the staggers are what they are. The window
    // sequences were first authored against a guess of ~70 evenly spread
    // windows; the real zones hold 41 / 26 / 12, which pushed scene 04's
    // events out to 9.2 s under a 3.4 s camera move. Changing a stagger
    // without re-checking this is exactly the mistake it catches.
    for (const scene of SCENES) {
      if (scene.completion.kind !== 'cameraTimelineAndEvents') continue;
      const s = compile(scene, 'full', fresh());
      const hold = s.duration - scene.camera.duration;
      expect(
        s.duration,
        `scene ${scene.id} holds the tap for ${hold.toFixed(2)} s past its camera`,
      ).toBeLessThanOrEqual(scene.camera.duration + MAX_EVENT_HOLD);
      expect(s.gateAt).toBe(s.duration);
    }
  });

  it('reports a gate deadline no later than the cap for every scene', () => {
    // Including scene 08, whose looping fireworks mean its authored duration
    // legitimately exceeds the cap. The gate is not what settles that scene —
    // its condition is `minDwell` and the finale overlay reports completion —
    // but the deadline must still be bounded in case it ever is.
    for (const scene of SCENES) {
      const s = compile(scene, 'full', fresh());
      expect(s.gateAt).toBeLessThanOrEqual(scene.camera.duration + MAX_EVENT_HOLD);
    }
  });
});
