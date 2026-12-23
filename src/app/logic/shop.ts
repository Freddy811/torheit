import {
  UPGRADES,
  UPGRADE_IDS,
  canBuy,
  upgradeEffects,
  upgradePrice,
  upgradeStep,
  type UpgradeId,
  type UpgradeSteps,
} from '../../core/logic/upgrades.ts';
import { WEAPONS } from '../../core/logic/weapons.ts';
import { levelAfter, type GameFlow } from './game-flow.ts';
import { formatCount } from './result-screen.ts';

/**
 * What the upgrade shop (#37) shows: the coins in hand and one row per upgrade
 * with its step, what it does now and next, and the price. Pure logic, read by
 * render/shop.ts; what upgrades cost and do is decided in upgrades.ts.
 */

/** `max`: no step left. `tooExpensive`: not enough coins for the next one. */
export type ShopRowState = 'affordable' | 'tooExpensive' | 'max';

export interface ShopRow {
  readonly id: UpgradeId;
  readonly name: string;
  /** "Stufe 3 von 10", or "Einmalig" for an upgrade with a single step. */
  readonly step: string;
  /** What the bought steps do: "+10 %"; without the unit if `next` names it ("+2" and "+3 Soldaten"). */
  readonly now: string;
  /** What it will be after the next step, or null at the maximum. */
  readonly next: string | null;
  /** One plain sentence: what it is good for, and where it is not. */
  readonly note: string;
  readonly state: ShopRowState;
  /** Price of the next step, "1.300"; null at the maximum. */
  readonly price: string | null;
  /** "Es fehlen 380" if there are too few coins, else null. */
  readonly missing: string | null;
}

export interface ShopContent {
  readonly coins: string;
  readonly rows: readonly ShopRow[];
  /** Label of the button that leaves the shop. */
  readonly leave: string;
  /** Whether there is a second way out, to the main menu (#165): not if `leave` already leads there. */
  readonly menu: boolean;
}

interface ShopText {
  readonly name: string;
  readonly note: string;
  /** What these steps do. `brief`: the next step follows on the same line and names the unit. */
  effect(steps: UpgradeSteps, brief?: boolean): string;
}

const TEXTS: Readonly<Record<UpgradeId, ShopText>> = {
  startArmy: {
    name: 'Startarmee',
    note: 'Laufen ab dem Start mit.',
    effect: (steps, brief) => {
      const n = upgradeEffects(steps).extraSoldiers;
      return brief ? `+${n}` : `+${n} ${n === 1 ? 'Soldat' : 'Soldaten'}`;
    },
  },
  fireRate: {
    name: 'Feuerrate',
    note: 'Jede Waffe schießt schneller.',
    effect: (steps) => `+${upgradeEffects(steps).boost.fireRate} %`,
  },
  damage: {
    name: 'Schaden',
    note: 'Für Kisten und Bosse, ab Stufe 3 auch gegen Schilde.',
    effect: (steps) => `+${upgradeEffects(steps).boost.damage} %`,
  },
  coinBonus: {
    name: 'Münzbonus',
    note: 'Jeder Sieg bringt mehr Münzen.',
    effect: (steps) => `+${upgradeEffects(steps).coinBonus} %`,
  },
  mp: {
    name: 'Aufrüstung',
    note: 'Schießt dreimal so schnell. Gilt, bis du eine andere Waffe nimmst.',
    effect: (steps) => WEAPONS[upgradeEffects(steps).startWeapon].name,
  },
};

/** The shop's content, or null when the flow is not in the shop. */
export function shopContent(
  flow: Pick<GameFlow, 'phase' | 'shopFrom' | 'outcome' | 'level' | 'levelCount' | 'resumeLevel' | 'coins' | 'upgrades'>,
): ShopContent | null {
  if (flow.phase !== 'shop') return null;
  return {
    coins: formatCount(flow.coins),
    rows: UPGRADE_IDS.map((id) => shopRow(flow.coins, flow.upgrades, id)),
    leave: leaveLabel(flow),
    menu: flow.shopFrom !== 'menu',
  };
}

function shopRow(coins: number, steps: UpgradeSteps, id: UpgradeId): ShopRow {
  const { name, note, effect } = TEXTS[id];
  const step = upgradeStep(steps, id);
  const price = upgradePrice(steps, id);
  const state = price === null ? 'max' : canBuy(coins, steps, id) ? 'affordable' : 'tooExpensive';
  return {
    id,
    name,
    step: UPGRADES[id].maxStep === 1 ? 'Einmalig' : `Stufe ${step} von ${UPGRADES[id].maxStep}`,
    now: effect(steps, price !== null),
    next: price === null ? null : effect({ ...steps, [id]: step + 1 }),
    note,
    state,
    price: price === null ? null : formatCount(price),
    missing: price !== null && state === 'tooExpensive' ? `Es fehlen ${formatCount(price - coins)}` : null,
  };
}

function leaveLabel(flow: Pick<GameFlow, 'shopFrom' | 'outcome' | 'level' | 'levelCount' | 'resumeLevel'>): string {
  if (flow.shopFrom === 'menu') return 'Zurück';
  if (flow.resumeLevel !== null && flow.outcome === 'victory') return 'Zur Auswahl';
  return `${flow.outcome === 'victory' ? 'Weiter' : 'Nochmal'}: Level ${levelAfter(flow) + 1}`;
}
