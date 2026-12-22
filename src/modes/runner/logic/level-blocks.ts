/**
 * The building blocks of the level generator (#39, GDD "Level-Design und
 * Schwierigkeit"): what a gate pair asks of the player and what comes behind
 * it. Every block has the level it first appears in (`from`, GDD
 * "Schwierigkeitskurve").
 *
 * A block only says what goes where. How many enemies a horde has and how much
 * HP a crate, is worked out by the generator from the army that gets there
 * (level-generator.ts).
 *
 * To add something new to generated levels: give a new gate pattern to
 * `GATE_BLOCKS` or a new arrangement to `TARGET_BLOCKS`. A new kind of thing
 * on the track also needs its own `TargetPart`.
 *
 * From level 21 on (#146) there are gliding gates (`GLIDE_BLOCKS`), a weapon gate
 * before the boss (`WEAPON_GATE_BLOCKS`) and crates with vehicles and upgrades;
 * `featuresFor` says which level has what.
 *
 * Obstacles (`OBSTACLE_BLOCKS`, #135) come on top of the targets: every army
 * can dodge them, so the hordes behind them stay as big as without.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { CountGate, ShootingGate } from '../../../core/logic/gates.ts';
import type { CrateContent } from '../../../core/logic/crates.ts';
import type { ObstacleKind } from '../../../core/logic/obstacles.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import { add, div, mul, sub } from './level-plan.ts';

/** What a gate block knows about the moment the army reaches it on the planned route. */
export interface GateContext {
  /** Soldiers right before the gate. */
  readonly army: number;
  /** The army should grow about this many times through the gate. Red blocks ignore it. */
  readonly growth: number;
  /** Shots a shooting gate here gets if the player changes sides late (`LATE_LEAD`, level-generator.ts). */
  readonly hits: number;
  /** The army behind the wrong gate should be about this share of the one behind the good gate. */
  readonly rival: number;
  readonly random: () => number;
}

export interface GateChoice {
  /** The gate on the planned route. */
  readonly good: CountGate;
  readonly bad: CountGate;
}

/**
 * Where a gate block may stand:
 * - `opening`: the first gate, one soldier
 * - `growth`: makes the army bigger
 * - `shoot`: the same with a shooting gate; the army has the machine gun
 * - `red`: both gates cost soldiers
 * - `catch`, `dodge`: a gliding gate (`GLIDE_BLOCKS`)
 * - `arms`: a choice between two weapons (`ArmsGate`)
 * - `weapon`: the weapon gate before the boss (`WEAPON_GATE_BLOCKS`)
 */
export type GateRole = 'opening' | 'growth' | 'shoot' | 'red' | 'catch' | 'dodge' | 'arms' | 'weapon';

export interface GateBlock {
  readonly name: string;
  /** First level it appears in. */
  readonly from: number;
  readonly role: GateRole;
  /** True if the gate that looks better is the wrong one (GDD "Fallen wie in den Ads"). */
  readonly trap: boolean;
  /** The two gates, or null if the block does not work for this army. */
  build(context: GateContext): GateChoice | null;
}

/** A number a player can read at a glance: two digits that count, e.g. 1234 → 1200. */
export function round2(value: number): number {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 1);
  return Math.max(1, Math.round(value / unit) * unit);
}

const between = (random: () => number, min: number, max: number): number => min + (max - min) * random();

/** The N of a ×N gate: 2 to 15, as in the hand-built levels. */
const factor = (growth: number): number => Math.max(2, Math.min(15, Math.round(growth)));

/** The wrong gate as +N or ×N, so that an army of `army` becomes about `result`. Null if no sensible number does it. */
const addTo = (army: number, result: number): CountGate | null => (result >= army + 1 ? add(round2(result - army)) : null);
const mulTo = (army: number, result: number): CountGate | null => (result >= army * 1.5 && result < army * 15.5 ? mul(Math.round(result / army)) : null);

const choice = (good: CountGate | null, bad: CountGate | null): GateChoice | null => good && bad && { good, bad };

