import { createRandom } from './random.ts';

/**
 * Now and then one soldier trips while the army runs and catches himself again
 * (#121). Pure looks without DOM or Three.js: when it happens, to which figure,
 * and the curve of its movement; render/army-view.ts draws it.
 *
 * The clock belongs to the army, not to its figures, so the size of the army
 * makes no difference. There is only ever one stumble, and nothing is
 * allocated per frame.
 *
 * Unlike figures that were hit (falling.ts) he never lies down, keeps his
 * place and is back upright at the end.
 */

/** Seconds one stumble takes. */
export const STUMBLE_TIME = 1.1;

/** Shortest and longest time of running between the starts of two stumbles, in seconds. Longer than `STUMBLE_TIME`. */
export type StumblePause = readonly [min: number, max: number];
export const STUMBLE_PAUSE: StumblePause = [3, 6];
/** For trying it out (`?stumble`). */
export const STUMBLE_PAUSE_OFTEN: StumblePause = [1.5, 2.5];

/** A figure this close behind another, sideways and along the track, hides it from the camera. */
const HIDES_X = 0.3;
const HIDES_Z = 1.1;

/** Share of the time until he is bent over the furthest. */
const TRIP = 0.22;
/** Bent forwards and tipped sideways at most this far, radians. */
const LEAN = 0.95;
const ROLL = 0.75;
/** Way to the front, to the side and up on his hasty steps. */
const LURCH = 0.2;
const STAGGER = 0.28;
const HOP = 0.3;
/** Then he drops behind this far and catches up again: also in a big army he is seen on his own (#183). */
const LAG = 0.8;

/** What the stumble adds to a running figure. */
export interface StumblePose {
  x: number;
  y: number;
  /** Negative: forwards, positive: he has dropped behind. */
  z: number;
  /** Forwards, radians. */
  lean: number;
  /** Sideways around z, radians. */
  roll: number;
  /** Share of the usual bobbing that is left. */
  bob: number;
}

export function createStumblePose(): StumblePose {
  return { x: 0, y: 0, z: 0, lean: 0, roll: 0, bob: 1 };
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Stumble {
  /** Index of the figure that is stumbling, −1: nobody. Whoever reorders the figures has to keep it up to date. */
  figure = -1;

  private age = 0;
  private side = 1;
  private wait: number;
  private readonly random = createRandom(0x3c6ef372);
  /** Its own, so that the figures do not change when the next one stumbles. */
  private readonly randomFigure = createRandom(0x5be0cd19);

  constructor(private readonly pause: StumblePause = STUMBLE_PAUSE) {
    this.wait = this.nextWait();
  }

  /**
   * Advances the clock, which only runs while the army is `running`; a stumble
   * that has begun is always finished. `x`, `z`: positions of the `n` drawn
   * figures, the rear (and the camera behind it) at the largest z.
   */
  step(dt: number, running: boolean, x: Float32Array, z: Float32Array, n: number): void {
    if (this.figure >= 0) {
      this.age += dt;
      if (this.age >= STUMBLE_TIME) this.figure = -1;
    }
    if (!running || n === 0) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.age = -this.wait; // it began within this frame
    this.wait += this.nextWait();
    this.side = this.random() < 0.5 ? -1 : 1;
    this.figure = pickClear(x, z, n, this.randomFigure);
  }

  /** Writes how the stumbling figure differs from a running one into `out`. */
  pose(out: StumblePose): StumblePose {
    const u = Math.min(1, this.age / STUMBLE_TIME);
    const bent = u < TRIP ? smooth(u / TRIP) : 1 - smooth((u - TRIP) / (1 - TRIP));
    const swing = Math.sin(u * 2 * Math.PI); // one step to each side
    out.x = this.side * STAGGER * swing;
    out.y = HOP * Math.abs(swing);
    const behind = Math.max(0, (u - TRIP / 2) / (1 - TRIP / 2));
    out.z = LAG * Math.sin(Math.PI * smooth(behind)) - LURCH * bent;
    out.lean = LEAN * bent;
    out.roll = -this.side * ROLL * swing * (1 - u * 0.5);
    out.bob = 1 - bent;
    return out;
  }

  /** Ends the current stumble at once, for a new level. */
  cancel(): void {
    this.figure = -1;
  }

  private nextWait(): number {
    const [min, max] = this.pause;
    return min + this.random() * (max - min);
  }
}

/**
 * A random figure with nobody between it and the camera, so the stumble is
 * seen even in a full army. There always is one: the rearmost.
 */
function pickClear(x: Float32Array, z: Float32Array, n: number, random: () => number): number {
  let picked = 0;
  let clear = 0;
  for (let k = 0; k < n; k++) {
    // The m-th one found replaces the pick with a chance of 1/m: all are equally likely, without a list.
    if (isClear(x, z, n, k) && random() * ++clear < 1) picked = k;
  }
  return picked;
}

function isClear(x: Float32Array, z: Float32Array, n: number, k: number): boolean {
  for (let i = 0; i < n; i++) {
    const behind = z[i]! - z[k]!;
    if (behind > 0 && behind < HIDES_Z && Math.abs(x[i]! - x[k]!) < HIDES_X) return false;
  }
  return true;
}
