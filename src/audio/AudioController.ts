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
  /* Intent, applied to the element whenever it exists.
   *
   * Both of these exist for the same reason: every public method can be called
   * before there is an element to call it on. `rampTo` used to simply return
   * when `el` was null and forget the request, so the very first volume cue —
   * dispatched at mount, before anything had created an element — was dropped
   * on the floor and never re-applied. Mute had already been fixed this way;
   * volume had not, and it is the one that decides whether anything is
   * audible. */
  private intendedMuted = true;
  private intendedVolume = 0;
  private intendedFade = 0;
  /** Set permanently by an `error` event (missing file, decode failure). */
  private failed = false;
  /** True once a gesture has asked for playback. Page visibility resumes only
   *  what was actually playing, so a card nobody has tapped stays silent when
   *  the tab comes back. */
  private wantPlaying = false;
  private pageVisible = true;
  /** Guards against re-entering prefetch, which would call load() again and
   *  abort the transfer already in flight. */
  private fetched = false;
  /* Starts true. The track now ships with the app, so the honest default is
   * "there is sound here" and the control disappears only if loading it
   * actually fails. Gating this on `canplay` instead meant the speaker icon
   * was missing for the first few seconds on every load, and missing entirely
   * on iOS, which ignores preload hints until a gesture — so the one control
   * that tells you the card has music was absent exactly when you would look
   * for it. */
  private isAvailable = true;
  private disposed = false;
  /** Observers of `available`. See `onAvailabilityChange`. */
  private watchers = new Set<(available: boolean) => void>();

  constructor(src: string) {
    this.src = src;
  }

  /** True unless loading the track has permanently failed. */
  get available(): boolean {
    return this.isAvailable;
  }

  /**
   * Subscribe to changes in `available`. Returns an unsubscribe function.
   *
   * Reading the getter during render is not enough on its own: it flips inside
   * a `canplay` listener, which React knows nothing about, so the mute control
   * only appeared when some unrelated state change happened to re-render the
   * tree. That worked by accident — scene 00 settling from INTRO to IDLE
   * happens a few seconds in and did the job — but it meant the control's
   * appearance depended on a coincidence rather than on the audio being ready.
   */
  onAvailabilityChange(fn: (available: boolean) => void): () => void {
    this.watchers.add(fn);
    return () => {
      this.watchers.delete(fn);
    };
  }

  private setAvailable(available: boolean): void {
    if (this.isAvailable === available) return;
    this.isAvailable = available;
    // Iterate a copy: a watcher that unsubscribes while being notified must not
    // corrupt this iteration.
    for (const fn of [...this.watchers]) {
      try {
        fn(available);
      } catch {
        // A broken observer must not take audio down with it.
      }
    }
  }

  /**
   * Starts fetching the track without playing it.
   *
   * Safe to call before any gesture: creating an element and loading it is not
   * playback, and autoplay policy only governs the latter. Worth doing because
   * the alternative is paying for 867 KB at the moment of the first tap, which
   * is when the music is supposed to begin — the recipient would tap and then
   * wait. Call it from an idle callback once Scene 00 is on screen, so it never
   * competes with the critical path.
   *
   * iOS Safari ignores preload hints on a cellular connection, so on exactly
   * the connection where this matters most it may do nothing. That is a reason
   * to try, not a reason to skip it.
   */
  prefetch(): void {
    try {
      if (this.disposed || this.failed) return;
      if (this.fetched) return;
      this.fetched = true;
      if (this.el === null) {
        if (typeof Audio === 'undefined') return;
        this.el = this.createElement();
      }
      this.applyIntent(this.el);
      this.el.preload = 'auto';
      this.el.load();
    } catch {
      // Audio is optional.
    }
  }

  /**
   * Pauses while the page is hidden, and resumes only if it was playing and the
   * listener had not muted it.
   *
   * Without this, switching apps leaves the music playing over whatever the
   * person switched to, which is the kind of thing that gets a link closed
   * rather than finished.
   */
  setPageVisible(visible: boolean): void {
    try {
      this.pageVisible = visible;
      const el = this.el;
      if (el === null || this.disposed || this.failed) return;
      if (!visible) {
        el.pause();
        return;
      }
      if (this.wantPlaying) {
        // Not inside a gesture, so this can be refused. A refusal is fine: the
        // next tap unlocks it again.
        Promise.resolve(el.play()).catch(() => {});
      }
    } catch {
      // Audio is optional.
    }
  }

  /**
   * Must be called synchronously inside a user-gesture handler. The element is
   * created here if prefetch has not already done so, so nothing touches the
   * network before either a gesture or an explicit prefetch.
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

      this.applyIntent(el);
      this.wantPlaying = true;
      if (!this.pageVisible) return;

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
      // Recorded before the element check, so a cue that arrives early is
      // honoured as soon as an element exists rather than lost.
      this.intendedVolume = clamp01(volume);
      this.intendedFade = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;

      const el = this.el;
      if (el === null || this.disposed || this.failed) return;

      // Only one ramp at a time. A new one replaces any in-flight ramp.
      this.cancelRamp();

      const target = this.intendedVolume;
      const durationMs = this.intendedFade * 1000;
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

  /**
   * Returns the track to its beginning. Part of the replay reset: without it a
   * second run opens on whatever bar of the music the first run happened to end
   * on, which for a piece that builds toward the finale is the wrong half.
   */
  seekToStart(): void {
    try {
      if (this.el !== null) this.el.currentTime = 0;
    } catch {
      // Some browsers reject seeking before metadata loads. Ignore.
    }
  }

  /**
   * Everything that decides whether a sound is coming out, in one object.
   *
   * Audio failures are quiet by design here — every call is wrapped, every
   * rejection swallowed, because nothing about the story may depend on sound.
   * That is correct and it also makes a silent track impossible to diagnose
   * from the outside, which has already cost two rounds of guessing. This is
   * the window into it; `Experience` exposes it as `window.__audio()` in
   * development only.
   */
  describe(): Record<string, unknown> {
    const el = this.el;
    return {
      hasElement: el !== null,
      failed: this.failed,
      disposed: this.disposed,
      wantPlaying: this.wantPlaying,
      pageVisible: this.pageVisible,
      intendedMuted: this.intendedMuted,
      intendedVolume: this.intendedVolume,
      src: el?.currentSrc || this.src,
      // 0 NOTHING, 1 METADATA, 2 CURRENT, 3 FUTURE, 4 ENOUGH
      readyState: el?.readyState,
      // 0 EMPTY, 1 IDLE, 2 LOADING, 3 NO_SOURCE
      networkState: el?.networkState,
      paused: el?.paused,
      muted: el?.muted,
      volume: el?.volume,
      currentTime: el?.currentTime,
      duration: el?.duration,
      error: el?.error ? { code: el.error.code, message: el.error.message } : null,
    };
  }

  /**
   * Undoes `dispose`, so the controller can be used again.
   *
   * This exists for React StrictMode, which in development mounts, immediately
   * simulates an unmount, and mounts again, to surface effects that are not
   * cleanup-safe. The cleanup here disposes the controller — correctly — but
   * the controller itself is held in a `useMemo` with no dependencies, so the
   * same instance survives into the second mount already disposed. Every later
   * `prefetch` and `unlock` then returned at the `disposed` guard, no element
   * was ever created, and the card was silent on every device in development
   * while being perfectly fine in a production build.
   *
   * The alternative fixes were worse. Dropping the `disposed` guard would let
   * a genuinely unmounted controller resurrect itself and play over whatever
   * replaced the experience. Not disposing at all would leak the element and
   * its listeners. Pairing an explicit revive with the dispose keeps both
   * properties: terminal on a real unmount, recoverable on a remount.
   *
   * Called from the same effect that registers the disposal, which is declared
   * before the effect that prefetches, so ordering does the rest.
   */
  revive(): void {
    if (!this.disposed) return;
    this.disposed = false;
    this.failed = false;
    this.fetched = false;
    this.wantPlaying = false;
    this.setAvailable(true);
  }

  dispose(): void {
    try {
      this.disposed = true;
      this.setAvailable(false);
      this.watchers.clear();
      this.wantPlaying = false;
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

  /**
   * Brings a freshly created element up to the intent recorded so far.
   *
   * Without this, an element born `muted` with `volume = 0` keeps those values
   * until something happens to set them again — and for volume nothing ever
   * did, because the only writer was a React effect keyed on the scene, which
   * had already fired while `el` was still null.
   */
  private applyIntent(el: HTMLAudioElement): void {
    el.muted = this.intendedMuted;
    if (this.intendedVolume > 0) {
      // Jump straight to the intended level rather than fading: the fade
      // belongs to the cue that set it, and that cue's time has already passed.
      this.writeVolume(el, this.intendedVolume);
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
      // Readiness is not what the control is gated on any more; this listener
      // only corrects the flag if an earlier error has since been recovered
      // from, which in practice means a retried load.
      if (!this.failed && !this.disposed) this.setAvailable(true);
    });
    this.listen(el, 'error', () => {
      // Missing file or decode failure. Permanent, and not a story event.
      this.failed = true;
      this.setAvailable(false);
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