export const GATE_BLOCKS: readonly GateBlock[] = [
  {
    name: 'Opening with ×',
    from: 1,
    role: 'opening',
    trap: false,
    build({ army, growth, rival }) {
      const n = factor(growth);
      return choice(mul(n), addTo(army, army * n * rival));
    },
  },
  {
    name: 'Opening with +',
    from: 1,
    role: 'opening',
    trap: false,
    build({ army, growth, rival }) {
      const n = factor(growth);
      return choice(add(n), mulTo(army, (army + n) * rival));
    },
  },
  {
    // "Große Zahl, schlechte Wahl": +50 next to ×3 at 30 soldiers.
    name: 'Big number, bad choice',
    from: 1,
    role: 'growth',
    trap: true,
    build({ army, growth, rival }) {
      const n = factor(growth);
      return army >= 20 ? choice(mul(n), addTo(army, army * n * rival)) : null;
    },
  },
  {
    // "Kleine Armee, falscher Multiplikator": ×5 at 2 soldiers next to +20.
    name: 'Small army, wrong multiplier',
    from: 1,
    role: 'growth',
    trap: true,
    build({ army, growth, rival }) {
      const result = army * Math.max(4, growth);
      return army <= 15 ? choice(addTo(army, result), mulTo(army, result * rival)) : null;
    },
  },
  {
    // "Reihenfolge zählt": add first, multiply later.
    name: 'Add first',
    from: 4,
    role: 'growth',
    trap: true,
    build({ army, growth, rival }) {
      const result = army * Math.max(2.5, growth);
      return army >= 20 && growth <= 4.5 ? choice(addTo(army, result), mulTo(army, result * rival)) : null;
    },
  },
  {
    name: 'Lesser evil: −',
    from: 4,
    role: 'red',
    trap: false,
    build: ({ army, rival }) => (army >= 30 ? { good: sub(round2(army * Math.max(0.15, 1 - 0.5 / rival))), bad: div(2) } : null),
  },
  {
    name: 'Lesser evil: ÷',
    from: 4,
    role: 'red',
    trap: false,
    build: ({ army, rival }) => (army >= 30 ? { good: div(2), bad: sub(round2(army * (1 - 0.5 * rival))) } : null),
  },
  {
    // "Rot ist nicht immer schlecht": a deep red gate next to a harmless blue one.
    name: 'Shoot the red gate',
    from: 11,
    role: 'shoot',
    trap: true,
    build({ army, growth, hits, rival, random }) {
      const good = shootingGate(army, growth, hits, between(random, 0.3, 0.8));
      return good && choice(good, addTo(army, (army + good.max) * rival));
    },
  },
  {
    // Two red gates: the one that starts deeper can rise much higher.
    name: 'Two shooting gates',
    from: 13,
    role: 'shoot',
    trap: true,
    build({ army, growth, hits, rival, random }) {
      const good = shootingGate(army, growth, hits, between(random, 0.5, 0.8));
      const max = good && round2((army + good.max) * rival - army);
      return good && max! > 1 ? { good, bad: { op: 'shoot', value: round2(-good.value * between(random, 0.2, 0.4)) * -1, max: max! } } : null;
    },
  },
  {
    // The other way round: the shooting gate soon is blue and golden, and stays small.
    name: 'Shooting gate that stays small',
    from: 12,
    role: 'shoot',
    trap: true,
    build({ army, growth, rival, random }) {
      const n = factor(growth);
      const max = round2(army * (n * rival - 1));
      return max > 1 ? { good: mul(n), bad: { op: 'shoot', value: -round2(army * between(random, 0.1, 0.3)), max } } : null;
    },
  },
];

/**
 * A shooting gate that starts at −`depth` × army and grows the army about
 * `growth` times, or as much as `hits` allow. Null if that is too little to
 * be worth the shots.
 */
function shootingGate(army: number, growth: number, hits: number, depth: number): ShootingGate | null {
  const start = round2(army * depth);
  const max = round2(Math.min(army * (growth - 1), 0.9 * hits - start));
  return hits > start && max >= army * 0.7 ? { op: 'shoot', value: -start, max } : null;
}

/** A single gliding gate (#25): worth hitting (`catch`) or better missed (`dodge`). */
export interface GlideBlock {
  readonly name: string;
  readonly from: number;
  readonly role: 'catch' | 'dodge';
  build(context: Pick<GateContext, 'army' | 'growth' | 'random'>): CountGate;
}

