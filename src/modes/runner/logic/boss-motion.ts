/**
 * How the boss moves in the finale (GDD "Finale und Bosse"): before each
 * strike it rears back, at the strike it slams forward onto the bridge and
 * then straightens up again; once beaten it topples backwards and to the side, faster and
 * faster until it hits the bridge.
 *
 * Pure curves of time, so the timing is tested; render/boss-view.ts applies
 * them to the model. The strike's moment comes from the logic
 * (`Finale.nextStrikeIn`), so the slam lands on the frame the soldiers fall.
 */

/** Seconds of rearing back before a strike (at most, see `windupTime`). */
export const WINDUP = 0.5;
/** Seconds the slam takes from its start to the bridge. */
export const SLAM = 0.1;
/** Seconds to straighten up after the slam. */
export const RECOVER = 0.5;
/**
 * Seconds of game time the boss takes to topple once beaten. Short, because
 * nearly all of it is seen in slow motion (#183): it hits the bridge as the
 * game gets back to full speed.
 */
export const FALL_TIME = 0.4;
/** Share of the fall that comes from the last hit, at an even speed; the rest is its weight. */
const KNOCK = 0.75;

/** Lean angles in radians: back (negative) before a strike, forward in the slam. */
export const LEAN_BACK = -0.32;
export const LEAN_SLAM = 0.38;
export const LEAN_FALLEN = -1.45;
/** To the side in the fall, radians: the camera looks from the front, where leaning back alone hardly shows. */
export const ROLL_FALLEN = 0.45;

export interface BossPose {
  /** Lean around the feet, radians; positive = towards the army. */
  lean: number;
  /** Sideways around the feet, radians. */
  roll: number;
  /** Squash: > 0 flattens the model (y × (1 − squash), x/z × (1 + squash / 2)). */
  squash: number;
  /** Vertical offset in world units (sinks when fallen). */
  lift: number;
}

/** Wind-up time for a strike interval: never more than 40 % of the interval. */
export function windupTime(strikeInterval: number): number {
  return Math.max(0, Math.min(WINDUP, strikeInterval * 0.4));
}

const ease = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/**
 * Pose of a boss still fighting.
 * - `untilStrike`: seconds until its next strike (Infinity: none coming,
 *   e.g. before the fight or after it).
 * - `sinceStrike`: seconds since its last strike (Infinity: none yet).
 * - `windup`: from `windupTime`.
 */
export function fightPose(untilStrike: number, sinceStrike: number, windup: number, out: BossPose): BossPose {
  out.lean = 0;
  out.roll = 0;
  out.squash = 0;
  out.lift = 0;
  if (sinceStrike >= 0 && sinceStrike < SLAM + RECOVER) {
    if (sinceStrike < SLAM) {
      // The slam itself: from leaning back to forward, fast.
      out.lean = LEAN_BACK + (LEAN_SLAM - LEAN_BACK) * ease(sinceStrike / SLAM);
      out.squash = 0.12 * ease(sinceStrike / SLAM);
    } else {
      const k = 1 - ease((sinceStrike - SLAM) / RECOVER);
      out.lean = LEAN_SLAM * k;
      out.squash = 0.12 * k;
    }
    return out;
  }
  if (windup > 0 && untilStrike >= 0 && untilStrike < windup) {
    const k = ease(1 - untilStrike / windup);
    out.lean = LEAN_BACK * k;
    out.lift = 0.15 * k;
  }
  return out;
}

/** Pose `t` seconds after the boss was beaten on screen; it stays down after `FALL_TIME`. */
export function fallPose(t: number, out: BossPose): BossPose {
  const u = Math.min(1, Math.max(0, t / FALL_TIME));
  const k = KNOCK * u + (1 - KNOCK) * u * u;
  out.lean = LEAN_FALLEN * k;
  out.roll = ROLL_FALLEN * k;
  out.squash = 0;
  out.lift = -0.6 * k;
  return out;
}
