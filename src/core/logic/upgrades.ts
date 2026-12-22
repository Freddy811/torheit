/**
 * Permanent upgrades (#36, GDD "Meta-Progression und Ökonomie"): bought with
 * coins, kept for good and shared by all modes. This file knows what there is,
 * what it costs and what it does; the game flow holds and saves the steps, the
 * mode applies the effects when it sets up a level.
 *
 * Steps come from the saved progress, so anything may be in there: ids of
 * another version count for nothing but are kept, and a step above the maximum
 * counts as the maximum.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { STARTING_WEAPON, WEAPON_IDS, type WeaponBoost, type WeaponId } from './weapons.ts';

export type UpgradeId = 'startArmy' | 'fireRate' | 'damage' | 'coinBonus' | 'startWeapon';

/** Steps bought per upgrade; an upgrade that is missing has not been bought. */
export type UpgradeSteps = Readonly<Record<string, number>>;

export interface Upgrade {
  /** Coins for the first step; every further one costs `priceGrowth` times as much. */
  readonly basePrice: number;
  /** Default `PRICE_GROWTH`. */
  readonly priceGrowth?: number;
  readonly maxStep: number;
  /** What one step adds: soldiers, percent, or places in the weapon table. */
  readonly perStep: number;
}

/** All upgrades, in the order of the GDD table. */
export const UPGRADE_IDS: readonly UpgradeId[] = ['startArmy', 'fireRate', 'damage', 'coinBonus', 'startWeapon'];

/**
 * One soldier or 5 % fire rate more let clearly more gate routes win, damage
 * hardly any at first. So the first two cost the most per step.
 */
export const UPGRADES: Readonly<Record<UpgradeId, Upgrade>> = {
  startArmy: { basePrice: 1000, maxStep: 20, perStep: 1 },
  fireRate: { basePrice: 1000, maxStep: 20, perStep: 5 },
  // A share of the weapon's own damage: +1 would double the pistol and do next to nothing for the rocket launcher.
  damage: { basePrice: 300, maxStep: 10, perStep: 10 },
  coinBonus: { basePrice: 300, maxStep: 10, perStep: 10 },
  // Every weapon wins far more than the one before (#154), so the price doubles.
  startWeapon: { basePrice: 2000, priceGrowth: 2, maxStep: WEAPON_IDS.length - 1, perStep: 1 },
};

export const PRICE_GROWTH = 1.3;

/** Prices are rounded to multiples of this, like the coins a level pays. */
const PRICE_UNIT = 10;

/** Steps of `id` that count: a whole number from 0 to its maximum. */
export function upgradeStep(steps: UpgradeSteps, id: UpgradeId): number {
  const step = Object.hasOwn(steps, id) ? steps[id]! : 0;
  return step > 0 ? Math.min(Math.floor(step), UPGRADES[id].maxStep) : 0;
}

/** Coins for the next step of `id`, or null if it is at its maximum. */
export function upgradePrice(steps: UpgradeSteps, id: UpgradeId): number | null {
  const { basePrice, priceGrowth = PRICE_GROWTH, maxStep } = UPGRADES[id];
  const step = upgradeStep(steps, id);
  if (step >= maxStep) return null;
  return Math.round((basePrice * priceGrowth ** step) / PRICE_UNIT) * PRICE_UNIT;
}

/** True if there is a next step of `id` and `coins` are enough for it. */
export function canBuy(coins: number, steps: UpgradeSteps, id: UpgradeId): boolean {
  const price = upgradePrice(steps, id);
  return price !== null && coins >= price;
}

/** Coins and steps after buying the next step of `id`, or null if that is not possible. */
export function buyStep(coins: number, steps: UpgradeSteps, id: UpgradeId): { coins: number; upgrades: UpgradeSteps } | null {
  const price = upgradePrice(steps, id);
  if (price === null || coins < price) return null;
  return { coins: coins - price, upgrades: { ...steps, [id]: upgradeStep(steps, id) + 1 } };
}

/** What all bought steps together do. */
export interface UpgradeEffects {
  /** Soldiers on top of the level's own start army. */
  readonly extraSoldiers: number;
  readonly startWeapon: WeaponId;
  /** Stays for the whole level, whatever weapon the army finds. */
  readonly boost: WeaponBoost;
  /** Percent, for `levelCoins`. */
  readonly coinBonus: number;
}

export function upgradeEffects(steps: UpgradeSteps): UpgradeEffects {
  const total = (id: UpgradeId): number => upgradeStep(steps, id) * UPGRADES[id].perStep;
  return {
    extraSoldiers: total('startArmy'),
    startWeapon: WEAPON_IDS[total('startWeapon')] ?? STARTING_WEAPON,
    boost: { damage: total('damage'), fireRate: total('fireRate'), range: 0 },
    coinBonus: total('coinBonus'),
  };
}
