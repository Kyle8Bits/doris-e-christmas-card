// The audio controller.
//
// Every call in this class is wrapped and every rejection swallowed, because
// nothing about the story may depend on sound. That is the right design and it
// has one consequence worth naming: when audio does not work, it leaves no
// trace at all. Twice now a silent track was diagnosed by reasoning rather than
// by evidence, and both times the cause was the same shape — a request made
// before the element existed, dropped on the floor, and never re-applied.
//
// So these tests are mostly about one thing: intent recorded before there is
// anything to apply it to must survive until there is.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AudioController } from './AudioController';

/** The parts of HTMLAudioElement this class touches, and nothing else. */
class FakeAudio {
  loop = false;
  preload = '';
  muted = true;
  volume = 1;
  crossOrigin: string | null = null;
  src = '';
  currentSrc = '';
  currentTime = 0;
  paused = true;
  readyState = 0;
  networkState = 0;
  duration = 86;
  error: { code: number; message: string } | null = null;

  loadCalls = 0;
  playCalls = 0;
  pauseCalls = 0;
  /** Set to make play() reject, as a blocked autoplay would. */
  rejectPlay = false;

  private readonly listeners = new Map<string, Set<(e: unknown) => void>>();

  addEventListener(type: string, fn: (e: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  emit(type: string): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ type });
  }

  load(): void {
    this.loadCalls += 1;
  }

  play(): Promise<void> {
    this.playCalls += 1;
    if (this.rejectPlay) return Promise.reject(new Error('NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  removeAttribute(): void {
    this.src = '';
  }
}

let made: FakeAudio[] = [];

beforeEach(() => {
  made = [];
  // The controller constructs its element with `new Audio()`.
  (globalThis as { Audio?: unknown }).Audio = function FakeAudioCtor(this: FakeAudio) {
    const el = new FakeAudio();
    made.push(el);
    return el;
  } as unknown as typeof Audio;
});

afterEach(() => {
  delete (globalThis as { Audio?: unknown }).Audio;
  vi.restoreAllMocks();
});

const only = (): FakeAudio => {
  expect(made).toHaveLength(1);
  return made[0];
};

describe('intent recorded before the element exists', () => {
  it('applies a volume cue that arrived before anything was created', () => {
    // This is the bug that made the card silent on every device. The scene
    // cue is dispatched by an effect at mount, long before the element is
    // created, and rampTo used to return early and forget it. Nothing ever
    // set the volume again, because the only writer is keyed on the scene.
    const audio = new AudioController('/audio/ambient.m4a');
    audio.rampTo(0.45, 0);
    expect(made).toHaveLength(0);

    audio.prefetch();
    expect(only().volume).toBeCloseTo(0.45);
  });

  it('applies a mute cue that arrived before anything was created', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.setMuted(false);
    audio.prefetch();
    expect(only().muted).toBe(false);
  });

  it('keeps the element silent when the cue really was silence', () => {
    // Scene 00 asks for zero. The element must not be nudged above it.
    const audio = new AudioController('/audio/ambient.m4a');
    audio.rampTo(0, 1.2);
    audio.prefetch();
    expect(only().volume).toBe(0);
  });
});

describe('unlock', () => {
  it('plays and unmutes when the listener has not muted it', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.setMuted(false);
    audio.rampTo(0.45, 0);
    audio.unlock();

    const el = only();
    expect(el.playCalls).toBe(1);
    expect(el.muted).toBe(false);
    expect(el.volume).toBeCloseTo(0.45);
  });

  it('plays but stays muted when the listener has muted it', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.setMuted(true);
    audio.unlock();
    expect(only().muted).toBe(true);
    expect(only().playCalls).toBe(1);
  });

  it('creates the element itself when prefetch never ran', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.unlock();
    expect(made).toHaveLength(1);
  });

  it('survives a rejected play, because a blocked autoplay is a normal state', async () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    only().rejectPlay = true;
    expect(() => audio.unlock()).not.toThrow();
    await Promise.resolve();
  });
});

describe('prefetch', () => {
  it('loads exactly once however often it is called', () => {
    // A re-render calling load() again would abort the transfer in flight and
    // restart it, which is the opposite of prefetching.
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    audio.prefetch();
    audio.prefetch();
    expect(only().loadCalls).toBe(1);
    expect(only().preload).toBe('auto');
  });
});

