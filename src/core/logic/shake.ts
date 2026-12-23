/**
 * A short shake of the camera (#42): a few quick, fading swings when something
 * hits hard. Throttled, so it never becomes a steady tremble. Pure logic:
 * whoever owns the camera applies `x` and `y`.
 */

/** Seconds a shake takes to fade out. */
export const SHAKE_TIME = 0.35;
/** The next one starts at the earliest this many seconds after the last one did, unless it is stronger. */
export const SHAKE_PAUSE = 0.8;
/** Swings per second. */
const FREQUENCY = 10;
/** It swings less to the side, and in another rhythm. */
const SIDE = 0.4;
const SIDE_FREQUENCY = 7;

export interface Shake {
  /** Seconds since it started. */
  since: number;
  strength: number;
  /** The camera's offset now, at most `strength` each way. */
  x: number;
  y: number;
}

export function createShake(): Shake {
  return { since: Infinity, strength: 0, x: 0, y: 0 };
}

export function resetShake(shake: Shake): void {
  Object.assign(shake, createShake());
}

/** Something hit with `strength` (0 … 1). False if it comes too soon after the last shake. */
export function startShake(shake: Shake, strength: number): boolean {
  if (!(strength > 0) || (shake.since < SHAKE_PAUSE && strength <= shake.strength)) return false;
  shake.since = 0;
  shake.strength = strength;
  return true;
}

/** Call every frame (dt 0 while paused). */
export function stepShake(shake: Shake, dt: number): void {
  shake.since += dt;
  const left = Math.max(0, 1 - shake.since / SHAKE_TIME);
  if (left === 0) {
    shake.x = shake.y = 0;
    return;
  }
  const size = shake.strength * left * left;
  const angle = 2 * Math.PI * shake.since;
  shake.x = SIDE * size * Math.sin(SIDE_FREQUENCY * angle);
  shake.y = -size * Math.sin(FREQUENCY * angle);
}
