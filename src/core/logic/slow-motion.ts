/**
 * Slow motion for one big moment (#42): the game clock runs slower for a
 * moment and then smoothly up to full speed again. Only the time handed to the
 * game shrinks. The logic still advances in steps of the same length, there
 * are just fewer of them per second, so nothing turns out differently.
 */

/** Speed of the game in slow motion. */
export const SLOW_SPEED = 0.2;
/** Real seconds it stays that slow, and then takes to get back to full speed. */
export const SLOW_HOLD = 1;
export const SLOW_BACK = 0.6;

export interface SlowMotion {
  /** Real seconds since it began, null before. */
  since: number | null;
}

export function createSlowMotion(): SlowMotion {
  return { since: null };
}

/** Begins it, once until `since` is null again. True if it began just now. */
export function startSlowMotion(slow: SlowMotion): boolean {
  if (slow.since !== null) return false;
  slow.since = 0;
  return true;
}

/** Turns `realDt` real seconds into game time. Splitting a frame changes nothing; 0 (pause) stays 0. */
export function stepSlowMotion(slow: SlowMotion, realDt: number): number {
  if (slow.since === null || slow.since >= SLOW_HOLD + SLOW_BACK) return realDt;
  const before = slow.since;
  slow.since += realDt;
  return gameTime(slow.since) - gameTime(before);
}

/** Game time played `t` real seconds after the beginning: the integral of the speed. */
function gameTime(t: number): number {
  const back = Math.max(0, t - SLOW_HOLD);
  const x = Math.min(1, back / SLOW_BACK);
  // Integral of smoothstep, and after that of 1.
  const gained = SLOW_BACK * (x ** 3 - x ** 4 / 2) + Math.max(0, back - SLOW_BACK);
  return SLOW_SPEED * t + (1 - SLOW_SPEED) * gained;
}
