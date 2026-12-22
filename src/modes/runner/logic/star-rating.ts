/**
 * How many stars a victory is worth (#49), by the army left. The measure is
 * the level's `bestArmy`, as for the bonus stairs (stairs.ts): what is left on
 * the best gate route without upgrades. So upgrades make three stars easier.
 *
 * Three stars ask for more than the top of the stairs (80 %), but forgive a
 * few soldiers lost on the best route.
 *
 * Pure logic: no DOM, no Three.js.
 */

/** Percent of the best army needed for 1, 2 and 3 stars. Every victory gives the first. */
export const STAR_PERCENTS: readonly number[] = [0, 50, 90];

/** Stars for a victory with `armyLeft`. Levels without a `bestArmy` (the test levels) have no measure: there it is always 1. */
export function starsFor(armyLeft: number, bestArmy: number | undefined): number {
  if (bestArmy === undefined) return 1;
  return STAR_PERCENTS.filter((percent) => armyLeft * 100 >= bestArmy * percent).length;
}
