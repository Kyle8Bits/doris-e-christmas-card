// Config-integrity suite for the nine scenes.
// Run by Vitest; these tests are the guard rails for the story content, the
// camera timelines, the lighting invariants and the camera-vs-terrain clearance.

import { describe, it, expect } from 'vitest';
import { CatmullRomCurve3, Vector3 } from 'three';
import { SCENES } from './scenes';
import { CANONICAL_FINALE_PARTS, CANONICAL_MESSAGES } from './scenes.fixture';
import { CAMERA_TERRAIN_CLEARANCE, terrainHeight } from './world';
import type { CameraSceneSpec, SceneConfig, TextPart, Vec3T } from './types';

const SAMPLES = 200;
const REVEAL_STYLES: readonly string[] = ['phraseFade', 'phraseRise', 'maskWipe'];
const HEX = /^#[0-9A-Fa-f]{6}$/;

/* ─────────── helpers ─────────── */

function scene(id: number): SceneConfig {
  const found = SCENES.find((s) => s.id === id);
  if (!found) throw new Error(`scene ${id} is missing from SCENES`);
  return found;
}

function partAt(s: SceneConfig, index: number): TextPart {
  const parts: readonly TextPart[] = s.text.parts;
  const part = parts[index];
  if (!part) throw new Error(`scene ${s.id} has no text part at index ${index}`);
  return part;
}

function sameVec(a: Vec3T, b: Vec3T): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/**
 * A camera spec moves if any of its endpoints differ. A 'live' endpoint is
 * captured from the running pose at play() time, so it cannot be compared
 * statically. It is counted as movement: the live pose is the output of the
 * previous scene, never the authored target, so it differs in practice.
 */
function cameraMoves(cam: CameraSceneSpec): boolean {
  const positional = cam.from === 'live' || !sameVec(cam.from, cam.to);
  const look = cam.lookFrom === 'live' || !sameVec(cam.lookFrom, cam.lookTo);
  const fov = typeof cam.fovFrom !== 'number' || cam.fovFrom !== cam.fovTo;
  return positional || look || fov;
}

function sampleCurve(points: readonly Vec3T[]): Vector3[] {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  const out: Vector3[] = [];
  // getPointAt is arc-length uniform; i / (SAMPLES - 1) includes both endpoints.
  for (let i = 0; i < SAMPLES; i++) out.push(curve.getPointAt(i / (SAMPLES - 1)));
  return out;
}

function sampleLerp(from: Vec3T, to: Vec3T): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const t = i / (SAMPLES - 1);
    out.push(
      new Vector3(
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
        from[2] + (to[2] - from[2]) * t,
      ),
    );
  }
  return out;
}

/** Returns a description of the first sample that is too close to the terrain, or null. */
function firstClearanceViolation(id: number, samples: readonly Vector3[]): string | null {
  for (const [i, p] of samples.entries()) {
    const ground = terrainHeight(p.x, p.z);
    const clearance = p.y - ground;
    // Written as a negated >= so that NaN heights fail rather than pass silently.
    if (!(clearance >= CAMERA_TERRAIN_CLEARANCE)) {
      return (
        `scene ${id}, sample ${i} of ${samples.length - 1} at ` +
        `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}): ` +
        `clearance ${clearance.toFixed(3)} m is below the required ` +
        `${CAMERA_TERRAIN_CLEARANCE} m (terrain ${ground.toFixed(3)} m)`
      );
    }
  }
  return null;
}

/* ═════════ A. Content integrity (the highest-value test in the project) ═════════ */

