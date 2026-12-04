import { describe, it, expect } from 'vitest';
import { reduce, initialState, LAST_SCENE } from './machine';
import type { ExperienceState, ExperienceEvent } from './machine';
import type { SceneIndex } from '../config/types';

const at = (over: Partial<ExperienceState>): ExperienceState => ({ ...initialState, ...over });

describe('initialState', () => {
  it('starts in LOADING', () => {
    expect(initialState.status).toBe('LOADING');
  });
});

describe('happy path', () => {
  it('runs LOADING through to COMPLETED across all nine scenes', () => {
    let s: ExperienceState = initialState;

    s = reduce(s, { type: 'ASSETS_READY' });
    expect(s.status).toBe('INTRO');

    s = reduce(s, { type: 'TIMELINE_DONE', sceneIndex: 0 });
    expect(s.status).toBe('IDLE');

    s = reduce(s, { type: 'SET_READY_THROUGH', sceneIndex: 8 });

    for (let i = 1; i <= 8; i++) {
      s = reduce(s, { type: 'ADVANCE' });
      expect(s.status).toBe('TRANSITIONING');
      expect(s.pendingTarget).toBe(i);
      s = reduce(s, { type: 'TIMELINE_DONE', sceneIndex: i as SceneIndex });
    }

    expect(s.status).toBe('FINALE');
    expect(s.sceneIndex).toBe(8);
    expect(s.pendingTarget).toBeNull();
    expect(s.finaleStage).toBe(0);

    s = reduce(s, { type: 'FINALE_DONE' });
    expect(s.status).toBe('COMPLETED');
    expect(s.finaleStage).toBe(2);
  });
});

describe('rapid-tap guard', () => {
  it('folding 20 ADVANCE events from IDLE advances exactly one scene', () => {
    const s = at({ status: 'IDLE', sceneIndex: 0, readyThrough: 8 });
    const events: ExperienceEvent[] = Array.from({ length: 20 }, (): ExperienceEvent => ({ type: 'ADVANCE' }));

    const result = events.reduce<ExperienceState>((acc, e) => reduce(acc, e), s);

    expect(result.status).toBe('TRANSITIONING');
    expect(result.pendingTarget).toBe(1);
    expect(result.sceneIndex).toBe(0);
  });

  it('ignores a stale TIMELINE_DONE for a different scene', () => {
    const s = at({ status: 'TRANSITIONING', sceneIndex: 2, pendingTarget: 3, readyThrough: 8 });
    expect(reduce(s, { type: 'TIMELINE_DONE', sceneIndex: 2 })).toBe(s);
  });
});

describe('readiness guard', () => {
  it('blocks ADVANCE until readyThrough covers the target scene', () => {
    const s = at({ status: 'IDLE', sceneIndex: 0, readyThrough: 0 });
    expect(reduce(s, { type: 'ADVANCE' })).toBe(s);

    const ready = reduce(s, { type: 'SET_READY_THROUGH', sceneIndex: 1 });
    const advanced = reduce(ready, { type: 'ADVANCE' });
    expect(advanced.status).toBe('TRANSITIONING');
    expect(advanced.pendingTarget).toBe(1);
  });

  it('never decreases readyThrough', () => {
    let s = at({ readyThrough: 0 });
    s = reduce(s, { type: 'SET_READY_THROUGH', sceneIndex: 5 });
    s = reduce(s, { type: 'SET_READY_THROUGH', sceneIndex: 2 });
    expect(s.readyThrough).toBe(5);
  });
});

