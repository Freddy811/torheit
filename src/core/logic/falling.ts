import { createRandom } from './random.ts';

/**
 * Figures that were hit (#111): knocked off their feet, they fly a short way,
 * land on their back, lie there for a moment and shrink away. Those that ran
 * into an abyss (#32) tip over its edge and drop out of sight instead, those
 * under a hammer lie flat where they stood. Pure curves of time without DOM or Three.js; render/falling-view.ts draws them.
 *
 * A fixed pool in typed arrays: nothing is allocated per frame, and when it is
 * full, further figures just vanish.
 *
 * Scene coordinates: y up, the army runs towards −z.
 */

/** Figures that can be falling at the same time, of both sides together. */
export const FALL_POOL_SIZE = 400;

/** Height of a figure's middle, around which it turns: standing and lying. */
export const STAND_Y = 0.45;
export const LIE_Y = 0.15;

const GRAVITY = 14;
/** The way over the ground slows down at this rate (1/s). */
const DRAG = 3;
/** Seconds on the ground before shrinking, and seconds of shrinking. */
const LIE_TIME = 0.08;
const SHRINK_TIME = 0.16;
/** Speeds at the start: upwards, away from the enemy and sideways (± half of it). */
const UP = [2.2, 4.4] as const;
const KICK = [2, 5.5] as const;
const SIDE = 5;
/** One in so many turns a whole somersault on the way. */
const SOMERSAULT = 7;

/** A figure in an abyss is gone after falling this deep, and tips over this fast (radians/s). */
export const DROP_DEPTH = 2.2;
const DROP_TURN = 5;
/** Seconds until it is that deep. */
export const DROP_TIME = Math.sqrt((2 * DROP_DEPTH) / GRAVITY);
/** A figure under a hammer is down this fast and lies there until the hammer is up again. */
const CRUSH_TIME = 0.05;
const CRUSHED_TIME = 0.75;
/** It slides in from the edge of the hole within this time. */
const DROP_IN = 0.12;

/** How a figure falls. */
const KNOCKED = 0;
const DROPPED = 1;
const CRUSHED = 2;

export interface FallPose {
  /** Middle of the figure. */
  x: number;
  y: number;
  z: number;
  /** Horizontal unit vector the figure topples towards. */
  dirX: number;
  dirZ: number;
  /** How far it has toppled, radians: 0 upright, π/2 (or a whole turn more) on the ground. */
  angle: number;
  /** 1, shrinking to 0 at the end. */
  scale: number;
}

export function createFallPose(): FallPose {
  return { x: 0, y: 0, z: 0, dirX: 0, dirZ: 1, angle: 0, scale: 1 };
}

/** Seconds until a figure thrown up with speed `up` lies on the ground. */
export function landTime(up: number): number {
  return (up + Math.sqrt(up * up + 2 * GRAVITY * (STAND_Y - LIE_Y))) / GRAVITY;
}

/** Longest time a figure is seen falling. */
export const MAX_FALL_TIME = landTime(UP[1]) + LIE_TIME + SHRINK_TIME;

export class FallingFigures {
  /** Figures falling now, packed into [0, active). */
  active = 0;

  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly kickX: Float32Array;
  private readonly kickZ: Float32Array;
  private readonly up: Float32Array;
  /** Speed along z it had when it was hit. */
  private readonly carry: Float32Array;
  private readonly turn: Float32Array;
  /** How far it already leaned, the other way, and how much lower its middle was. */
  private readonly leaned: Float32Array;
  private readonly dip: Float32Array;
  private readonly age: Float32Array;
  private readonly sides: Uint8Array;
  /** KNOCKED, DROPPED (`kickX` is then its way into the hole, `kickZ` the hole's far wall) or CRUSHED. */
  private readonly how: Uint8Array;
  private readonly random = createRandom(0x1f123bb5);

  /** `edge`: no figure flies further sideways than ±edge, so it stays on the bridge. */
  constructor(
    readonly edge = Infinity,
    readonly capacity = FALL_POOL_SIZE,
  ) {
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.kickX = new Float32Array(capacity);
    this.kickZ = new Float32Array(capacity);
    this.up = new Float32Array(capacity);
    this.carry = new Float32Array(capacity);
    this.turn = new Float32Array(capacity);
    this.leaned = new Float32Array(capacity);
    this.dip = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.sides = new Uint8Array(capacity);
    this.how = new Uint8Array(capacity);
  }

  /**
   * A figure standing at (x, z) was hit. `away`: direction along z it is
   * knocked to (+1 or −1), `speed`: how fast it was moving along z. `side` is
   * kept for the view (its colour). Returns false if the pool is full.
   *
   * One that was not upright (#121) passes the height `y` of its middle and
   * the horizontal part (upX, upZ) of its own up direction. It topples from
   * there, back over its feet.
   */
  add(x: number, z: number, away: 1 | -1, speed: number, side: number, y = STAND_Y, upX = 0, upZ = 0): boolean {
    if (this.active === this.capacity) return false;
    const { random } = this;
    const i = this.active++;
    this.x[i] = x;
    this.z[i] = z;
    this.kickX[i] = (random() - 0.5) * SIDE;
    this.kickZ[i] = away * (KICK[0] + random() * (KICK[1] - KICK[0]));
    this.up[i] = UP[0] + random() * (UP[1] - UP[0]);
    this.carry[i] = speed;
    this.turn[i] = Math.PI / 2 + (random() * SOMERSAULT < 1 ? Math.PI * 2 : 0);
    const tilt = Math.hypot(upX, upZ);
    if (tilt > 0) {
      const kick = Math.hypot(this.kickX[i]!, this.kickZ[i]!);
      this.kickX[i] = (-upX / tilt) * kick;
      this.kickZ[i] = (-upZ / tilt) * kick;
    }
    this.leaned[i] = Math.asin(Math.min(1, tilt));
    this.dip[i] = STAND_Y - y;
    this.age[i] = 0;
    this.sides[i] = side;
    this.how[i] = KNOCKED;
    return true;
  }

