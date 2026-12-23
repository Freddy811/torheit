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

import { STARTING_WEAPON, type WeaponBoost, type WeaponId } from './weapons.ts';

export type UpgradeId = 'startArmy' | 'fireRate' | 'damage' | 'coinBonus' | 'mp';

/** Steps bought per upgrade; an upgrade that is missing has not been bought. */
export type UpgradeSteps = Readonly<Record<string, number>>;

export interface Upgrade {
  /** Coins for the first step; every further one costs `PRICE_GROWTH` times as much. */
  readonly basePrice: number;
  readonly maxStep: number;
  /** What one step adds: soldiers or percent. */
  readonly perStep: number;
}

/** All upgrades, in the order of the GDD table. */
export const UPGRADE_IDS: readonly UpgradeId[] = ['startArmy', 'fireRate', 'damage', 'coinBonus', 'mp'];

/**
 * One soldier or 5 % fire rate more let clearly more gate routes win, damage
 * hardly any at first. So the first two cost the most per step.
 */
export const UPGRADES: Readonly<Record<UpgradeId, Upgrade>> = {
  startArmy: { basePrice: 1000, maxStep: 10, perStep: 1 },
  fireRate: { basePrice: 1000, maxStep: 10, perStep: 5 },
  // A share of the weapon's own damage: +1 would double the pistol and do next to nothing for the rocket launcher.
  damage: { basePrice: 300, maxStep: 10, perStep: 10 },
  coinBonus: { basePrice: 300, maxStep: 10, perStep: 10 },
  // Bought once: the submachine gun instead of the pistol (#164). It helps most in levels 4 to 6, later until the first weapon gate.
  mp: { basePrice: 2000, maxStep: 1, perStep: 1 },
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
  const step = upgradeStep(steps, id);
  return step >= UPGRADES[id].maxStep ? null : priceAfter(step, id);
}

/** Coins for the step of `id` that follows `step` bought ones, whatever the maximum. */
function priceAfter(step: number, id: UpgradeId): number {
  return Math.round((UPGRADES[id].basePrice * PRICE_GROWTH ** step) / PRICE_UNIT) * PRICE_UNIT;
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

/** What the four start weapons cost that the shop sold before #164, one after the other. */
const OLD_START_WEAPON_PRICES = [2000, 4000, 8000, 16000];

/**
 * Coins and steps of a save from before #164: whoever bought a start weapon
 * gets the submachine gun for it and the rest of what they paid back. Nothing
 * of the old upgrade is left in the result, so it is never paid twice.
 */
export function exchangeStartWeapon(coins: number, steps: UpgradeSteps): { coins: number; upgrades: UpgradeSteps } {
  if (!Object.hasOwn(steps, 'startWeapon')) return { coins, upgrades: steps };
  const { startWeapon = 0, ...rest } = steps;
  const paid = OLD_START_WEAPON_PRICES.slice(0, Math.max(0, startWeapon)).reduce((sum, price) => sum + price, 0);
  if (paid === 0) return { coins, upgrades: rest };
  // An old page still open can sell a start weapon to someone who has the submachine gun already.
  const price = upgradeStep(rest, 'mp') > 0 ? 0 : UPGRADES.mp.basePrice;
  return { coins: coins + Math.max(0, paid - price), upgrades: { ...rest, mp: 1 } };
}

/** Upgrades that had more steps before #183, and how many. */
const OLD_MAX_STEPS = { startArmy: 20, fireRate: 20 } as const;

/**
 * Coins and steps of a save from before #183: steps above today's maximum are
 * taken back for what they cost. None of them is left in the result, so they
 * are never paid twice.
 */
export function refundExtraSteps(coins: number, steps: UpgradeSteps): { coins: number; upgrades: UpgradeSteps } {
  let refund = 0;
  const upgrades: Record<string, number> = { ...steps };
  for (const id of Object.keys(OLD_MAX_STEPS) as (keyof typeof OLD_MAX_STEPS)[]) {
    const { maxStep } = UPGRADES[id];
    const bought = Object.hasOwn(steps, id) ? steps[id]! : 0;
    if (!(bought > maxStep)) continue;
    for (let step = maxStep; step < Math.min(bought, OLD_MAX_STEPS[id]); step++) refund += priceAfter(step, id);
    upgrades[id] = maxStep;
  }
  return { coins: coins + refund, upgrades };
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
    startWeapon: total('mp') > 0 ? 'mp' : STARTING_WEAPON,
    boost: { damage: total('damage'), fireRate: total('fireRate'), range: 0 },
    coinBonus: total('coinBonus'),
  };
}
