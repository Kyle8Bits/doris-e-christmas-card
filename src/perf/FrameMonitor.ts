/**
 * Rolling frame-time statistics, used to decide whether to drop a quality tier.
 *
 * Median, not mean. A mean is dragged around by exactly the frames that should
 * be ignored: the shader link on the first render of a material, the garbage
 * collection after a scene change, the one 300 ms stall when the browser
 * decides to reflow. Those are real problems but they are not "this device
 * cannot sustain this tier", and reacting to them by permanently lowering
 * quality would make a single hiccup cost the recipient the rest of the card.
 *
 * The median over 90 frames (about 1.5 s at 60 Hz) answers the question that
 * actually matters: what is this device's steady state.
 *
 * Allocation-free in the sample path, and the sort scratch is reused, because
 * this runs inside the frame loop whose cost it is measuring.
 */
export class FrameMonitor {
  private readonly samples: Float32Array;
  private readonly scratch: Float32Array;
  private readonly size: number;
  private next = 0;
  private filled = 0;

  constructor(size = 90) {
    this.size = Math.max(3, size);
    this.samples = new Float32Array(this.size);
    this.scratch = new Float32Array(this.size);
  }

  /** Record one frame. `dt` is seconds, as R3F supplies it. */
  sample(dt: number): void {
    // A hidden tab, a tab restore, or a breakpoint produces a delta of seconds.
    // Those frames say nothing about rendering cost, so they are dropped rather
    // than clamped: clamping them to a plausible value would quietly poison the
    // median with frames that were never rendered.
    if (!(dt > 0) || dt > 0.5) return;
    this.samples[this.next] = dt * 1000;
    this.next = (this.next + 1) % this.size;
    if (this.filled < this.size) this.filled += 1;
  }

  /** True once there are enough samples for the median to mean anything. */
  get ready(): boolean {
    return this.filled >= this.size;
  }

  /** Median frame time in milliseconds, or null until the window is full. */
  medianMs(): number | null {
    if (!this.ready) return null;
    const n = this.filled;
    for (let i = 0; i < n; i++) this.scratch[i] = this.samples[i];
    const view = this.scratch.subarray(0, n);
    view.sort();
    const mid = n >> 1;
    return n % 2 === 1 ? view[mid] : (view[mid - 1] + view[mid]) / 2;
  }

  /** Median frames per second, or null until the window is full. */
  medianFps(): number | null {
    const ms = this.medianMs();
    return ms === null || ms <= 0 ? null : 1000 / ms;
  }

  /**
   * The 1% low, in FPS: the worst frame in the window, or null until full.
   *
   * Reported rather than acted on. Slow camera moves are the least forgiving
   * content for a dropped frame — fast motion masks a hitch, a five-second
   * drift exposes it — so this is the number that correlates with how the card
   * actually feels, and it is what the device measurement reports want.
   */
  worstFps(): number | null {
    if (!this.ready) return null;
    let worst = 0;
    for (let i = 0; i < this.filled; i++) {
      if (this.samples[i] > worst) worst = this.samples[i];
    }
    return worst > 0 ? 1000 / worst : null;
  }

  /** Discard every sample. Called after a tier change, so the new tier is
   *  judged on its own frames rather than on the ones that condemned the old. */
  reset(): void {
    this.next = 0;
    this.filled = 0;
    this.samples.fill(0);
  }
}
