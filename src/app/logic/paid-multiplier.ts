/**
 * The best coin multiplier reached per level (#160). Replaying a level pays
 * only what it brings beyond that, so easy levels cannot be farmed for coins.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { StarCounts } from './stars.ts';

/** Best multiplier per level (0-based index as key). */
export type MultiplierCounts = Readonly<Record<string, number>>;

/**
 * Saves from before #160 know only the stars. This is the least multiplier a
 * victory with 0, 1, 2 or 3 stars had at that time, so nobody loses coins.
 */
const LEAST_BEFORE_160: readonly number[] = [0, 1, 4, 5];

/** The multiplier `level` has already paid for, 0 if it was never won. */
export function paidMultiplier(multipliers: MultiplierCounts, stars: StarCounts, level: number): number {
  return multipliers[level] ?? LEAST_BEFORE_160[stars[level] ?? 0] ?? 0;
}