export const GLIDE_BLOCKS: readonly GlideBlock[] = [
  { name: 'Catch ×', from: 21, role: 'catch', build: ({ growth }) => mul(factor(growth)) },
  { name: 'Catch +', from: 21, role: 'catch', build: ({ army, growth }) => add(round2(army * (growth - 1))) },
  { name: 'Dodge ÷', from: 21, role: 'dodge', build: () => div(2) },
  { name: 'Dodge −', from: 21, role: 'dodge', build: ({ army, random }) => sub(round2(army * between(random, 0.35, 0.6))) },
];

/** What stands beside a weapon gate, so that there is a way without a change of weapon: an army of `army` becomes about `result`. */
export interface WeaponGateBlock {
  readonly name: string;
  readonly from: number;
  build(army: number, result: number): CountGate | null;
}

export const WEAPON_GATE_BLOCKS: readonly WeaponGateBlock[] = [
  { name: 'Weapon or ×', from: 21, build: mulTo },
  { name: 'Weapon or +', from: 21, build: addTo },
];

/** One target behind a gate. `meet` as in `GroupPlan`, `after` as in `CratePlan`. */
export type TargetPart =
  | { readonly kind: 'wave'; readonly meet: number } // slow, falls under fire
  | { readonly kind: 'charge'; readonly meet: number } // fast and with shields, most of it gets through
  | { readonly kind: 'crate'; readonly after: number; readonly content: 'weapon' | 'soldiers' | 'feature' };

/**
 * Where a target block may stand: behind the first gate (`start`), in
 * between, as the weapon crate's section (`weapon`), before the boss (`end`),
 * with a crate the level has to have (`feature`), or before the boss with a new
 * weapon (`armedEnd`). A strong weapon breaks shields so fast that a charge
 * would make a small lead or lag a big one (#117, #146), so there is none.
 */
export type TargetRole = 'start' | 'middle' | 'weapon' | 'end' | 'feature' | 'armedEnd';

export interface TargetBlock {
  readonly name: string;
  /** First level it appears in. */
  readonly from: number;
  readonly role: TargetRole;
  /** In the order the army meets them. */
  readonly parts: readonly TargetPart[];
}

export const TARGET_BLOCKS: readonly TargetBlock[] = [
  {
    name: 'Three waves',
    from: 1,
    role: 'start',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'wave', meet: 43 }, { kind: 'wave', meet: 56 }],
  },
  {
    name: 'Waves and a charge',
    from: 4,
    role: 'middle',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'wave', meet: 43 }, { kind: 'charge', meet: 53 }],
  },
  {
    name: 'Soldier crate',
    from: 7,
    role: 'middle',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'crate', after: 36, content: 'soldiers' }, { kind: 'charge', meet: 53 }],
  },
  {
    name: 'Weapon crate',
    from: 7,
    role: 'weapon',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'crate', after: 36, content: 'weapon' }, { kind: 'charge', meet: 53 }],
  },
  {
    name: 'Vehicle or upgrade crate',
    from: 21,
    role: 'feature',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'crate', after: 36, content: 'feature' }, { kind: 'charge', meet: 53 }],
  },
  {
    name: 'Wave before the boss',
    from: 21,
    role: 'armedEnd',
    parts: [{ kind: 'wave', meet: 23 }],
  },
  {
    name: 'Charge from the boss',
    from: 4,
    role: 'end',
    parts: [{ kind: 'charge', meet: 13 }],
  },
];

export interface ObstacleBlock {
  readonly kind: ObstacleKind;
  /** The level that introduces it. */
  readonly from: number;
  /** How far its middle is from the middle of the bridge; as in `?obstacles`. */
  readonly x: number;
}

/** From the cheapest to the most expensive hit, each new in a level of its own. */
export const OBSTACLE_BLOCKS: readonly ObstacleBlock[] = [
  { kind: 'saw', from: 11, x: 2.5 },
  { kind: 'hammer', from: 12, x: 2.6 },
  { kind: 'roller', from: 13, x: 2.5 },
  { kind: 'abyss', from: 14, x: 2.5 },
];

/** The obstacles level `number` may use: only the new one while they are introduced, then all. */
export function obstaclesFor(number: number): readonly ObstacleBlock[] {
  const fresh = OBSTACLE_BLOCKS.filter((b) => b.from === number);
  return fresh.length > 0 ? fresh : OBSTACLE_BLOCKS.filter((b) => b.from < number);
}

