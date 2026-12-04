// The frame monitor decides, indirectly, whether a device spends the rest of
// the card at a lower quality tier. Within a session that decision is a
// ratchet — there is no upgrade path — so a false positive is permanent, and
// the tests that matter are the ones about not over-reacting.

import { describe, it, expect } from 'vitest';
import { FrameMonitor } from './FrameMonitor';

const FRAME_60 = 1 / 60;
const FRAME_30 = 1 / 30;

function fill(m: FrameMonitor, dt: number, frames: number): void {
  for (let i = 0; i < frames; i++) m.sample(dt);
}

describe('it refuses to report until it has seen enough', () => {
  it('returns null on an empty window', () => {
    const m = new FrameMonitor(90);
    expect(m.ready).toBe(false);
    expect(m.medianMs()).toBeNull();
    expect(m.medianFps()).toBeNull();
    expect(m.worstFps()).toBeNull();
  });

  it('returns null on a partial window', () => {
    const m = new FrameMonitor(90);
    fill(m, FRAME_60, 89);
    // Acting on 89 frames would be fine; acting on 3 would not, and the
    // difference is not worth a second threshold. One rule: full or silent.
    expect(m.medianFps()).toBeNull();
  });

  it('reports once full', () => {
    const m = new FrameMonitor(90);
    fill(m, FRAME_60, 90);
    expect(m.ready).toBe(true);
    expect(m.medianFps()).toBeCloseTo(60, 1);
  });
});

describe('it measures the steady state, not the worst moment', () => {
  it('ignores a single catastrophic frame', () => {
    // A shader linking on first render, or one garbage collection. These are
    // real, but they are not "this device cannot sustain this tier", and a mean
    // would be dragged far enough by one of them to condemn a healthy phone.
    const m = new FrameMonitor(90);
    fill(m, FRAME_60, 89);
    m.sample(0.3);
    expect(m.medianFps()).toBeCloseTo(60, 0);
  });

  it('still reports that frame as the 1% low', () => {
    // Dropped from the median, but not hidden: on slow camera moves a single
    // 300 ms stall is extremely visible, so the number has to be available.
    const m = new FrameMonitor(90);
    fill(m, FRAME_60, 89);
    m.sample(0.1);
    expect(m.worstFps()).toBeCloseTo(10, 0);
  });

  it('does report a device that is genuinely slow', () => {
    const m = new FrameMonitor(90);
    fill(m, FRAME_30, 90);
    expect(m.medianFps()).toBeCloseTo(30, 1);
  });

  it('reports the midpoint when the window is split in half', () => {
    const m = new FrameMonitor(90);
    fill(m, FRAME_60, 45);
    fill(m, FRAME_30, 45);
    const fps = m.medianFps();
    expect(fps).not.toBeNull();
    // Between the two, not pulled to either end.
    expect(fps!).toBeGreaterThan(30);
    expect(fps!).toBeLessThan(60);
  });
});

describe('it drops deltas that were never rendered', () => {
  it('ignores a multi-second delta from a backgrounded tab', () => {
    // The render loop is paused while hidden, so the first delta on return is
    // the length of the absence. Clamping it to something plausible would be
    // worse than dropping it: it would put a frame in the window that never
    // existed, and poison the median for the next second and a half.
    const m = new FrameMonitor(10);
    fill(m, FRAME_60, 9);
    m.sample(12);
    expect(m.ready).toBe(false);
    m.sample(FRAME_60);
    expect(m.medianFps()).toBeCloseTo(60, 1);
  });

  it('ignores zero and negative deltas', () => {
    const m = new FrameMonitor(5);
    m.sample(0);
    m.sample(-1);
    m.sample(Number.NaN);
    expect(m.ready).toBe(false);
  });
});

describe('it starts clean after a tier change', () => {
  it('forgets everything on reset', () => {
    // The new tier has to be judged on its own frames. Keeping the samples that
    // condemned the old one would downgrade twice in a row from one bad spell.
    const m = new FrameMonitor(20);
    fill(m, FRAME_30, 20);
    expect(m.medianFps()).toBeCloseTo(30, 1);
    m.reset();
    expect(m.ready).toBe(false);
    expect(m.medianFps()).toBeNull();
    fill(m, FRAME_60, 20);
    expect(m.medianFps()).toBeCloseTo(60, 1);
  });
});

describe('the ring buffer wraps correctly', () => {
  it('reflects only the most recent window', () => {
    const m = new FrameMonitor(10);
    fill(m, FRAME_30, 10);
    expect(m.medianFps()).toBeCloseTo(30, 1);
    // Ten good frames must completely displace the ten bad ones, or a device
    // that has recovered would stay condemned.
    fill(m, FRAME_60, 10);
    expect(m.medianFps()).toBeCloseTo(60, 1);
  });
});
