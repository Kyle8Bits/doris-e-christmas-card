// The transition gate.
//
// It decides when a scene is finished, and it has exactly two ways to be wrong.
// Emitting twice would advance the story two scenes from one tap. Failing to
// emit would leave a stranger holding a phone that has stopped responding,
// which is the single worst outcome this product has. Every test here is one of
// those two failures.

import { describe, it, expect, vi } from 'vitest';
import type { SceneIndex } from '../config/types';
import type { ExperienceEvent } from './machine';
import { createTransitionGate, MAX_EVENT_HOLD } from './TransitionGate';

function gateWithSpy(): {
  gate: ReturnType<typeof createTransitionGate>;
  emitted: ExperienceEvent[];
} {
  const emitted: ExperienceEvent[] = [];
  const gate = createTransitionGate((e) => emitted.push(e));
  return { gate, emitted };
}

const S = (n: number): SceneIndex => n as SceneIndex;

describe('a scene that waits only on the camera', () => {
  it('settles the moment the camera reports', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(2), false);
    expect(emitted).toHaveLength(0);
    gate.settle('camera', S(2));
    expect(emitted).toEqual([{ type: 'TIMELINE_DONE', sceneIndex: 2 }]);
  });

  it('is not waiting on events, so the orchestrator is never asked', () => {
    const { gate } = gateWithSpy();
    gate.arm(S(2), false);
    expect(gate.pendingEvents()).toBeNull();
  });
});

describe('a scene that waits on both layers', () => {
  it('does not settle on the camera alone', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(4), true);
    gate.settle('camera', S(4));
    // This is the whole point: scene 04's shooting star is still crossing.
    expect(emitted).toHaveLength(0);
    expect(gate.pendingEvents()).toBe(4);
  });

  it('does not settle on the events alone either', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(4), true);
    gate.settle('events', S(4));
    expect(emitted).toHaveLength(0);
  });

  it('settles once both have reported, in either order', () => {
    for (const order of [
      ['camera', 'events'],
      ['events', 'camera'],
    ] as const) {
      const { gate, emitted } = gateWithSpy();
      gate.arm(S(4), true);
      gate.settle(order[0], S(4));
      gate.settle(order[1], S(4));
      expect(emitted, `order ${order.join(' then ')}`).toEqual([
        { type: 'TIMELINE_DONE', sceneIndex: 4 },
      ]);
    }
  });

  it('stops reporting as pending once the events have settled', () => {
    const { gate } = gateWithSpy();
    gate.arm(S(4), true);
    expect(gate.pendingEvents()).toBe(4);
    gate.settle('events', S(4));
    // The orchestrator polls this every frame. Still returning 4 here would
    // make it settle the same contributor sixty times a second.
    expect(gate.pendingEvents()).toBeNull();
  });
});

describe('it never emits twice', () => {
  it('ignores repeated reports from the same contributor', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(1), false);
    for (let i = 0; i < 20; i++) gate.settle('camera', S(1));
    expect(emitted).toHaveLength(1);
  });

  it('ignores both contributors reporting repeatedly after release', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(6), true);
    gate.settle('camera', S(6));
    gate.settle('events', S(6));
    gate.settle('camera', S(6));
    gate.settle('events', S(6));
    expect(emitted).toHaveLength(1);
  });
});

describe('it drops reports that belong to another run', () => {
  it('ignores a settle for a scene that is not armed', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(3), false);
    // A killed timeline from the previous transition resolving late. Accepting
    // it would advance the story by a scene nobody tapped for.
    gate.settle('camera', S(2));
    expect(emitted).toHaveLength(0);
    gate.settle('camera', S(3));
    expect(emitted).toHaveLength(1);
  });

  it('ignores everything after clear, which is what replay relies on', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(7), true);
    gate.settle('camera', S(7));
    gate.clear();
    gate.settle('events', S(7));
    expect(emitted).toHaveLength(0);
    expect(gate.pendingEvents()).toBeNull();
  });

  it('re-arming for a new scene discards the old scene progress', () => {
    const { gate, emitted } = gateWithSpy();
    gate.arm(S(4), true);
    gate.settle('camera', S(4));
    gate.arm(S(5), false);
    // Scene 4's camera report must not count toward scene 5.
    expect(emitted).toHaveLength(0);
    gate.settle('camera', S(5));
    expect(emitted).toEqual([{ type: 'TIMELINE_DONE', sceneIndex: 5 }]);
  });
});

describe('the hold cap', () => {
  it('is a small, bounded number of seconds', () => {
    // Not a behaviour test so much as a guard on the value. The cap exists
    // because the cost of a wrong event duration is asymmetric: a beat ending
    // early is barely noticed, a card ignoring taps is read as broken.
    expect(MAX_EVENT_HOLD).toBeGreaterThan(0);
    expect(MAX_EVENT_HOLD).toBeLessThanOrEqual(3);
  });
});

describe('the emitter is called, not the reducer', () => {
  it('passes a well-formed TIMELINE_DONE and nothing else', () => {
    const emit = vi.fn();
    const gate = createTransitionGate(emit);
    gate.arm(S(8), false);
    gate.settle('camera', S(8));
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({ type: 'TIMELINE_DONE', sceneIndex: 8 });
  });
});
