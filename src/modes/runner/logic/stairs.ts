/**
 * The bonus stairs (#33, GDD "Core Loop und Level-Ablauf"): after a victory
 * the army left climbs up to five steps, and the step it reaches multiplies
 * the coins (#35).
 *
 * How much army a step needs is a share of the level's `bestArmy`: what is
 * left on the best gate route, found by the level checker. Fixed numbers would
 * be far harder in one level than in another. The shares double from step to
 * step, because a wrong gate costs a factor of the army, not a fixed number.
 * The measure never grows with the start army, so upgrades make ×5 easier.
 *
 * Pure logic: no DOM, no Three.js.
 */

export interface StairStep {
  /** Coins are multiplied by this on the step. */
  readonly multiplier: number;
  /** Army needed, in percent of the level's best army. Whole numbers, so that nothing hangs on rounding. */
  readonly percent: number;
}

/** From the bottom up. Every victory reaches the first step. */
export const STAIRS: readonly StairStep[] = [
  { multiplier: 1, percent: 0 },
  { multiplier: 2, percent: 10 },
  { multiplier: 3, percent: 20 },
  { multiplier: 4, percent: 40 },
  { multiplier: 5, percent: 80 },
];

/** Soldiers that have to be left to reach `step` in a level with this `bestArmy`. */
export function soldiersNeeded(step: StairStep, bestArmy: number): number {
  return Math.ceil((bestArmy * step.percent) / 100);
}

/**
 * The highest step an army of `armyLeft` reaches. Levels without a
 * `bestArmy` (the test levels) have no measure: there it is always the first.
 */
export function reachedStep(armyLeft: number, bestArmy: number | undefined, stairs: readonly StairStep[] = STAIRS): StairStep {
  let reached = stairs[0]!;
  if (bestArmy === undefined) return reached;
  for (const step of stairs) if (armyLeft >= soldiersNeeded(step, bestArmy)) reached = step;
  return reached;
}