describe('A. content integrity', () => {
  it('SCENES has exactly 9 entries and SCENES[i].id === i', () => {
    expect(SCENES).toHaveLength(9);
    SCENES.forEach((s, i) => {
      expect(s.id, `SCENES[${i}].id`).toBe(i);
    });
  });

  it('every message is byte-equal to the canonical fixture', () => {
    // The brief forbids translating, rewriting, shortening or correcting these
    // Vietnamese strings. If this test fails, the change to scenes.ts is the bug,
    // never the fixture: scenes.fixture.ts is frozen.
    SCENES.forEach((s, i) => {
      expect(s.message, `scene ${s.id} message`).toBe(CANONICAL_MESSAGES[i]);
    });
  });

  it('every message is non-empty with no leading or trailing whitespace', () => {
    for (const s of SCENES) {
      expect(s.message.length, `scene ${s.id} is empty`).toBeGreaterThan(0);
      expect(s.message, `scene ${s.id} has surrounding whitespace`).toBe(s.message.trim());
    }
  });

  it('scene 01 ends with exactly three ASCII periods, not the ellipsis character', () => {
    const msg = scene(1).message;
    expect(msg).toMatch(/[^.]\.\.\.$/);
    expect(msg, 'scene 01 uses the U+2026 ellipsis').not.toContain('…');
  });

  it('scenes 06 and 07 have no trailing period (they are mid-sentence in the brief)', () => {
    expect(scene(6).message).not.toMatch(/\.$/);
    expect(scene(7).message).not.toMatch(/\.$/);
  });

  it('phrases joined with single spaces reproduce each scene message exactly', () => {
    for (const s of SCENES) {
      const parts: readonly TextPart[] = s.text.parts;
      const joined = parts.flatMap((p) => p.phrases).join(' ');
      expect(joined, `scene ${s.id} phrase join`).toBe(s.message);
    }
  });

  it('scene 08 has exactly 2 text parts and every other scene has exactly 1', () => {
    for (const s of SCENES) {
      const expected = s.id === 8 ? 2 : 1;
      expect(s.text.parts.length, `scene ${s.id} part count`).toBe(expected);
    }
  });

  it("scene 08's two parts match CANONICAL_FINALE_PARTS", () => {
    const s = scene(8);
    expect(partAt(s, 0).phrases.join(' ')).toBe(CANONICAL_FINALE_PARTS[0]);
    expect(partAt(s, 1).phrases.join(' ')).toBe(CANONICAL_FINALE_PARTS[1]);
  });

  it('scene 08 second part is the golden finale and larger than the first', () => {
    const s = scene(8);
    const first = partAt(s, 0);
    const second = partAt(s, 1);
    expect(second.emphasis).toBe('finale');
    expect(second.scaleRem).toBeGreaterThan(first.scaleRem);
  });
});

/* ═════════ B. Structure ═════════ */

describe('B. structure', () => {
  it("scene 00 is auto-triggered and every other scene is tap-triggered", () => {
    expect(scene(0).trigger).toBe('auto');
    for (const s of SCENES) {
      if (s.id !== 0) expect(s.trigger, `scene ${s.id} trigger`).toBe('tap');
    }
  });

  it('every reveal is phraseFade, phraseRise or maskWipe', () => {
    // There is deliberately no per-character reveal. Vietnamese stacked
    // diacritics (ồ ể ữ ặ) break when each glyph is transformed independently,
    // so the constraint is structural and the type does not permit it.
    for (const s of SCENES) {
      for (const part of s.text.parts) {
        expect(REVEAL_STYLES, `scene ${s.id} reveal`).toContain(part.reveal);
      }
    }
  });

  it('every part has at least one phrase and every phrase is non-empty', () => {
    for (const s of SCENES) {
      for (const part of s.text.parts) {
        expect(part.phrases.length, `scene ${s.id} phrases`).toBeGreaterThan(0);
        for (const phrase of part.phrases) {
          expect(phrase.trim().length, `scene ${s.id} empty phrase`).toBeGreaterThan(0);
        }
      }
    }
  });
});

/* ═════════ C. Camera ═════════ */

