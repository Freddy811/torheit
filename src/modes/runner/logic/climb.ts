/**
 * The climb up the bonus stairs (#34): where the army is, how many still climb
 * and which step they stand on at any moment. The rule which step an army
 * reaches is in stairs.ts, the drawing in render/stairs-view.ts.
 *
 * Getting up to a step takes the soldiers it needs (`soldiersNeeded`): they
 * stay behind on the steps below, the others go on. The climb ends where the
 * rest is not enough for the next step.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { smoothstep } from './camera-sweep.ts';
import { STAIRS, reachedStep, soldiersNeeded, type StairStep } from './stairs.ts';

/** The stairs begin this far ahead of where the army fought the boss, in the finale zone at the end of the track. */
export const STAIRS_AHEAD = 10;
export const STEP_DEPTH = 4;
export const STEP_HEIGHT = 0.9;
/** The army climbs in this lane, so the multipliers stay visible beside it. */
export const LANE_X = 1.3;

/** Seconds from the start until the army stands on the first step, from step to step, and on the last one until the result. */
export const APPROACH_TIME = 0.9;
export const STEP_TIME = 0.5;
export const HOLD_TIME = 0.8;
/** Soldiers stay behind during this first share of the way to the next step. */
const LEAVE_SHARE = 0.4;
/** From this share of the way on most of the army is on the next step, and it lights up. */
const ENTER_SHARE = 0.65;
/** Seconds a step takes to rise from the bridge, and between one and the next. */
const RISE_TIME = 0.3;
const RISE_STAGGER = 0.07;
/** Figures get up a step over this distance before its edge. */
const RAMP = 0.5;

export interface Climb {
  readonly stairs: readonly StairStep[];
  /** Where the army starts and where the stairs begin, as distance along the track. */
  readonly fromX: number;
  readonly from: number;
  readonly base: number;
  /** Soldiers that arrive on each step, up to the one reached. */
  readonly counts: readonly number[];
  /** Seconds since the start, at most `climbDuration`. */
  t: number;
}

export interface ClimbPose {
  x: number;
  distance: number;
  /** Soldiers still climbing. */
  count: number;
  /** Index of the step most of the army is on, −1 before the first. */
  step: number;
  /** 0 → 1 on the way to the first step. */
  approach: number;
  /** Seconds since the army arrived at its final step, −1 before. */
  sinceReached: number;
}

export function createClimb(
  armyLeft: number,
  bestArmy: number | undefined,
  x: number,
  distance: number,
  stairs: readonly StairStep[] = STAIRS,
): Climb {
  const last = stairs.indexOf(reachedStep(armyLeft, bestArmy, stairs));
  // Somebody has to stand on the step, also when the army is just big enough.
  const counts = stairs.slice(0, last + 1).map((s) => Math.max(1, armyLeft - soldiersNeeded(s, bestArmy ?? 0)));
  return { stairs, fromX: x, from: distance, base: distance + STAIRS_AHEAD, counts, t: 0 };
}

export function createClimbPose(): ClimbPose {
  return { x: 0, distance: 0, count: 0, step: -1, approach: 0, sinceReached: -1 };
}

export function climbDuration(climb: Climb): number {
  return arrival(climb.counts.length - 1) + HOLD_TIME;
}

export function stepClimb(climb: Climb, dt: number): void {
  climb.t = Math.min(climbDuration(climb), climb.t + Math.max(0, dt));
}

export function climbDone(climb: Climb): boolean {
  return climb.t >= climbDuration(climb);
}

/** Seconds from the start until the army stands on step `i`. */
function arrival(i: number): number {
  return APPROACH_TIME + i * STEP_TIME;
}

/** Distance of the middle of step `i`. */
export function stepMiddle(climb: Climb, i: number): number {
  return climb.base + (i + 0.5) * STEP_DEPTH;
}

export function climbPose(climb: Climb, out: ClimbPose): ClimbPose {
  const { t, counts } = climb;
  const last = counts.length - 1;
  out.approach = smoothstep(t / APPROACH_TIME);
  out.x = climb.fromX + (LANE_X - climb.fromX) * out.approach;
  if (t < APPROACH_TIME) {
    out.distance = climb.from + (stepMiddle(climb, 0) - climb.from) * out.approach;
    out.count = counts[0]!;
    out.step = t < APPROACH_TIME * ENTER_SHARE ? -1 : 0;
    out.sinceReached = -1;
    return out;
  }
  // The epsilon keeps rounding from holding the army one step below for a frame.
  const step = Math.min(last, Math.floor((t - APPROACH_TIME) / STEP_TIME + 1e-9));
  out.step = step;
  out.distance = stepMiddle(climb, step);
  out.count = counts[step]!;
  out.sinceReached = step === last ? Math.max(0, t - arrival(last)) : -1;
  if (step < last) {
    const k = Math.max(0, (t - arrival(step)) / STEP_TIME);
    if (k >= ENTER_SHARE) out.step++;
    out.distance += STEP_DEPTH * smoothstep(k);
    out.count -= Math.floor((out.count - counts[step + 1]!) * Math.min(1, k / LEAVE_SHARE));
  }
  return out;
}

/** How far step `i` has risen from the bridge, 0 to 1. */
export function stepRise(climb: Climb, i: number): number {
  return smoothstep((climb.t - i * RISE_STAGGER) / RISE_TIME);
}

/** Height of the ground at `distance`: the bridge, the steps and a short ramp up to each. */
export function groundHeight(climb: Climb, distance: number): number {
  const s = (distance - climb.base) / STEP_DEPTH;
  const i = Math.floor(s); // step below the feet, −1 or less on the bridge
  const top = climb.stairs.length;
  if (i >= top - 1) return top * STEP_HEIGHT;
  if (i < -1) return 0;
  const up = smoothstep(1 - ((i + 1 - s) * STEP_DEPTH) / RAMP);
  return (i + 1 + up) * STEP_HEIGHT;
}
