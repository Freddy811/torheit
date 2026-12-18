/**
 * Timing of a short camera sweep (GDD "Steuerung und Kamera": in the finale
 * the camera briefly swings to the side onto the boss and shows its HP).
 *
 * A sweep blends the camera from its normal pose to a target pose and back:
 * ease in, hold, ease out. `sweepWeight` gives the blend weight (0 = normal
 * pose, 1 = target pose) for a moment of the sweep; `CameraSweep` keeps the
 * clock. Pure logic: the camera rig (render/camera-rig.ts) applies it.
 */

export interface SweepTiming {
  /** Seconds to swing over to the target pose. */
  readonly in: number;
  /** Seconds to stay there. */
  readonly hold: number;
  /** Seconds to swing back. */
  readonly out: number;
}

/** The finale sweep: over, a look at the boss, back. */
export const FINALE_SWEEP: SweepTiming = { in: 0.7, hold: 1.1, out: 0.8 };

/** Total length of a sweep in seconds. */
export function sweepDuration(timing: SweepTiming): number {
  return timing.in + timing.hold + timing.out;
}

/** Smooth 0 → 1 for t in [0, 1] (zero slope at both ends), clamped outside. */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Blend weight `t` seconds into a sweep: 0 before it starts, rising smoothly
 * to 1, holding, falling smoothly back to 0, and 0 once it is over.
 */
export function sweepWeight(t: number, timing: SweepTiming): number {
  if (!(t > 0)) return 0;
  if (t < timing.in) return smoothstep(t / timing.in);
  const back = t - timing.in - timing.hold;
  if (back <= 0) return 1;
  if (back >= timing.out) return 0;
  return 1 - smoothstep(back / timing.out);
}

/** The clock of one sweep at a time. */
export class CameraSweep {
  /** Seconds since the sweep started; Infinity while none runs. */
  private t = Infinity;

  constructor(private readonly timing: SweepTiming = FINALE_SWEEP) {}

  /** Starts the sweep from the beginning (restarts a running one). */
  start(): void {
    this.t = 0;
  }

  /** Stops a running sweep at once (e.g. on a level change). */
  cancel(): void {
    this.t = Infinity;
  }

  /** True while a sweep runs. */
  get active(): boolean {
    return this.t < sweepDuration(this.timing);
  }

  /** Advances the clock (dt 0 while paused) and returns the blend weight. */
  step(dt: number): number {
    if (dt > 0 && this.t !== Infinity) this.t += dt;
    if (!this.active) this.t = Infinity;
    return this.t === Infinity ? 0 : sweepWeight(this.t, this.timing);
  }
}
