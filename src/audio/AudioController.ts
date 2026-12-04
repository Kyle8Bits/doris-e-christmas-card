/*
 * Background-audio controller: one looping HTMLAudioElement, no Howler, no Web Audio.
 *
 * INVARIANT: the experience must be complete and correct with audio absent,
 * blocked, or failed. `public/audio/` ships empty on purpose, and mobile
 * autoplay policy can refuse playback at any time. Nothing in this file may
 * gate a state transition. No method returns a promise, none throws, and none
 * dispatches or awaits anything the story depends on.
 */

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

export class AudioController {
  private readonly src: string;
  private el: HTMLAudioElement | null = null;
  private rampHandle: number | null = null;
  private listeners: Array<{ type: string; fn: EventListener }> = [];
  /** Intent, applied to the element whenever it exists. Starts muted to match the element. */
  private intendedMuted = true;
  /** Set permanently by an `error` event (missing file, decode failure). */
  private failed = false;
  private isAvailable = false;
  private disposed = false;

  constructor(src: string) {
    this.src = src;
  }

  /** True only after `canplay` fires, and never after a failure. */
  get available(): boolean {
    return this.isAvailable;
  }

  /**
   * Must be called synchronously inside a user-gesture handler. The element is
   * created here, lazily, so no network or audio work happens before a gesture.
   */
  unlock(): void {
    try {
      if (this.disposed || this.failed) return;

      let el = this.el;
      if (el === null) {
        if (typeof Audio === 'undefined') return;
        el = this.createElement();
        this.el = el;
      }

      // No await before this call. Mobile autoplay honours play() only inside
      // the gesture task. The element starts muted, so the call is permitted.
      // The rejection is swallowed: a blocked play is a normal state.
      Promise.resolve(el.play()).catch(() => {});

      if (!this.intendedMuted) el.muted = false;
    } catch {
      // Audio is optional. Swallow everything.
    }
  }

  setMuted(muted: boolean): void {
    try {
      this.intendedMuted = muted;
      if (this.el !== null) this.el.muted = muted;
    } catch {
      // Ignore: audio is optional.
    }
  }

  /** Tween the volume toward a target over `seconds`. */
  rampTo(volume: number, seconds: number): void {
    try {
      const el = this.el;
      if (el === null || this.disposed || this.failed) return;

      // Only one ramp at a time. A new one replaces any in-flight ramp.
      this.cancelRamp();

      const target = clamp01(volume);
      const durationMs = Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 0;
      if (!(durationMs > 0) || typeof requestAnimationFrame !== 'function') {
        this.writeVolume(el, target);
        return;
      }

      const start = el.volume;
      let t0: number | null = null;
      const step = (now: number): void => {
        if (t0 === null) t0 = now;
        const t = Math.min(1, (now - t0) / durationMs);
        this.writeVolume(el, start + (target - start) * t);
        this.rampHandle = t < 1 ? requestAnimationFrame(step) : null;
      };
      this.rampHandle = requestAnimationFrame(step);
    } catch {
      // Degrade silently.
    }
  }

  seekToStart(): void {
    try {
      if (this.el !== null) this.el.currentTime = 0;
    } catch {
      // Some browsers reject seeking before metadata loads. Ignore.
    }
  }

  dispose(): void {
    try {
      this.disposed = true;
      this.isAvailable = false;
      this.cancelRamp();

      const el = this.el;
      this.el = null;
      if (el === null) return;

      for (const { type, fn } of this.listeners) el.removeEventListener(type, fn);
      this.listeners = [];

      el.pause();
      el.removeAttribute('src');
      // load() with no src releases the buffer.
      el.load();
    } catch {
      // Ignore: teardown must never throw.
    }
  }

  private createElement(): HTMLAudioElement {
    const el = new Audio();
    el.loop = true;
    el.preload = 'none';
    el.muted = true;
    el.volume = 0;
    el.crossOrigin = 'anonymous';
    el.src = this.src;

    this.listen(el, 'canplay', () => {
      this.isAvailable = !this.failed && !this.disposed;
    });
    this.listen(el, 'error', () => {
      // Missing file or decode failure. Permanent, and not a story event.
      this.failed = true;
      this.isAvailable = false;
      this.cancelRamp();
    });
    this.listen(el, 'pause', () => {
      // A paused element should not keep a frame loop alive. A later rampTo starts fresh.
      this.cancelRamp();
    });
    this.listen(el, 'stalled', () => {
      // A stall does not stop the element's clock, and the ramp is time-based,
      // so it needs no action here. The listener exists for diagnosis.
    });

    return el;
  }

  private listen(el: HTMLAudioElement, type: string, fn: EventListener): void {
    el.addEventListener(type, fn);
    this.listeners.push({ type, fn });
  }

  /**
   * Some iOS Safari versions ignore `volume` assignment entirely. The device
   * controls it, so the crescendo must degrade silently here rather than throw.
   */
  private writeVolume(el: HTMLAudioElement, v: number): void {
    try {
      el.volume = clamp01(v);
    } catch {
      // Degrade silently.
    }
  }

  private cancelRamp(): void {
    if (this.rampHandle !== null) {
      try {
        cancelAnimationFrame(this.rampHandle);
      } catch {
        // Ignore.
      }
      this.rampHandle = null;
    }
  }
}