/** A gate with a weapon on each side (#164). What follows is made for one of them, so the player has to look at it. */
export interface ArmsGate {
  /** The sections it may open, counted from 0. */
  readonly from: number;
  readonly to: number;
  /** The weapon of the planned route. */
  readonly good: WeaponId;
  readonly bad: WeaponId;
}

/** The weapons a generated level hands out. */
export interface Arms {
  readonly gates: readonly ArmsGate[];
  /** Weapon crates, each somewhere behind the first of these gates. */
  readonly crates: number;
  /**
   * The other weapon wins the rest of the planned route as well, with at most
   * this share of the soldiers. Null: it may cost the level.
   */
  readonly forgiven: number | null;
}

/**
 * Levels 7 to 10 bring the choice between shotgun and machine gun and forgive
 * the wrong one, levels 11 to 14 add a weapon crate, and from 15 on there is a
 * second choice between rocket launcher and laser. From 21 on the second weapon
 * gate is one of the `Features`. Each weapon takes its turn as the right one.
 */
export function armsFor(number: number): Arms {
  const early: ArmsGate =
    number % 2 ? { from: 1, to: 2, good: 'machineGun', bad: 'shotgun' } : { from: 1, to: 2, good: 'shotgun', bad: 'machineGun' };
  const late: ArmsGate =
    number % 4 < 2 ? { from: 3, to: 5, good: 'laser', bad: 'rocket' } : { from: 3, to: 5, good: 'rocket', bad: 'laser' };
  return {
    gates: number >= 15 && number <= 20 ? [early, late] : [early],
    crates: number >= 11 ? 1 : 0,
    forgiven: number <= 10 ? 0.85 : null,
  };
}

/** The weapon at the weapon gate before the boss. */
export const LAST_GATE_WEAPON: WeaponId = 'rocket';

/** What a level from 21 on has on top of the others (#146). */
export interface Features {
  /** Gliding gates of each role. */
  readonly catches: number;
  readonly dodges: number;
  /** Vehicle and upgrade crates, each behind a gate of its own. */
  readonly crates: readonly CrateContent[];
  /** The last pair has a gate with `LAST_GATE_WEAPON`. */
  readonly lastWeaponGate: boolean;
}

const NO_FEATURES: Features = { catches: 0, dodges: 0, crates: [], lastWeaponGate: false };
const TANK: CrateContent = { kind: 'vehicle', vehicle: 'tank' };
const HELICOPTER: CrateContent = { kind: 'vehicle', vehicle: 'helicopter' };
const FIRE_RATE: CrateContent = { kind: 'boost', boost: 'fireRate' };
const DAMAGE: CrateContent = { kind: 'boost', boost: 'damage' };
const RANGE: CrateContent = { kind: 'boost', boost: 'range' };

/** Every new kind of thing first in a level of its own. */
const INTRODUCED: Readonly<Record<number, Features>> = {
  21: { ...NO_FEATURES, catches: 1, dodges: 1 },
  22: { ...NO_FEATURES, crates: [FIRE_RATE, DAMAGE] },
  23: { ...NO_FEATURES, crates: [TANK, HELICOPTER] },
  24: { ...NO_FEATURES, lastWeaponGate: true },
};

/**
 * Then all mixed, in turns: a gliding gate, a vehicle, one or two upgrades, and
 * two times out of three the weapon gate. Two upgrades come only with a gate
 * worth hitting: they make small mistakes grow, so few such levels pass the
 * generator's checks.
 */
export function featuresFor(number: number): Features | null {
  if (number < 21) return null;
  const introduced = INTRODUCED[number];
  if (introduced) return introduced;
  const upgrades = [[FIRE_RATE], [RANGE], [DAMAGE], [FIRE_RATE], [RANGE], [FIRE_RATE, DAMAGE]][number % 6]!;
  return {
    catches: number % 2,
    dodges: 1 - (number % 2),
    crates: [number % 2 ? TANK : HELICOPTER, ...upgrades],
    lastWeaponGate: number % 3 !== 2,
  };
}

/** The blocks of one role that level `number` may use. */
export function blocksFor<B extends { readonly from: number; readonly role: string }>(
  blocks: readonly B[],
  number: number,
  role: B['role'],
): B[] {
  return blocks.filter((b) => b.role === role && b.from <= number);
}