describe('scene bounds and no-op states', () => {
  it('ADVANCE at scene 8 in IDLE does nothing', () => {
    const s = at({ status: 'IDLE', sceneIndex: LAST_SCENE, readyThrough: 8 });
    expect(reduce(s, { type: 'ADVANCE' })).toBe(s);
  });

  it('ADVANCE in INTRO, FINALE and COMPLETED returns the same reference', () => {
    const intro = at({ status: 'INTRO' });
    const finale = at({ status: 'FINALE', sceneIndex: LAST_SCENE, finaleStage: 1 });
    const completed = at({ status: 'COMPLETED', sceneIndex: LAST_SCENE, finaleStage: 2 });

    expect(reduce(intro, { type: 'ADVANCE' })).toBe(intro);
    expect(reduce(finale, { type: 'ADVANCE' })).toBe(finale);
    expect(reduce(completed, { type: 'ADVANCE' })).toBe(completed);
  });
});

describe('REPLAY', () => {
  it('resets scene, stage and error but preserves preferences and readiness', () => {
    const s = at({
      status: 'COMPLETED',
      sceneIndex: LAST_SCENE,
      pendingTarget: null,
      finaleStage: 2,
      error: { code: 'RENDER_ERROR', message: 'stale' },
      isMuted: false,
      tier: 'high',
      motionProfile: 'reduced',
      readyThrough: 8,
    });

    const r = reduce(s, { type: 'REPLAY' });

    expect(r.status).toBe('INTRO');
    expect(r.sceneIndex).toBe(0);
    expect(r.pendingTarget).toBeNull();
    expect(r.finaleStage).toBe(0);
    expect(r.error).toBeNull();
    expect(r.isMuted).toBe(false);
    expect(r.tier).toBe('high');
    expect(r.motionProfile).toBe('reduced');
    expect(r.readyThrough).toBe(8);
  });
});

describe('WebGL context loss', () => {
  it('WEBGL_LOST from IDLE goes to RECOVERING keeping the scene, and RESTORED resumes LOADING', () => {
    const idle = at({ status: 'IDLE', sceneIndex: 3, readyThrough: 8 });

    const recovering = reduce(idle, { type: 'WEBGL_LOST' });
    expect(recovering.status).toBe('RECOVERING');
    expect(recovering.sceneIndex).toBe(3);

    const loading = reduce(recovering, { type: 'RESTORED' });
    expect(loading.status).toBe('LOADING');
    expect(loading.sceneIndex).toBe(3);
  });

  it('FATAL from RECOVERING goes to FALLBACK and stores the error', () => {
    const recovering = at({ status: 'RECOVERING', sceneIndex: 3 });
    const error = { code: 'CONTEXT_LOST' as const, message: 'could not restore' };

    const r = reduce(recovering, { type: 'FATAL', error });
    expect(r.status).toBe('FALLBACK');
    expect(r.error).toEqual(error);
    expect(r.sceneIndex).toBe(3);
  });
});

describe('TIMEOUT', () => {
  it('TIMEOUT from LOADING goes to FALLBACK with code TIMEOUT', () => {
    const r = reduce(initialState, { type: 'TIMEOUT' });
    expect(r.status).toBe('FALLBACK');
    expect(r.error?.code).toBe('TIMEOUT');
    expect(r.error?.message).toBe('Loading exceeded budget');
  });
});

describe('FALLBACK is terminal except for settings', () => {
  it('ignores scene events but accepts SET_* and TOGGLE_MUTE', () => {
    const fallback = at({
      status: 'FALLBACK',
      error: { code: 'NO_WEBGL', message: 'no webgl' },
      readyThrough: 8,
    });

    expect(reduce(fallback, { type: 'ASSETS_READY' })).toBe(fallback);
    expect(reduce(fallback, { type: 'WEBGL_LOST' })).toBe(fallback);
    expect(reduce(fallback, { type: 'ADVANCE' })).toBe(fallback);
    expect(reduce(fallback, { type: 'FATAL', error: { code: 'RENDER_ERROR', message: 'x' } })).toBe(fallback);

    // Asserts the flip, not a particular value. This read .toBe(false)
    // and broke when the default changed from muted to unmuted, which
    // told us nothing about the reducer itself.
    const toggled = reduce(fallback, { type: 'TOGGLE_MUTE' });
    expect(toggled.isMuted).toBe(!fallback.isMuted);
    expect(reduce(toggled, { type: 'TOGGLE_MUTE' }).isMuted).toBe(fallback.isMuted);
    expect(reduce(fallback, { type: 'SET_TIER', tier: 'low' }).tier).toBe('low');
  });
});

