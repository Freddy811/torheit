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
 * From level 7 on there are weapon gates (`armsFor`, #171), from level 21 on
 * (#146) also gliding gates (`GLIDE_BLOCKS`) and crates with tanks and upgrades; `featuresFor` says which level has what.
 *
 * Runners and archers (`FOE_BLOCKS`, #46) come from level 21 on, too, in place of
 * a horde with shields; `foesFor` says how many of which.
 *
 * Obstacles (`OBSTACLE_BLOCKS`, #135) come on top of the targets: every army
 * can dodge them, so the hordes behind them stay as big as without.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { CountGate, ShootingGate } from '../../../core/logic/gates.ts';
import type { CrateContent } from '../../../core/logic/crates.ts';
import type { ObstacleKind } from '../../../core/logic/obstacles.ts';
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
 * - `plus`: the same, but never with a × on the planned route
 * - `shoot`: the same with a shooting gate; the army has the machine gun
 * - `red`: both gates cost soldiers
 * - `catch`, `dodge`: a gliding gate (`GLIDE_BLOCKS`)
 * - `arms`: a weapon or more soldiers (`ArmsGate`)
 */
export type GateRole = 'opening' | 'growth' | 'plus' | 'shoot' | 'red' | 'catch' | 'dodge' | 'arms';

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
    // Never ×: it would multiply the soldiers bought in the shop, and with them every army after it (#164).
    name: 'Opening with two +',
    from: 7,
    role: 'opening',
    trap: false,
    build({ army, growth, rival }) {
      const n = factor(growth);
      return choice(add(n), addTo(army, (army + n) * rival));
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
    // For once the big number is right. Every lead or lag of the army shrinks to its share of the bigger one behind it.
    name: 'Big number, good choice',
    from: 21,
    role: 'plus',
    trap: false,
    build({ army, growth, rival }) {
      const result = army * growth;
      return choice(addTo(army, result), mulTo(army, result * rival));
    },
  },
  {
    // Next to a × an army that is twice as big through purchases would double its lead again and run over the boss (#171).
    name: 'Two big +',
    from: 21,
    role: 'plus',
    trap: false,
    build: ({ army, growth, rival }) => choice(addTo(army, army * growth), addTo(army, army * growth * rival)),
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
  { name: 'Dodge −', from: 21, role: 'dodge', build: ({ army, random }) => sub(round2(army * between(random, 0.2, 0.4))) },
];

/** One target behind a gate. `meet` as in `GroupPlan`, `after` as in `CratePlan`. */
export type TargetPart =
  | { readonly kind: 'wave'; readonly meet: number } // slow, falls under fire
  | { readonly kind: 'charge'; readonly meet: number; readonly share?: number } // fast and with shields, most of it gets through; `share` of the usual loss
  | { readonly kind: 'runners'; readonly meet: number } // the same, but much faster
  | { readonly kind: 'archers'; readonly meet: number } // stand there and shoot
  | { readonly kind: 'mix'; readonly of: readonly MixPart[] } // close behind each other, from front to back
  | { readonly kind: 'crate'; readonly after: number; readonly content: 'weapon' | 'soldiers' | 'feature' };

export type MixPart = 'shields' | 'archers' | 'runners';

/**
 * Where a target block may stand: behind the first gate (`start`), in
 * between, as the weapon crate's section (`weapon`), before the boss (`end`) or
 * with a crate the level has to have (`feature`).
 */
export type TargetRole = 'start' | 'middle' | 'weapon' | 'end' | 'feature';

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
    name: 'Tank or upgrade crate',
    from: 21,
    role: 'feature',
    parts: [{ kind: 'wave', meet: 25 }, { kind: 'crate', after: 36, content: 'feature' }, { kind: 'charge', meet: 53 }],
  },
  {
    name: 'Charge from the boss',
    from: 4,
    role: 'end',
    parts: [{ kind: 'charge', meet: 13 }],
  },
];

/** What a level from 21 on has in place of a horde with shields (#46). */
export type Foe = 'runners' | 'archers' | 'guarded archers' | 'archers and runners' | 'all';

export interface FoeBlock {
  readonly name: Foe;
  readonly from: number;
  /** Takes the place of the charge … */
  readonly parts: readonly TargetPart[];
  /** … and of the second wave: a mixed group needs the room. The first one then comes a bit sooner, so that it is gone before the runners are there. */
  readonly alone: boolean;
  /** The last section it may stand in, counted from 0: later armies are so big that a group of three has no room. */
  readonly until?: number;
}

/** Each type first on its own, in levels 21 and 22, then also in mixed groups. */
export const FOE_BLOCKS: readonly FoeBlock[] = [
  { name: 'runners', from: 21, alone: false, parts: [{ kind: 'runners', meet: 53 }] },
  { name: 'archers', from: 21, alone: false, parts: [{ kind: 'archers', meet: 52 }, { kind: 'charge', meet: 53, share: 0.5 }] },
  { name: 'guarded archers', from: 23, alone: true, parts: [{ kind: 'mix', of: ['shields', 'archers'] }] },
  { name: 'archers and runners', from: 23, alone: true, parts: [{ kind: 'mix', of: ['archers', 'runners'] }] },
  { name: 'all', from: 25, alone: true, until: 3, parts: [{ kind: 'mix', of: ['shields', 'archers', 'runners'] }] },
];

/** Any sooner, and slow waves would be under fire before the gate. */
const EARLY_WAVE = 22;

/** The parts of `block` with `foe` in it. */
export function withFoe(block: TargetBlock, foe: FoeBlock): readonly TargetPart[] {
  let waves = 0;
  return block.parts.flatMap((part) => {
    if (part.kind === 'charge') return foe.parts;
    if (part.kind !== 'wave' || !foe.alone) return [part];
    return waves++ > 0 ? [] : [{ ...part, meet: EARLY_WAVE }];
  });
}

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

/** A weapon gate next to one that makes the army bigger (#171): firepower or soldiers. */
export interface ArmsGate {
  /** The sections it may open, counted from 0. */
  readonly from: number;
  readonly to: number;
  readonly weapon: 'machineGun' | 'rocket';
  /** True if the planned route takes the weapon, false if it takes the soldiers. */
  readonly take: boolean;
}

/** The weapons a generated level hands out. */
export interface Arms {
  readonly gates: readonly ArmsGate[];
  /** Weapon crates, each somewhere behind the first of these gates. */
  readonly crates: number;
}

/** Levels from 31 on repeat the mix of 25 to 30. */
export const mixed = (number: number): number => (number <= 30 ? number : 25 + ((number - 25) % 6));

/**
 * For each level, gate by gate: whether the weapon is the right choice. The first gate has the machine gun, all others
 * from level 15 on the rocket launcher. At the first gate, too, it is not always the weapon: otherwise players would
 * only learn to take it blindly (#171).
 */
const TAKES: Readonly<Record<number, readonly boolean[]>> = {
  7: [true],
  8: [false, true],
  9: [true],
  10: [false, true],
  11: [true],
  12: [false, true],
  13: [true],
  14: [false, true],
  15: [true, true],
  16: [false, true],
  17: [true, true],
  18: [false, true],
  19: [true, true],
  20: [false, true],
  21: [true, true],
  22: [true, true],
  23: [true, true],
  24: [true, false, true],
  25: [true, true],
  26: [true, false],
  27: [true, true],
  28: [true, false],
  29: [true, true],
  30: [true, false, true],
};

/**
 * The weapon gates of level `number`: from 7 on one with the machine gun, from
 * 11 on a weapon crate as well, from 15 on a second gate with the rocket
 * launcher. Levels 24 and 30 have that one twice.
 */
export function armsFor(number: number): Arms {
  const takes = TAKES[mixed(number)]!;
  // If the soldiers are right first, the weapon follows at the next gate: nobody should run far with the pistol.
  const early = number < 15 ? 1 : 2;
  const pair = [[early, early], [early + 1, early + 1]]; // prettier-ignore
  const places = !takes[0] ? pair : takes.length < 3 ? [[1, 2], [3, 5]] : [[1, 2], [2, 4], [5, 6]]; // prettier-ignore
  return {
    gates: takes.map((take, i) => ({ from: places[i]![0]!, to: places[i]![1]!, weapon: i === 0 || number < 15 ? 'machineGun' : 'rocket', take })),
    crates: number >= 11 ? 1 : 0,
  };
}

/** What a level from 21 on has on top of the others (#146). */
export interface Features {
  /** Gliding gates of each role. */
  readonly catches: number;
  readonly dodges: number;
  /** Tank and upgrade crates, each behind a gate of its own. */
  readonly crates: readonly CrateContent[];
}

const NO_FEATURES: Features = { catches: 0, dodges: 0, crates: [] };
const TANK: CrateContent = { kind: 'tank' };
const FIRE_RATE: CrateContent = { kind: 'boost', boost: 'fireRate' };
const DAMAGE: CrateContent = { kind: 'boost', boost: 'damage' };
const RANGE: CrateContent = { kind: 'boost', boost: 'range' };

/**
 * Every new kind of thing first in a level of its own; in level 24 that is the
 * second gate with the rocket launcher (`armsFor`). Then all mixed: a tank, one or
 * two upgrades and at most one of a gliding gate and that second gate; with both, too few
 * gates would be left to make the army bigger.
 */
const FEATURES: Readonly<Record<number, Features>> = {
  21: { ...NO_FEATURES, catches: 1, dodges: 1 },
  22: { ...NO_FEATURES, crates: [FIRE_RATE, DAMAGE] },
  23: { ...NO_FEATURES, crates: [TANK] },
  24: NO_FEATURES,
  25: { catches: 1, dodges: 0, crates: [TANK, FIRE_RATE] },
  26: { ...NO_FEATURES, crates: [TANK, RANGE] },
  27: { catches: 0, dodges: 1, crates: [TANK, DAMAGE] },
  28: { ...NO_FEATURES, crates: [TANK, FIRE_RATE] },
  29: { catches: 1, dodges: 0, crates: [TANK, RANGE] },
  30: { ...NO_FEATURES, crates: [TANK, FIRE_RATE, DAMAGE] },
};

/** What level `number` has on top, null before 21. */
export const featuresFor = (number: number): Features | null => FEATURES[mixed(number)] ?? null;

/** Runners and archers in every level from 21 on, but never in all of its sections. */
const FOES: Readonly<Record<number, readonly Foe[]>> = {
  21: ['runners', 'archers'],
  22: ['archers', 'runners'],
  23: ['guarded archers', 'runners'],
  24: ['archers and runners', 'archers'],
  25: ['guarded archers', 'runners'],
  26: ['archers', 'runners'],
  27: ['all'],
  28: ['archers and runners'],
  29: ['archers', 'runners'],
  30: ['all', 'archers'],
};

/** The blocks level `number` has in place of some of its charges, none before 21. */
export const foesFor = (number: number): readonly FoeBlock[] =>
  (FOES[mixed(number)] ?? []).map((name) => FOE_BLOCKS.find((b) => b.name === name)!);

/** The blocks of one role that level `number` may use. */
export function blocksFor<B extends { readonly from: number; readonly role: string }>(
  blocks: readonly B[],
  number: number,
  role: B['role'],
): B[] {
  return blocks.filter((b) => b.role === role && b.from <= number);
}