describe('C. camera', () => {
  it('every scene has a non-zero camera delta (position, look or FOV)', () => {
    // Enforces the acceptance criterion "every scene has meaningful camera or
    // environmental animation".
    for (const s of SCENES) {
      expect(cameraMoves(s.camera), `scene ${s.id} has no camera movement`).toBe(true);
    }
  });

  it("scene n's camera.from equals scene n-1's camera.to unless it is 'live'", () => {
    // A mismatch is a visible camera pop at the scene boundary.
    for (let n = 1; n < SCENES.length; n++) {
      const from = scene(n).camera.from;
      if (from === 'live') continue;
      expect(from, `scene ${n} camera.from vs scene ${n - 1} camera.to`).toEqual(
        scene(n - 1).camera.to,
      );
    }
  });

  it('when points are present, points[0] equals from and points.at(-1) equals to', () => {
    for (const s of SCENES) {
      const { points, from, to } = s.camera;
      if (!points) continue;
      expect(points[0], `scene ${s.id} points[0] vs from`).toEqual(from);
      expect(points.at(-1), `scene ${s.id} points.at(-1) vs to`).toEqual(to);
    }
  });

  it('look delay plus look duration never outlasts the camera duration', () => {
    for (const s of SCENES) {
      const { lookDelay, lookDuration, duration } = s.camera;
      expect((lookDelay ?? 0) + (lookDuration ?? duration), `scene ${s.id}`).toBeLessThanOrEqual(
        duration + 1e-9,
      );
    }
  });

  it('advanceLockout never exceeds the camera duration', () => {
    for (const s of SCENES) {
      expect(s.advanceLockout, `scene ${s.id}`).toBeLessThanOrEqual(s.camera.duration);
    }
  });

  it('every camera duration is between 1.2 and 5.5 seconds inclusive', () => {
    for (const s of SCENES) {
      expect(s.camera.duration, `scene ${s.id}`).toBeGreaterThanOrEqual(1.2);
      expect(s.camera.duration, `scene ${s.id}`).toBeLessThanOrEqual(5.5);
    }
  });

  it('every fovTo and every numeric fovFrom is between 35 and 80', () => {
    for (const s of SCENES) {
      expect(s.camera.fovTo, `scene ${s.id} fovTo`).toBeGreaterThanOrEqual(35);
      expect(s.camera.fovTo, `scene ${s.id} fovTo`).toBeLessThanOrEqual(80);
      const { fovFrom } = s.camera;
      if (typeof fovFrom === 'number') {
        expect(fovFrom, `scene ${s.id} fovFrom`).toBeGreaterThanOrEqual(35);
        expect(fovFrom, `scene ${s.id} fovFrom`).toBeLessThanOrEqual(80);
      }
    }
  });
});

/* ═════════ D. Lighting ═════════ */

describe('D. lighting', () => {
  it('fogColor equals sky.horizon in every scene', () => {
    // A mismatch shows as a visible seam on the gradient sky.
    for (const s of SCENES) {
      expect(s.lighting.fogColor, `scene ${s.id} fog vs sky horizon`).toBe(
        s.lighting.sky.horizon,
      );
    }
  });

  it('fogNear is strictly less than fogFar in every scene', () => {
    for (const s of SCENES) {
      expect(s.lighting.fogNear, `scene ${s.id}`).toBeLessThan(s.lighting.fogFar);
    }
  });

  it('every hex-valued lighting field is a six-digit #RRGGBB colour', () => {
    for (const s of SCENES) {
      const l = s.lighting;
      const hexFields: ReadonlyArray<readonly [string, string]> = [
        ['fogColor', l.fogColor],
        ['sky.top', l.sky.top],
        ['sky.mid', l.sky.mid],
        ['sky.horizon', l.sky.horizon],
        ['hemi.sky', l.hemi.sky],
        ['hemi.ground', l.hemi.ground],
        ['dir.color', l.dir.color],
      ];
      for (const [name, value] of hexFields) {
        expect(value, `scene ${s.id} lighting.${name}`).toMatch(HEX);
      }
    }
  });
});

