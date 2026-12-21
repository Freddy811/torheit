/**
 * HP and damage. With the damage upgrade (#36) damage is no longer a whole
 * number, and ten hits of 1.2 leave a tiny rest of 12 HP. These two keep such
 * a rest from costing another shot. Whole numbers come out exactly as without.
 *
 * Pure logic: no DOM, no Three.js.
 */

const EPSILON = 1e-9;

/** Hits of `damage` each it takes to bring `hp` to 0. */
export function hitsToDestroy(hp: number, damage: number): number {
  return Math.ceil(hp / damage - EPSILON);
}

/** What `damage` leaves of `hp`, never below 0. */
export function hpLeft(hp: number, damage: number): number {
  const left = hp - damage;
  return left > EPSILON ? left : 0;
}