  /**
   * A figure at (x, z) ran into a hole: it slides over to `inX` and falls,
   * still moving with `speed` along z (< 0), but not past `farZ`.
   */
  drop(x: number, z: number, speed: number, side: number, inX: number, farZ: number): boolean {
    if (this.active === this.capacity) return false;
    const i = this.active++;
    this.x[i] = x;
    this.z[i] = z;
    this.kickX[i] = inX - x;
    this.kickZ[i] = Math.min(z, farZ);
    this.up[i] = 0;
    this.carry[i] = speed;
    this.turn[i] = 0.7 + 0.6 * this.random();
    this.leaned[i] = this.dip[i] = this.age[i] = 0;
    this.sides[i] = side;
    this.how[i] = DROPPED;
    return true;
  }

  /** A figure standing at (x, z) is crushed by a hammer: flat at once, it stays where it is. */
  crush(x: number, z: number, side: number): boolean {
    if (!this.add(x, z, 1, 0, side)) return false;
    this.how[this.active - 1] = CRUSHED;
    return true;
  }

  side(i: number): number {
    return this.sides[i]!;
  }

  /** Advances all figures and drops those that are gone. */
  step(dt: number): void {
    let i = 0;
    while (i < this.active) {
      this.age[i]! += dt;
      if (this.age[i]! < this.lifeTime(i)) i++;
      else this.remove(i); // slot i now holds the former last one
    }
  }

  /** Writes how figure `i` looks now into `out`. */
  pose(i: number, out: FallPose): FallPose {
    if (this.how[i] === DROPPED) return this.dropPose(i, out);
    if (this.how[i] === CRUSHED) return this.crushedPose(i, out);
    const up = this.up[i]!;
    const land = landTime(up);
    const age = this.age[i]!;
    const t = Math.min(age, land);
    const way = (1 - Math.exp(-DRAG * t)) / DRAG;
    const kickX = this.kickX[i]!;
    const kickZ = this.kickZ[i]!;
    const length = Math.hypot(kickX, kickZ);
    out.x = Math.max(-this.edge, Math.min(this.edge, this.x[i]! + kickX * way));
    const k = 1 - t / land;
    out.y = Math.max(LIE_Y, STAND_Y - this.dip[i]! * k + up * t - (GRAVITY / 2) * t * t);
    out.z = this.z[i]! + (kickZ + this.carry[i]!) * way;
    out.dirX = kickX / length;
    out.dirZ = kickZ / length;
    out.angle = this.turn[i]! * (1 - k * k) - this.leaned[i]! * k * k; // knocked over at once, then slower
    out.scale = 1 - Math.min(1, Math.max(0, (age - land - LIE_TIME) / SHRINK_TIME));
    return out;
  }

  /** Seconds figure `i` is seen. */
  private lifeTime(i: number): number {
    if (this.how[i] === DROPPED) return DROP_TIME;
    if (this.how[i] === CRUSHED) return CRUSHED_TIME;
    return landTime(this.up[i]!) + LIE_TIME + SHRINK_TIME;
  }

  private crushedPose(i: number, out: FallPose): FallPose {
    const t = this.age[i]!;
    const down = Math.min(1, t / CRUSH_TIME);
    const length = Math.hypot(this.kickX[i]!, this.kickZ[i]!);
    out.x = this.x[i]!;
    out.y = STAND_Y + (LIE_Y - STAND_Y) * down;
    out.z = this.z[i]!;
    out.dirX = this.kickX[i]! / length;
    out.dirZ = this.kickZ[i]! / length;
    out.angle = (Math.PI / 2) * down;
    out.scale = Math.min(1, (CRUSHED_TIME - t) / SHRINK_TIME);
    return out;
  }

  private dropPose(i: number, out: FallPose): FallPose {
    const t = this.age[i]!;
    out.x = this.x[i]! + this.kickX[i]! * Math.min(1, t / DROP_IN);
    out.y = STAND_Y - (GRAVITY / 2) * t * t;
    out.z = Math.max(this.kickZ[i]!, this.z[i]! + (this.carry[i]! * (1 - Math.exp(-DRAG * t))) / DRAG);
    out.dirX = 0;
    out.dirZ = -1; // headfirst, the way it ran
    out.angle = this.turn[i]! * DROP_TURN * t;
    out.scale = 1;
    return out;
  }

  clear(): void {
    this.active = 0;
  }

  private remove(i: number): void {
    const last = --this.active;
    this.x[i] = this.x[last]!;
    this.z[i] = this.z[last]!;
    this.kickX[i] = this.kickX[last]!;
    this.kickZ[i] = this.kickZ[last]!;
    this.up[i] = this.up[last]!;
    this.carry[i] = this.carry[last]!;
    this.turn[i] = this.turn[last]!;
    this.leaned[i] = this.leaned[last]!;
    this.dip[i] = this.dip[last]!;
    this.age[i] = this.age[last]!;
    this.sides[i] = this.sides[last]!;
    this.how[i] = this.how[last]!;
  }
}