describe('page visibility', () => {
  it('pauses while hidden and resumes what was playing', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.unlock();
    const el = only();
    expect(el.playCalls).toBe(1);

    audio.setPageVisible(false);
    expect(el.pauseCalls).toBe(1);

    audio.setPageVisible(true);
    expect(el.playCalls).toBe(2);
  });

  it('does not start playing a card nobody has tapped', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    audio.setPageVisible(false);
    audio.setPageVisible(true);
    expect(only().playCalls).toBe(0);
  });
});

describe('availability', () => {
  it('starts true, because the track now ships with the app', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    expect(audio.available).toBe(true);
  });

  it('goes false, and notifies, when loading fails', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    const seen: boolean[] = [];
    audio.onAvailabilityChange((v) => seen.push(v));

    audio.prefetch();
    only().emit('error');

    expect(audio.available).toBe(false);
    expect(seen).toEqual([false]);
  });

  it('stops notifying after unsubscribe', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    const seen: boolean[] = [];
    const off = audio.onAvailabilityChange((v) => seen.push(v));
    off();
    audio.prefetch();
    only().emit('error');
    expect(seen).toEqual([]);
  });

  it('ignores every call once loading has failed', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    const el = only();
    el.emit('error');

    audio.unlock();
    audio.rampTo(0.8, 0);
    expect(el.playCalls).toBe(0);
    expect(el.volume).toBe(0);
  });
});

describe('replay', () => {
  it('returns the track to the beginning', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    only().currentTime = 42;
    audio.seekToStart();
    expect(only().currentTime).toBe(0);
  });
});

describe('teardown', () => {
  it('pauses, releases the source, and reports unavailable', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    const el = only();
    audio.dispose();

    expect(el.pauseCalls).toBe(1);
    expect(el.src).toBe('');
    expect(audio.available).toBe(false);
  });

  it('is inert afterwards', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.prefetch();
    audio.dispose();
    const before = made.length;
    audio.unlock();
    audio.prefetch();
    // No resurrection: a disposed controller must not create a second element
    // and leave it playing over whatever replaced the experience.
    expect(made.length).toBe(before);
  });
});

describe('describe()', () => {
  it('reports enough to diagnose silence without a debugger', () => {
    const audio = new AudioController('/audio/ambient.m4a');
    audio.setMuted(false);
    audio.rampTo(0.45, 0);
    audio.unlock();

    const d = audio.describe();
    expect(d.hasElement).toBe(true);
    expect(d.failed).toBe(false);
    expect(d.muted).toBe(false);
    expect(d.volume).toBeCloseTo(0.45);
    expect(d.wantPlaying).toBe(true);
    expect(d.paused).toBe(false);
  });
});

describe('React StrictMode', () => {
  it('survives the simulated unmount that runs cleanup right after mount', () => {
    // This is the bug that made the card silent on every device in
    // development while a production build was fine. StrictMode mounts, runs
    // the effect cleanup, and mounts again; the controller lives in a useMemo
    // with no dependencies, so the same instance comes back disposed and every
    // later call bailed at the `disposed` guard. The readout said `el N` — no
    // element had ever been created.
    const audio = new AudioController('/audio/ambient.m4a');
    audio.setMuted(false);
    audio.rampTo(0.45, 0);

    // First mount, then StrictMode's cleanup.
    audio.dispose();
    // Second mount.
    audio.revive();

    audio.prefetch();
    audio.unlock();

    const el = made[made.length - 1];
    expect(made.length).toBeGreaterThan(0);
    expect(el.playCalls).toBe(1);
    expect(el.muted).toBe(false);
    expect(el.volume).toBeCloseTo(0.45);
    expect(audio.describe().hasElement).toBe(true);
  });

  it('stays terminal without an explicit revive', () => {
    // The guard still has to hold for a genuine unmount, or a disposed
    // controller could resurrect and play over whatever replaced the card.
    const audio = new AudioController('/audio/ambient.m4a');
    audio.dispose();
    audio.prefetch();
    audio.unlock();
    expect(made).toHaveLength(0);
  });
});
