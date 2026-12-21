/**
 * Movement back and forth that depends on the time alone: nothing is added up
 * step by step, so it is the same at any frame rate and the view can ask for
 * any moment. Used by obstacles (obstacles.ts) and gliding gates
 * (gate-pairs.ts).
 *
 * Pure logic: no DOM, no Three.js.
 */

export interface Swing {
  /** Seconds to go there and back. */
  readonly period: number;
  /** Share of the period by which it is ahead at time 0. */
  readonly phase: number;
}

/** Where in its cycle a swing is at `time`, in [0, 1). */
export function swingCycle({ period, phase }: Swing, time: number): number {
  const c = time / period + phase;
  return c - Math.floor(c);
}

/**
 * How far it is from its centre at `time`, within ±`amplitude`: 0 at the start
 * of the cycle, then to the positive side first. Slows down towards both ends.
 */
export function swingShift(amplitude: number, swing: Swing, time: number): number {
  return amplitude === 0 ? 0 : amplitude * Math.sin(2 * Math.PI * swingCycle(swing, time));
}
