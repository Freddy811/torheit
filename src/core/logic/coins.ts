/**
 * Coins (#35, GDD "Meta-Progression und Ökonomie"): the only currency, shared
 * by all modes. A won level pays a base amount that grows with the level, times
 * the multiplier the mode grants (in the runner the bonus stairs), plus the
 * coin bonus from the shop.
 *
 * Pure logic: no DOM, no Three.js.
 */

export interface CoinRules {
  /** Base amount of the first level. */
  readonly first: number;
  /** How much more every further level pays. */
  readonly perLevel: number;
}

/**
 * Multiples of 10, so that a coin bonus in steps of 10 % is always worth
 * something and nothing has to be rounded.
 */
export const COIN_RULES: CoinRules = { first: 50, perLevel: 10 };

/** What `level` (0-based) pays before multiplier and bonus. */
export function baseCoins(level: number, rules: CoinRules = COIN_RULES): number {
  return rules.first + rules.perLevel * level;
}

/**
 * Coins for winning `level` (0-based); always a whole number.
 * `bonusPercent`: the coin bonus, 10 for +10 %. In percent, because
 * 1 + 0.1 + … would not stay exact.
 */
export function levelCoins(level: number, multiplier: number, bonusPercent = 0, rules: CoinRules = COIN_RULES): number {
  return Math.round((baseCoins(level, rules) * multiplier * (100 + bonusPercent)) / 100);
}