describe('unchanged events return the identical reference', () => {
  it('returns the input state for no-op pairs', () => {
    const idle = at({ status: 'IDLE', readyThrough: 8 });
    const intro = at({ status: 'INTRO' });
    const completed = at({ status: 'COMPLETED', sceneIndex: LAST_SCENE, finaleStage: 2 });
    const transitioning = at({ status: 'TRANSITIONING', sceneIndex: 0, pendingTarget: 1, readyThrough: 8 });
    const finale = at({ status: 'FINALE', sceneIndex: LAST_SCENE, finaleStage: 1 });
    const fallback = at({ status: 'FALLBACK', error: { code: 'BUILD_FAILED', message: 'x' } });
    const loadingWithTier = at({ status: 'LOADING', tier: 'high', readyThrough: 4 });

    expect(reduce(initialState, { type: 'ADVANCE' })).toBe(initialState);
    expect(reduce(intro, { type: 'TIMELINE_DONE', sceneIndex: 3 })).toBe(intro);
    expect(reduce(idle, { type: 'ASSETS_READY' })).toBe(idle);
    expect(reduce(transitioning, { type: 'ADVANCE' })).toBe(transitioning);
    expect(reduce(transitioning, { type: 'ADVANCE' })).toBe(transitioning);
    expect(reduce(finale, { type: 'FINALE_STAGE', stage: 1 })).toBe(finale);
    expect(reduce(completed, { type: 'ASSETS_READY' })).toBe(completed);
    expect(reduce(fallback, { type: 'FATAL', error: { code: 'RENDER_ERROR', message: 'y' } })).toBe(fallback);
    expect(reduce(loadingWithTier, { type: 'SET_TIER', tier: 'high' })).toBe(loadingWithTier);
    expect(reduce(loadingWithTier, { type: 'SET_READY_THROUGH', sceneIndex: 2 })).toBe(loadingWithTier);
    expect(reduce(loadingWithTier, { type: 'SET_MOTION_PROFILE', profile: 'full' })).toBe(loadingWithTier);
  });
});

describe('immutability', () => {
  it('does not mutate the input state', () => {
    const s = Object.freeze(at({ status: 'IDLE', readyThrough: 8 })) as ExperienceState;
    const next = reduce(s, { type: 'ADVANCE' });

    expect(next).not.toBe(s);
    expect(s.status).toBe('IDLE');
    expect(s.pendingTarget).toBeNull();
  });
});

describe('WebGL recovery resumes rather than restarting', () => {
  it('ASSETS_READY from a mid-story recovery goes straight to IDLE at that scene', () => {
    // Regression: INTRO only exits on TIMELINE_DONE{sceneIndex: 0}, so routing a
    // restored scene 4 through INTRO would wedge the machine permanently.
    const lost = reduce(at({ status: 'IDLE', sceneIndex: 4, readyThrough: 8 }), { type: 'WEBGL_LOST' });
    expect(lost.status).toBe('RECOVERING');
    expect(lost.sceneIndex).toBe(4);

    const loading = reduce(lost, { type: 'RESTORED' });
    expect(loading.status).toBe('LOADING');
    expect(loading.sceneIndex).toBe(4);

    const resumed = reduce(loading, { type: 'ASSETS_READY' });
    expect(resumed.status).toBe('IDLE');
    expect(resumed.sceneIndex).toBe(4);

    // And the story is still advanceable from there.
    expect(reduce(resumed, { type: 'ADVANCE' }).status).toBe('TRANSITIONING');
  });

  it('ASSETS_READY on a cold load still plays the intro', () => {
    const s = reduce(at({ status: 'LOADING', sceneIndex: 0 }), { type: 'ASSETS_READY' });
    expect(s.status).toBe('INTRO');
  });
})
