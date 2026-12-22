/**
 * The army as data (GDD "Viele Einheiten flüssig halten").
 *
 * Internally the army is just a number plus a position; the figures are pure
 * presentation. Pure logic: no DOM, no Three.js.
 *
 * Coordinates are shared by every track module:
 * - `distance` runs forward along the track (grows while the army runs),
 *   the same axis as `GatePair.distance`, `Crate.z` and `EnemyGroup.z`.
 * - `x` is the lateral position of the army centre; negative is left,
 *   positive is right (same convention as `steering.ts`).
 */

import { formationFor } from './formation.ts';
import type { Vehicle } from './vehicles.ts';

export interface Army {
  /** Size of the army: soldiers alive plus what the vehicles count for. Non-negative integer. */
  count: number;
  /** Forward position of the army centre. */
  distance: number;
  /** Lateral position of the army centre. */
  x: number;
  /** Tanks and helicopters, already part of `count` (vehicles.ts). */
  readonly vehicles: Vehicle[];
}

export function createArmy(count: number, distance = 0, x = 0): Army {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`army count must be a non-negative integer, got ${count}`);
  }
  return { count, distance, x, vehicles: [] };
}

/**
 * Lateral width the army takes up on the track, matching the drawn formation
 * (`formation.ts`) with neighbours `spacing` apart and at most
 * `maxHalfWidth` to each side. Never smaller than `spacing`, so even a
 * single soldier has a body.
 */
export function armyWidth(count: number, spacing: number, maxHalfWidth = Infinity): number {
  return Math.max(spacing, 2 * formationFor(spacing, maxHalfWidth).halfWidth(count));
}

/**
 * Forward extent of the army (front to back), matching the drawn formation
 * like `armyWidth`. A formation bounded in width grows longer instead.
 */
export function armyDepth(count: number, spacing: number, maxHalfWidth = Infinity): number {
  return Math.max(spacing, 2 * formationFor(spacing, maxHalfWidth).halfLength(count));
}