/* ═════════ E. Camera path safety ═════════ */

// These checks catch the camera clipping through terrain before a device ever
// sees it. Each path is sampled at 200 points and every sample must stay at
// least CAMERA_TERRAIN_CLEARANCE above the ground.

describe('E. camera path safety', () => {
  for (const s of SCENES) {
    const points = s.camera.points;
    if (!points) continue;
    it(`scene ${s.id} Catmull-Rom path keeps camera clear of terrain`, () => {
      expect(firstClearanceViolation(s.id, sampleCurve(points))).toBeNull();
    });
  }

  for (const s of SCENES) {
    const cam = s.camera;
    const from = cam.from;
    const to = cam.to;
    if (cam.points || from === 'live') continue;
    it(`scene ${s.id} straight-lerp path keeps camera clear of terrain`, () => {
      expect(firstClearanceViolation(s.id, sampleLerp(from, to))).toBeNull();
    });
  }
});

describe('F. scene 06 orbit hand-off', () => {
  /* The approach curve ends somewhere, and the analytic orbit starts somewhere.
   * If those two disagree the camera ticks at the hand-off — a one-frame jolt
   * right as the Christmas tree is revealed. The orbit's entry angle and start
   * height are therefore derived from the curve, and these assertions keep them
   * derived. Two independent arithmetic errors (172 deg in the config, 170.4 deg
   * in the specification) were found by cross-checking them. */
  const scene06 = SCENES[6];

  it('declares an orbit', () => {
    expect(scene06?.camera.orbit).toBeDefined();
  });

  it('entry angle equals atan2 of the curve endpoint about the orbit centre', () => {
    const orbit = scene06?.camera.orbit;
    const points = scene06?.camera.points;
    if (!orbit || !points) throw new Error('scene 06 must have both points and an orbit');
    const end = points[points.length - 1];
    if (!end) throw new Error('scene 06 points must be non-empty');

    const dx = end[0] - orbit.centre[0];
    const dz = end[2] - orbit.centre[2];
    const expectedDeg = (Math.atan2(dz, dx) * 180) / Math.PI;

    expect(orbit.entryAngleDeg).toBeCloseTo(expectedDeg, 1);
  });

  it('start height equals the curve endpoint height', () => {
    const orbit = scene06?.camera.orbit;
    const points = scene06?.camera.points;
    if (!orbit || !points) throw new Error('scene 06 must have both points and an orbit');
    const end = points[points.length - 1];
    if (!end) throw new Error('scene 06 points must be non-empty');

    expect(orbit.heightFrom).toBeCloseTo(end[1], 3);
  });

  it('authored radius is within blending distance of the curve endpoint', () => {
    const orbit = scene06?.camera.orbit;
    const points = scene06?.camera.points;
    if (!orbit || !points) throw new Error('scene 06 must have both points and an orbit');
    const end = points[points.length - 1];
    if (!end) throw new Error('scene 06 points must be non-empty');

    const actualRadius = Math.hypot(end[0] - orbit.centre[0], end[2] - orbit.centre[2]);
    // The director crossfades the last 0.4 s of the approach into the orbit, so
    // a small gap is absorbed. Half a metre is the limit of what reads as smooth.
    expect(Math.abs(actualRadius - orbit.radius)).toBeLessThan(0.5);
  });

  it('rises over the orbit rather than dropping', () => {
    const orbit = scene06?.camera.orbit;
    if (!orbit) throw new Error('scene 06 must have an orbit');
    expect(orbit.heightTo).toBeGreaterThan(orbit.heightFrom);
  });

  it('orbits about the tree mid-height, not its base', () => {
    const orbit = scene06?.camera.orbit;
    if (!orbit) throw new Error('scene 06 must have an orbit');
    // Orbiting about the base makes a 14 m tree look like it is toppling.
    expect(orbit.centre[1]).toBeGreaterThan(2);
  });
})
