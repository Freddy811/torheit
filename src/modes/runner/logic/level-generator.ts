/**
 * The level generator (#39, GDD "Level-Design und Schwierigkeit"): builds
 * levels from the blocks in level-blocks.ts. The same number and seed always
 * give the same level.
 *
 * One attempt works like this: it draws blocks for six or seven sections and walks
 * down the planned route, the good gate of every pair, through or past a
 * gliding gate. Behind each gate it plays the stretch up to the next one with the real game logic
 * (`playStretch`) and makes every horde and crate as big as the army that
 * gets there can just take. So the planned route always costs about the same
 * share of soldiers, and weaker armies lose more or everything.
 *
 * Then the level checker (level-check.ts) plays all routes. The attempt is
 * thrown away unless `isFair` finds it winnable but not too easy; the next
 * attempt draws other blocks.
 *
 * An attempt takes 0.1 to 0.3 s on a Mac and most are thrown away, so a level
 * takes seconds to minutes, more on a phone. Levels 7–30 are therefore generated
 * beforehand (tools/levels.mjs) and shipped as data (generated-levels.json). Whoever generates
 * while the game runs (#51) has to do it in a worker; nothing here needs a DOM.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { CrateContent } from '../../../core/logic/crates.ts';
import { TANK_RELOAD, tankPower, type Tank } from '../../../core/logic/tanks.ts';
import type { GateSide, GateWay } from '../../../core/logic/gate-pairs.ts';
import { DEFEAT_HELP } from '../../../app/logic/defeat-help.ts';
import { SHIELD_ENEMY_HP, TYPE_SPEED, groupHalfLength, type EnemyGroupInit } from '../../../core/logic/enemies.ts';
import { FORMATION_SPACING } from '../../../core/logic/formation.ts';
import { OBSTACLE_DEFAULTS, obstacleReach } from '../../../core/logic/obstacles.ts';
import { applyGate, hitShootingGate, type Gate } from '../../../core/logic/gates.ts';
import { createRandom, mixSeed } from '../../../core/logic/random.ts';
import { upgradeEffects, type UpgradeSteps } from '../../../core/logic/upgrades.ts';
import { NO_BOOST, STARTING_WEAPON, blastEnemies, damagePerSecond, stageBehindGate, stagedWeapon, withBoost, type Weapon, type WeaponBoost, type WeaponId } from '../../../core/logic/weapons.ts';
import {
  GATE_BLOCKS,
  GLIDE_BLOCKS,
  TARGET_BLOCKS,
  armsFor,
  blocksFor,
  featuresFor,
  foesFor,
  mixed,
  obstaclesFor,
  round2,
  withFoe,
  type Arms,
  type ArmsGate,
  type Features,
  type FoeBlock,
  type GateRole,
  type MixPart,
  type TargetPart,
  type TargetRole,
} from './level-blocks.ts';
import { MAX_GAP_SECONDS, replay } from './replay.ts';
import { besideObstacles, checkLevel, type LevelCheck } from './level-check.ts';
import {
  DEFAULT_CRATE_WIDTH,
  DEFAULT_GLIDE_PERIOD,
  DEFAULT_SECTION_LENGTH,
  DEFAULT_TRACK_WIDTH,
  MIX_GAP,
  OBSTACLE_GATE_GAP,
  buildEnemies,
  loadLevel,
  type EnemyPartData,
  type Level,
  type LevelData,
} from './level-format.ts';
import type { BossPlan } from './level-plan.ts';
import { GATE_AT, LAST_LENGTH, RUN_SPEED, STAGE_UP, add, mixedGroup, mul, planLevel, soldiers, type CratePlan, type GroupPlan, type MixPlan, type ObstaclePlan, type SectionPlan } from './level-plan.ts';
import { LOGIC_STEP, createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { worstSmallMistake } from './small-mistakes.ts';
import { withSmallerHordes } from './smaller-hordes.ts';
import { trackCrates, trackEnemies, trackObstacles, type Track } from './track.ts';

/** Levels before this one are built by hand (levels.ts). */
export const FIRST_GENERATED_LEVEL = 7;

const SECTION_LENGTH = 60;
/** The boss has more HP than in the hand-built levels and strikes more often but more weakly (#146, #171): so the fight takes about 6 s. */
const STRIKES = 4;
const WEAK_STRIKE_FRACTION = 0.1;
/** An army that is off by this share still beats the boss between the same two strikes. */
const BOSS_MARGIN = 0.08;
/** A strike takes at least this share of the army of the planned route: less than on that route, but it ends the fight of a far too small army. */
const LEAST_STRIKE = 0.05;
/** Soldiers before the boss from level 21 on, as a share of `Difficulty.army`: some gates there make no army bigger. */
const FEATURE_ARMY = 0.7;
/** A player who changes sides this many seconds before a gate still has to win (a shooting gate needs the time). */
export const LATE_LEAD = 1;
/** A few soldiers more or less on the planned route (small-mistakes.ts) change what is left at the end by at most this share (#117). */
export const MAX_SWING = 0.15;
/** Waves for an army of fewer than `SMALL_ARMY` are this share of what it could shoot down: there one soldier is 5 % or more. */
const SMALL_ARMY = 20;
const SMALL_ARMY_PRESSURE = 0.72;
/** Crates are easier than waves, by this factor: running into one costs soldiers on top of its content. */
const CRATE_EASE = 0.65;
/** A tank decides over the rest of the level, so nearly every army that gets to its crate has to burst it (#171). */
const TANK_CRATE_EASE = 0.3;
/** All fights of the planned route together cost at most this share of its soldiers (GDD: a quarter). */
const MAX_FALLEN = 0.23;
/** They cost at least this share, in at least so many fights: hordes that never get through are no danger. */
const MIN_FALLEN = 0.05;
const MIN_FIGHTS = 4;
/**
 * Added to every meeting point. Without it many hordes come into range exactly
 * between two logic steps, and rounding, so whether they walk or wait until
 * then, would decide who shoots first. Now a horde fights the same either way.
 */
const OFF_GRID = 0.01;
/** Seconds a wide army needs from one half of the bridge to the other. */
const CROSSING = 0.15;
/** What a red pair and a shooting gate do to the army size, roughly, to plan the gates around them. */
const RED_GROWTH = 0.55;
const SHOOT_GROWTH = 2.5;
/** The same for the soldiers' gate next to a weapon, on the planned route. */
const SOLDIERS_GROWTH = 2.7;
/** The + before the boss: enough to shrink a lead or lag, not so much that this gate alone decides the level. */
const PLUS_GROWTH = [2, 3.5] as const;
/** A gliding gate to catch, if other gates make the army big: missing it hurts, but does not have to cost the level. */
const SMALL_CATCH = [1.3, 1.7] as const;
/** No gate grows the army more than this, as in the hand-built levels. */
const MAX_GROWTH = 15;
/**
 * Shields are as thick as the weapon of the planned route needs (#164): each
 * soldier breaks about this many of them during a charge. With the same shield
 * for every weapon the strong ones would shoot down most of a charge, and a small
 * lead or lag would grow into a big one (#117).
 */
const SHIELDS_PER_SOLDIER = 0.2;
/** The army behind the soldiers' gate next to a weapon is this many times the one behind the weapon, if the weapon is right … */
const SOLDIERS_BESIDE_WEAPON = { machineGun: [1.25, 1.6], rocket: [1.7, 2.5] } as const;
/** … and if the soldiers are. */
const SOLDIERS_BEFORE_WEAPON = [1.8, 3.8] as const;
/** What the wrong choice at a weapon gate leaves at most, if it wins at all. */
const CLEARLY_LESS = 0.9;
/** Someone who plays a level for the first time finds the right way at this share of the gates. */
const RIGHT_GATE = 0.7;
/** That player wins this often without upgrades … */
const LEAST_CHANCE = 0.175;
/**
 * … but from level 21 on in no more ways and no more often than before archers held their fire until the army is in
 * range (#182): that is not meant to make a level easier. The ways that win and that player's chance, as
 * measured then; for the runners and archers themselves the same was done with the levels before them (#46).
 */
const EASIEST: Readonly<Record<number, readonly [wins: number, chance: number]>> = {
  21: [8, 0.241],
  22: [6, 0.219],
  23: [5, 0.204],
  24: [5, 0.184],
  25: [6, 0.19],
  26: [4, 0.241],
  27: [5, 0.184],
  28: [4, 0.241],
  29: [4, 0.189],
  30: [6, 0.19],
};
/** … and this often with these upgrades from the shop: easier, but no walkover (#171). */
const PLAYERS_WITH_UPGRADES: readonly { readonly upgrades: UpgradeSteps; readonly least: number; readonly most: number }[] = [
  { upgrades: { mp: 1, startArmy: 5 }, least: 0.36, most: 0.56 },
  { upgrades: { mp: 1, startArmy: 5, fireRate: 3, damage: 3 }, least: 0.48, most: 0.8 },
];
/** Without the tank all of them win less often than this share of their chance with it: it has to be worth the crate (#171). */
const TANKLESS = 0.75;
/** The fight against the boss takes them at least this long. */
const LEAST_BOSS_SECONDS = 2;
/**
 * Archers for an army (#46): this share of it, more than enough for a full volley whatever it carries …
 */
const ARCHERS = 0.1;
/** Fewer than this look lost on the bridge: such an attempt is thrown away (#182). */
const LEAST_ARCHERS = 3;
/** … or fewer, until all their arrows together cost it no more than this: one full volley (`VOLLEY_SHARE`) … */
const ARROW_LOSS = 0.045;
/** … and three in a mixed group, where the others take fire off them: for less, only a handful of them could stand there. */
const MIX_ARROW_LOSS = 0.125;
/** Shields and runners of a mixed group each cost this share of what a whole charge does: the arrows come on top. */
const MIX_SHARE = 0.5;
/** The runners overtake all others, and the shields cover the archers. */
const MIX_ORDER: readonly MixPart[] = ['runners', 'shields', 'archers'];
/**
 * Shields in a mixed group are this many times as thick as in a charge: a wave, a crate and the other parts take fire
 * off them, a little longer for a small army than for a big one, and that must not decide how many get through.
 */
const MIX_THICKNESS = 2;
/** The shields of a mixed group walk, so that the archers behind them have the time to shoot. */
const MIX_SHIELD_SPEED = 4;
/** A mixed group stands between a crate and the next gate, in units behind the gate before. */
const MIX_ROOM = [38.5, 58.5] as const;
/** It sets off when its first part is this close, before any weapon reaches it. */
const MIX_WAKE = 38;
/** A charge is under fire until it is this close. */
const CHARGE_CONTACT = 8;
/** Where the army runs on its half of the bridge. */
const LANE = 1;
/**
 * What the wrong gate leaves of the army behind the good one. The waves stop
 * an army below about 0.9 of the planned one (`pressure`), so a close wrong
 * gate alone is forgiven, two of them or a clear one are not.
 */
const CLOSE_RIVAL = [0.86, 0.92] as const;
const CLEAR_RIVAL = [0.45, 0.8] as const;
/** The two + of the first gate are similar on purpose (#164). */
const OPENING_RIVAL = [0.65, 0.85] as const;
/** Where a gliding gate is as the army gets there, to one side of the middle: near the edge it is about as hard to hit as to miss. */
const GLIDE_X = [1.25, 1.7] as const;
/**
 * Where the middle of an obstacle may be behind a gate: far enough for an army
 * right from the gate to dodge it, and clear of the crate at 36.
 */
const OBSTACLE_AFTER = [16, 28] as const;
/** Hordes further ahead of the army than this are lost in the fog. */
const SEEN_AHEAD = 80;
/** More attempts than this mean that the blocks or the limits do not fit together. */
const MAX_ATTEMPTS = 1500;

/** How hard a level is. Everything grows slowly with the level number. */
export interface Difficulty {
  readonly sections: number;
  /** Soldiers that should stand before the boss on the planned route. */
  readonly army: number;
  readonly strikeInterval: number;
  /** Share of the army that falls in each fight with a charge on the planned route. */
  readonly fightLoss: number;
  /**
   * Slow waves are this share of what the army of the planned route could shoot
   * down in time. They are what stops a wrong gate (#117): an army a little too
   * small still shoots down all of them, one far too small is overrun.
   */
  readonly pressure: number;
  /** How many of all routes may win. */
  readonly minWins: number;
  readonly maxWins: number;
  readonly shootingGates: number;
  /** How often a section is drawn until its gate and targets fit the army. */
  readonly redraws: number;
  /** Gate pairs where the wrong gate is nearly as good, so it alone may be forgiven. The others are clear mistakes that usually cost the level. */
  readonly closeGates: number;
  /** Obstacles in the level, each between two other gates, none behind the first or the last gate. */
  readonly obstacles: number;
  /** One of them stands in front of the better gate (GDD "Gier bestraft"). */
  readonly greed: boolean;
  readonly arms: Arms;
  /** Gliding gates, tanks and upgrades from level 21 on. */
  readonly features: Features | null;
  /** Runners and archers from level 21 on, each block in a section of its own. */
  readonly foes: readonly FoeBlock[];
}

/** Soldiers before the boss in levels 7 to 10; from then on 3.5 % more per level. */
const EARLY_ARMIES = [2000, 2200, 2700, 5000] as const;

/** The difficulty curve from level 7 on. */
export function difficulty(number: number): Difficulty {
  if (!Number.isInteger(number) || number < FIRST_GENERATED_LEVEL) {
    throw new RangeError(`only levels from ${FIRST_GENERATED_LEVEL} on are generated, got ${number}`);
  }
  const above = Math.max(0, number - 10);
  const early = number <= 10;
  const features = featuresFor(number);
  const arms = armsFor(number);
  // A gate where the weapon is right makes no army bigger, so it comes on top.
  const sections = 5 + arms.gates.filter(({ take }) => take).length;
  const glides = features !== null && features.catches + features.dodges > 0;
  const slope = (from: number, to: number) => from + (to - from) * Math.min(1, above / 20);
  return {
    sections,
    army: EARLY_ARMIES[number - FIRST_GENERATED_LEVEL] ?? Math.round(5800 * 1.035 ** above),
    strikeInterval: Math.round(slope(1.5, 1.2) * 100) / 100,
    fightLoss: slope(0.06, 0.085),
    pressure: slope(0.86, 0.92),
    // Every gate more doubles the routes.
    minWins: sections < 7 ? 3 : 4,
    maxWins: sections < 7 ? 4 : 10,
    // A gliding gate or a third weapon gate takes its place: more gates would make the level too long and too hard.
    shootingGates: early || glides || arms.gates.length > 2 ? 0 : 1,
    redraws: features ? 5 : 1,
    closeGates: number < 15 ? 1 : features ? 3 : 2,
    obstacles: early ? 0 : number <= 14 ? 2 : 3,
    greed: number > 14,
    arms,
    features,
    foes: foesFor(number),
  };
}

export interface GeneratedLevel {
  readonly data: LevelData;
  /** The route the level was built for. */
  readonly route: readonly GateWay[];
  /** Names of the gate and target blocks, section by section. */
  readonly blocks: readonly (readonly [gates: string, targets: string])[];
  /** The weapon gates, `at` counted from 0. */
  readonly arms: readonly (ArmsGate & { readonly at: number })[];
  /** The attempt that made it, from 0. */
  readonly attempt: number;
  readonly check: LevelCheck;
  /** The same for a player who changes sides only `LATE_LEAD` seconds before each gate. */
  readonly lateCheck: LevelCheck;
}

/** Generates level `number`: tries until an attempt passes the checks. Takes far longer than a frame. */
export function generateLevel(number: number, seed = number): GeneratedLevel {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const level = attemptLevel(number, seed, attempt);
    if (level) return level;
  }
  throw new Error(`no fair level ${number} with seed ${seed} in ${MAX_ATTEMPTS} attempts`);
}

/** One attempt of `generateLevel`: the level, or null if it was not good enough. */
export function attemptLevel(number: number, seed: number, attempt: number): GeneratedLevel | null {
  const rules = difficulty(number);
  const draft = draftLevel(number, rules, createRandom(mixSeed(number, seed, attempt)));
  if (!draft) return null;
  const level = loadLevel(draft.data);
  if (hordeOnObstacle(level.track)) return null;
  const check = checkLevel(level);
  if (!isFair(rules, draft.route, check) || !isDangerous(check, draft.data) || !isClear(draft, check)) return null;
  const [mostWins, mostChance] = EASIEST[mixed(number)] ?? [Infinity, 1];
  if (check.wins > mostWins || winChance(check, draft.route) > mostChance) return null;
  if (worstSmallMistake(level, draft.route, check.best!.army) > MAX_SWING) return null;
  const lateCheck = checkLevel(level, { switchLead: LATE_LEAD });
  if (!isFair(rules, draft.route, lateCheck)) return null;
  if (!isWorthBuying(level, draft, check)) return null;
  // Whoever keeps losing gets smaller hordes (#40): the first step has to make a difference already.
  const helped = { ...level, track: withSmallerHordes(level.track, DEFEAT_HELP.perDefeat) };
  if (checkLevel(helped).wins <= check.wins) return null;
  // Whoever bought the MP must not get stuck either.
  if (!checkLevel(level, { startWeapon: 'mp' }).beatable) return null;
  // The checker's army glides past obstacles, the real one jumps: a route that hangs on that is too close.
  const fine = check.routes.every(({ outcome, sides }) => {
    const played = replay(level, sides);
    if (outcome !== 'victory') return played.outcome !== 'victory';
    return played.outcome === 'victory' && played.longestGap <= MAX_GAP_SECONDS && played.obstacleLosses === 0;
  });
  if (!fine || replay(level, draft.route).army !== check.best!.army) return null;
  return { ...draft, attempt, check, lateCheck };
}

/**
 * Winnable in more than one way, but not in too many, and the planned route is
 * the best one: everything in the level was measured on it.
 */
function isFair({ minWins, maxWins }: Difficulty, route: readonly GateWay[], { wins, best }: LevelCheck): boolean {
  return best !== null && wins >= minWins && wins <= maxWins && best.sides.every((side, i) => side === route[i]);
}

/** The other choice at each weapon gate leaves clearly fewer soldiers, whatever the player does at the other gates, or loses. */
function isClear({ route, arms }: Draft, { routes, best }: LevelCheck): boolean {
  return arms.every(({ at }) => routes.every((r) => r.sides[at] === route[at] || r.outcome !== 'victory' || r.army < CLEARLY_LESS * best!.army));
}

/** True if a horde waits on an obstacle where the player can see it: soldiers standing over an abyss look wrong. */
function hordeOnObstacle(track: Track): boolean {
  return trackEnemies(track).some((g) => {
    // Archers wait, too, though they never set off.
    if (g.speed > 0 && (g.wake === undefined || g.wake >= SEEN_AHEAD)) return false;
    const half = groupHalfLength(g.count, FORMATION_SPACING);
    return trackObstacles(track).some((o) => {
      const { distance, depth } = obstacleReach(o);
      return Math.abs(distance - g.z) <= half + depth / 2;
    });
  });
}

/**
 * How likely someone wins who takes the right way at each gate with probability
 * `RIGHT_GATE`, and the wrong one otherwise.
 */
export function winChance({ routes }: Pick<LevelCheck, 'routes'>, route: readonly GateWay[]): number {
  return routes
    .filter(({ outcome }) => outcome === 'victory')
    .reduce((sum, { sides }) => sum + sides.reduce((chance, side, i) => chance * (side === route[i] ? RIGHT_GATE : 1 - RIGHT_GATE), 1), 0);
}

/**
 * Hard for someone who has bought nothing, clearly easier with a few upgrades but
 * still no walkover, and even then the boss is a fight, on their best route as
 * on the planned one, whatever they take at one of the weapon gates (#146, #171).
 */
export function isWorthBuying(level: Level, { route, arms }: Pick<Draft, 'route' | 'arms'>, check: LevelCheck): boolean {
  const armed = arms.map(({ at }) => at);
  /** The planned route with at most one other choice, at a weapon gate. */
  const near = (sides: readonly GateWay[]) => {
    const wrong = sides.flatMap((side, i) => (side === route[i] ? [] : [i]));
    return wrong.length === 0 || (wrong.length === 1 && armed.includes(wrong[0]!));
  };
  const toTheBoss = level.track.sections.reduce((sum, { length }) => sum + length, 0) / RUN_SPEED;
  const chance = winChance(check, route);
  if (chance < LEAST_CHANCE) return false;
  const tankless = trackCrates(level.track).some((c) => c.content.kind === 'tank') ? withoutTanks(level) : null;
  if (tankless && winChance(checkLevel(tankless), route) >= TANKLESS * chance) return false;
  return PLAYERS_WITH_UPGRADES.every(({ upgrades, least, most }) => {
    const { extraSoldiers, startWeapon, boost } = upgradeEffects(upgrades);
    const start = { startArmy: level.startArmy + extraSoldiers, startWeapon, boost };
    const helped = checkLevel(level, start);
    const tooFast = helped.routes.some(
      (r) => r.outcome === 'victory' && r.seconds - toTheBoss < LEAST_BOSS_SECONDS && (r.sides === helped.best!.sides || near(r.sides)),
    );
    const chance = winChance(helped, route);
    if (tooFast || chance < least || chance > most) return false;
    return !tankless || winChance(checkLevel(tankless, start), route) < TANKLESS * chance;
  });
}

/** The level with a single soldier in the crates instead of a tank. */
export function withoutTanks(level: Level): Level {
  const sections = level.track.sections.map((s) => ({
    ...s,
    ...(s.crates && { crates: s.crates.map((c) => (c.content.kind === 'tank' ? { ...c, content: soldiers(1) } : c)) }),
  }));
  return { ...level, track: { ...level.track, sections } };
}

/** Most routes end before the boss: the way there is the hard part, not only the last fight. */
function isDangerous({ routes }: LevelCheck, { sections }: LevelData): boolean {
  const toTheBoss = sections.reduce((sum, { length = DEFAULT_SECTION_LENGTH }) => sum + length, 0) / RUN_SPEED;
  return routes.filter((r) => r.outcome === 'defeat' && r.seconds < toTheBoss).length > routes.length / 2;
}

type Draft = Pick<GeneratedLevel, 'data' | 'route' | 'blocks' | 'arms'>;

/** Draws and measures a level; null if the blocks do not work out. Not checked yet. */
function draftLevel(number: number, rules: Difficulty, random: () => number): Draft | null {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const between = (min: number, max: number) => min + (max - min) * random();

  // What each section is there for.
  const last = rules.sections - 1;
  const gateRoles: GateRole[] = Array.from({ length: rules.sections }, (_, i) => (i === 0 ? 'opening' : 'growth'));
  const targetRoles: TargetRole[] = gateRoles.map((_, i) => (i === 0 ? 'start' : i === last ? 'end' : 'middle'));
  // Every charge makes a lead or lag about 1.45 times as big, and one of 8 % before the boss already costs
  // or saves a strike. A + at the end shrinks what came before, so small mistakes do not add up (#146).
  if (rules.features) gateRoles[last] = 'plus';
  const arms = drawArms(rules, gateRoles, targetRoles, random);
  if (!arms) return null;
  for (let n = 0; n < rules.shootingGates; n++) if (assign(gateRoles, 'growth', 'shoot', arms.first + 1, random) < 0) return null;
  // The weapon gate leaves less room to grow, so not every level has a red pair as well.
  if (!rules.features && random() < 0.5) assign(gateRoles, 'growth', 'red', 2, random);
  const features = rules.features && drawFeatures(rules.features, gateRoles, targetRoles, random);
  if (rules.features && !features) return null;

  const close = new Set<number>();
  /** Beside a gliding gate and at a weapon gate the wrong way is always a clear mistake, and the first gate has a rule of its own. */
  const single = (i: number) => ['opening', 'catch', 'dodge', 'arms'].includes(gateRoles[i]!);
  while (close.size < Math.min(rules.closeGates, gateRoles.filter((_, i) => !single(i)).length)) {
    const i = Math.floor(random() * rules.sections);
    if (!single(i)) close.add(i);
  }

  /** The half of the bridge the army runs on to each gate. */
  const route = Array.from({ length: rules.sections }, (): GateSide => (random() < 0.5 ? 'left' : 'right'));
  const obstacles = drawObstacles(number, rules, route, random);
  const foes = drawFoes(rules.foes, targetRoles, obstacles, random);
  if (!foes) return null;

  // The army that has to stand before the boss, and how it gets there.
  const armyAtBoss = (rules.features ? FEATURE_ARMY : 1) * rules.army;
  // Missing a gate that multiplies a lot costs the level, whatever the player has bought. So it only does where little else can.
  const smallCatch = gateRoles.filter((r) => r === 'growth').length > 1;
  const growthTo = (army: number, from: number): number => {
    const left = gateRoles.slice(from);
    const count = (role: GateRole) => left.filter((r) => r === role).length;
    const soldiers = [...arms.gates].filter(([at, gate]) => at >= from && !gate.take).length;
    const rest = SOLDIERS_GROWTH ** soldiers * (1 - rules.fightLoss) ** left.length * RED_GROWTH ** count('red') * SHOOT_GROWTH ** count('shoot') * 2.7 ** count('plus') * (smallCatch ? 1.5 ** count('catch') : 1);
    return (armyAtBoss / (army * rest)) ** (1 / Math.max(1, count('growth') + (smallCatch ? 0 : count('catch'))));
  };

  /** The army right before the next gate, on the planned route. */
  let army: StretchArmy = { count: 1, weapon: STARTING_WEAPON, stage: 1, tanks: [], boost: NO_BOOST };
  let lateHits = 0;
  let fallen = 0;
  let fights = 0;
  const blocks: [string, string][] = [];
  const sections: SectionPlan[] = [];
  const ways: GateWay[] = [];
  /** His HP follow from the army in the end. */
  let boss: BossPlan = { hp: 1000, strikeInterval: rules.strikeInterval };
  /** The level as far as it is built, with empty sections for the rest. */
  const plan = () => {
    const rest = Array.from({ length: rules.sections - sections.length }, (): SectionPlan => ({ left: mul(1), right: mul(1) }));
    return planLevel(`Level ${number}`, SECTION_LENGTH, boss, [...sections, ...rest]);
  };
  /** Army size behind the gate; a shooting gate has got every shot it could. */
  const through = (gate: Gate) => applyGate(army.count, gate.op === 'shoot' ? hitShootingGate(gate, lateHits) : gate);
  /** Draws the gate of section `i` and what stands behind it, for the army as it is now. Null if they do not fit it. */
  const drawSection = (i: number) => {
    const role = gateRoles[i]!;
    let growth = Math.min(MAX_GROWTH, growthTo(army.count, i) * (i === last ? 1 : between(0.8, 1.3)));
    if (role === 'opening') growth = between(7, MAX_GROWTH);
    else if (role === 'catch' && smallCatch) growth = between(...SMALL_CATCH);
    else if (role === 'plus') growth = between(...PLUS_GROWTH);
    else if (role === 'shoot' && i < last) growth = between(2, 4);
    const side = route[i]!;
    let good: Gate;
    /** null: beside a gliding gate there is none. */
    let bad: Gate | null = null;
    let name: string;
    if (role === 'catch' || role === 'dodge') {
      const block = pick(GLIDE_BLOCKS.filter((b) => b.role === role && b.from <= number));
      name = block.name;
      good = block.build({ army: army.count, growth, random });
    } else if (role === 'arms') {
      const { weapon, take } = arms.gates.get(i)!;
      const [least, most] = take ? SOLDIERS_BESIDE_WEAPON[weapon] : SOLDIERS_BEFORE_WEAPON;
      const times = between(least, most);
      // As × only where that is a whole number.
      const soldiers: Gate = random() < 0.5 && times >= 1.8 ? mul(Math.round(times)) : add(round2(army.count * (times - 1)));
      const arm: Gate = { op: 'weapon', weapon };
      name = `Arms: ${take ? `${weapon}, not` : `not ${weapon} but`} ${soldiers.op} ${soldiers.value}`;
      [good, bad] = take ? [arm, soldiers] : [soldiers, arm];
    } else {
      const [least, most] = role === 'opening' ? OPENING_RIVAL : close.has(i) ? CLOSE_RIVAL : CLEAR_RIVAL;
      const rival = between(least, most);
      const context = { army: army.count, growth, hits: lateHits, rival, random };
      const fitting = blocksFor(GATE_BLOCKS, number, role).flatMap(({ name, build }) => {
        const gates = build(context);
        // Rounding must not turn the choice around or make a close one clear.
        const share = gates && through(gates.bad) / through(gates.good);
        return share && share >= least && share <= most ? [{ name, gates }] : [];
      });
      if (fitting.length === 0) return null;
      const picked = pick(fitting);
      name = picked.name;
      ({ good, bad } = picked.gates);
    }
    /** `from` behind gate `gate`. */
    const behind = (from: StretchArmy, gate: Gate): StretchArmy =>
      gate.op === 'weapon'
        ? { ...from, weapon: gate.weapon, stage: stageBehindGate(from, gate.weapon) }
        : { ...from, count: applyGate(from.count, gate.op === 'shoot' ? hitShootingGate(gate, lateHits) : gate) };
    const start = role === 'dodge' ? army : behind(army, good);

    const targets = pick(blocksFor(TARGET_BLOCKS, number, targetRoles[i]!));
    const length = i === last ? LAST_LENGTH - GATE_AT : SECTION_LENGTH;
    // The player holds the side of the next gate.
    const way: Way = { length, obstacles: obstacles[i]!, side: route[i + 1] ?? side };
    const foe = foes[i];
    const filled = fillStretch(foe ? withFoe(targets, foe) : targets.parts, start, way, rules, random, features?.[i] ?? STAGE_UP);
    return filled && { role, side, good, bad, name, targets: foe ? `${targets.name}, ${foe.name}` : targets.name, length, filled };
  };
  for (let i = 0; i < rules.sections; i++) {
    let drawn = drawSection(i);
    for (let n = 1; !drawn && n < rules.redraws; n++) drawn = drawSection(i);
    if (!drawn) return null;
    const { role, side, good, bad, name, targets, length, filled } = drawn;
    blocks.push([name, targets]);
    ways.push(bad ? side : role === 'dodge' ? 'past' : 'through');
    const gates = !bad
      ? { gate: good, phase: glidePhase(role === 'dodge' ? opposite(side) : side, i * SECTION_LENGTH + GATE_AT, random) }
      : side === 'left'
        ? { left: good, right: bad }
        : { left: bad, right: good };
    sections.push({ ...gates, crates: filled.crates, groups: filled.groups, obstacles: obstacles[i]! });

    // Go on with the army of the real level: a soldier more or less here would be hundreds at the end.
    lateHits = filled.lateHits;
    ({ army, fallen, fights } = playRoute(plan(), route.slice(0, i + 2), i * SECTION_LENGTH + GATE_AT + length));
    if (army.count === 0) return null;
  }
  // The boss is made to fit the army, so it may be far from the plan.
  const [fewest, highest] = [0.5, 1.8];
  if (army.count < fewest * armyAtBoss || army.count > highest * armyAtBoss) return null;
  if (fallen > MAX_FALLEN * (army.count + fallen) || fallen < MIN_FALLEN * (army.count + fallen) || fights < MIN_FIGHTS) return null;
  boss = {
    hp: steadyBossHp(army, rules),
    strikeInterval: rules.strikeInterval,
    strikeFraction: WEAK_STRIKE_FRACTION,
    strikeAtLeast: round2(army.count * LEAST_STRIKE),
  };
  return { data: plan(), route: ways, blocks, arms: [...arms.gates].map(([at, gate]) => ({ ...gate, at })) };
}

const opposite = (side: GateSide): GateSide => (side === 'left' ? 'right' : 'left');

/**
 * HP with which the boss falls to `army` about halfway between two strikes, after `STRIKES` of them: otherwise a few
 * soldiers more or less would decide over a whole strike. The middle between what an army a little bigger does until
 * then and what a smaller one does until the next strike, as tanks do their damage in big steps. In thousands like
 * all bosses: coarser, and he would no longer fall halfway.
 */
function steadyBossHp(army: StretchArmy, { strikeInterval }: Difficulty): number {
  const weapon = withBoost(stagedWeapon(army.weapon, army.stage), army.boost);
  const damage = (soldiers: number, strikes: number): number => {
    const left = (strike: number) => soldiers * (1 - WEAK_STRIKE_FRACTION) ** strike;
    let sum = 0;
    for (let strike = 0; strike < strikes; strike++) sum += left(strike) * strikeInterval;
    // The tanks arrive with a loaded shell, and one that goes off together with a strike still counts.
    for (let t = 0; t <= strikes * strikeInterval + 1e-9; t += TANK_RELOAD) {
      const strikesBefore = Math.max(0, Math.ceil(t / strikeInterval - 1e-9) - 1);
      sum += tankPower(army.tanks.length, left(strikesBefore)) * TANK_RELOAD;
    }
    return damagePerSecond(sum, weapon);
  };
  const { count } = army;
  return Math.round((damage(count * (1 + BOSS_MARGIN), STRIKES) + damage(count * (1 - BOSS_MARGIN), STRIKES + 1)) / 2000) * 1000;
}

/** Gives a random section from `from` on that has `role` the role `to`: its index, or -1 if there is none. */
function assign<R>(roles: R[], role: R, to: R, from: number, random: () => number, until = roles.length - 1): number {
  const free = roles.flatMap((r, i) => (r === role && i >= from && i <= until ? [i] : []));
  if (free.length === 0) return -1;
  const i = free[Math.floor(random() * free.length)]!;
  roles[i] = to;
  return i;
}

/** Places the weapon gates and crates: changes the roles in place. Null if there is no room. */
function drawArms(
  { arms }: Difficulty,
  gateRoles: GateRole[],
  targetRoles: TargetRole[],
  random: () => number,
): { gates: ReadonlyMap<number, ArmsGate>; first: number } | null {
  const gates = new Map<number, ArmsGate>();
  for (const gate of arms.gates) {
    const i = assign(gateRoles, 'growth', 'arms', gate.from, random, gate.to);
    if (i < 0) return null;
    gates.set(i, gate);
  }
  /** The first one where the planned route takes the weapon: a crate has nothing to improve before. */
  const first = Math.min(...[...gates].flatMap(([i, { take }]) => (take ? [i] : [])));
  for (let n = 0; n < arms.crates; n++) if (assign(targetRoles, 'middle', 'weapon', first, random) < 0) return null;
  return { gates, first };
}

/**
 * Gives every gliding gate and crate of `features` a section of its own: changes the
 * roles in place and returns the crate content per section, or null if there
 * is no room. A tank stands behind the third gate or later: before that
 * it would be worth too much (#29).
 */
function drawFeatures(
  { catches, dodges, crates }: Features,
  gateRoles: GateRole[],
  targetRoles: TargetRole[],
  random: () => number,
): (CrateContent | undefined)[] | null {
  for (let n = 0; n < dodges; n++) if (assign(gateRoles, 'growth', 'dodge', 2, random) < 0) return null;
  for (let n = 0; n < catches; n++) if (assign(gateRoles, 'growth', 'catch', 1, random) < 0) return null;

  const contents: (CrateContent | undefined)[] = [];
  for (const content of crates) {
    const from = content.kind === 'tank' ? 2 : 1;
    const i = assign(targetRoles, 'middle', 'feature', from, random);
    if (i < 0) return null;
    contents[i] = content;
  }
  return contents;
}

/** Gives every block of `foes` a section of its own, none of them the first or the last; null if there is no room. */
function drawFoes(
  foes: readonly FoeBlock[],
  targetRoles: readonly TargetRole[],
  obstacles: readonly (readonly ObstaclePlan[])[],
  random: () => number,
): (FoeBlock | undefined)[] | null {
  const placed: (FoeBlock | undefined)[] = [];
  for (const foe of foes) {
    const stands = foe.name !== 'runners';
    const free = targetRoles.flatMap((role, i) => {
      // Who stands there from the start needs the room an obstacle right before the next gate takes.
      const taken = stands && obstacles[i]!.some(({ after }) => after > OBSTACLE_AFTER[1]);
      return role === 'start' || role === 'end' || i > (foe.until ?? Infinity) || placed[i] || taken ? [] : [i];
    });
    if (free.length === 0) return null;
    placed[free[Math.floor(random() * free.length)]!] = foe;
  }
  return placed;
}

/** The phase with which a gliding gate is well on `side` of the bridge as the army gets to it at `distance`, on its way out or back. */
function glidePhase(side: GateSide, distance: number, random: () => number): number {
  const [min, max] = GLIDE_X;
  const amplitude = DEFAULT_TRACK_WIDTH / 4;
  const out = Math.asin((min + (max - min) * random()) / amplitude) / (2 * Math.PI);
  const cycle = (random() < 0.5 ? out : 0.5 - out) + (side === 'left' ? 0.5 : 0);
  const phase = cycle - distance / RUN_SPEED / DEFAULT_GLIDE_PERIOD;
  return round3(phase - Math.floor(phase)) % 1;
}

/**
 * The obstacles behind each gate, by the rules of `difficulty`. They only ask
 * for skill: whoever dodges in time loses nobody, so the armies and hordes are
 * planned as if they were not there.
 */
function drawObstacles(number: number, rules: Difficulty, route: readonly GateSide[], random: () => number): readonly (readonly ObstaclePlan[])[] {
  const take = <T>(list: T[]): T => list.splice(Math.floor(random() * list.length), 1)[0]!;
  const free = Array.from({ length: rules.sections - 2 }, (_, i) => i + 1);
  const blocks = obstaclesFor(number);
  let left = [...blocks];
  const placed = Array.from({ length: rules.sections }, (): ObstaclePlan[] => []);
  for (let n = 0; n < rules.obstacles; n++) {
    const i = take(free);
    if (left.length === 0) left = [...blocks];
    const { kind, x } = take(left);
    const { depth, travel, period } = OBSTACLE_DEFAULTS[kind];
    const greed = rules.greed && n === 0;
    const [min, max] = OBSTACLE_AFTER;
    const end = depth / 2 + (kind === 'roller' ? travel : 0);
    const after = greed ? SECTION_LENGTH - OBSTACLE_GATE_GAP - end : min + Math.floor(random() * (max - min + 1));
    const side = greed ? route[i + 1]! : random() < 0.5 ? 'left' : 'right';
    // The hammer comes down as the middle of the army is below it: so it hits small armies, too.
    const cycles = (i * SECTION_LENGTH + GATE_AT + after) / RUN_SPEED / period;
    const phase = kind === 'hammer' ? { phase: round3(1 - (cycles % 1)) % 1 } : {};
    placed[i]!.push({ kind, after, x: side === 'left' ? -x : x, ...phase });
  }
  return placed;
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Plays the gates in `route` and stops right before `distance`: the army then,
 * how many fights there were and how many soldiers fell in them. `route` names the next gate, too, if
 * there is one: that is where the army is on its way to at the end.
 */
function playRoute(data: LevelData, route: readonly GateSide[], distance: number): { army: StretchArmy; fallen: number; fights: number } {
  const { track, boss } = loadLevel(data);
  const level = createLevelRun(track, data.startArmy, STARTING_WEAPON, boss, RUNNER_CONFIG);
  const step = RUN_SPEED * LOGIC_STEP;
  let fallen = 0;
  let fights = 0;
  const runTo = (target: number, side: GateSide): void => {
    const steps = Math.round((target - level.army.distance) / step);
    const x = side === 'left' ? -LANE : LANE;
    stepLevel(level, steps * LOGIC_STEP, () => besideObstacles(level, x));
    for (const c of level.contacts) fallen += c.lost;
    for (const a of level.arrowHits) fallen += a.lost;
    fights += level.contacts.length;
  };
  // Like the level checker's player: right behind a gate over to the side of the next one.
  route.forEach((side, i) => {
    const gate = level.gatePairs[i]!.distance;
    if (gate < distance) runTo(gate + step, side);
  });
  runTo(distance - step, route.at(-1)!);
  return { army: stretchArmy(level), fallen, fights };
}

interface StretchArmy {
  readonly count: number;
  readonly weapon: WeaponId;
  readonly stage: number;
  readonly tanks: readonly Tank[];
  readonly boost: WeaponBoost;
}

const stretchArmy = ({ army, armament }: LevelRun): StretchArmy => ({
  count: army.count,
  weapon: armament.weapon,
  stage: armament.stage,
  tanks: army.tanks.map((t) => ({ ...t })),
  boost: armament.boost,
});

/** What is left of the army at the end of a stretch, right before the next gate, and what happened on it. */
interface StretchEnd extends StretchArmy {
  /** Soldiers each group took, in the fight or with arrows (0: shot down in time); a mixed group has an entry per part. */
  readonly lost: readonly number[];
  /** The army ran into a crate. */
  readonly bounced: boolean;
  /** Shots the gate at the end gets if the army comes to its side `LATE_LEAD` seconds ahead. */
  readonly lateHits: number;
}

/** The way from one gate to the next. */
interface Way {
  readonly length: number;
  readonly obstacles: readonly ObstaclePlan[];
  /** The side of the gate at the end that the planned route takes. */
  readonly side: GateSide;
}

interface Stretch {
  readonly groups: readonly (GroupPlan | MixPlan)[];
  readonly crates: readonly CratePlan[];
  readonly lateHits: number;
}

/**
 * Puts the targets of a block behind a gate, one after the other, each as
 * strong as the army `start` can take. `special`: what a crate holds that has
 * no soldiers. Null if the army is too small for one.
 */
function fillStretch(
  parts: readonly TargetPart[],
  start: StretchArmy,
  way: Way,
  rules: Difficulty,
  random: () => number,
  special: CrateContent,
): Stretch | null {
  const armed = start.weapon !== STARTING_WEAPON;
  const waveSpeed = armed ? (random() < 0.5 ? 5 : 6) : start.count < 20 ? 3 : 4;
  const chargeSpeed = armed ? 28 : 22;
  let side = random() < 0.5 ? -1 : 1;
  const groups: (GroupPlan | MixPlan)[] = [];
  const crates: CratePlan[] = [];
  const play = (more: { group?: GroupPlan | MixPlan; crate?: CratePlan }): StretchEnd =>
    playStretch(start, way, more.group ? [...groups, more.group] : groups, more.crate ? [...crates, more.crate] : crates, false);
  /** Whether `group`, or the part of a mixed one that is `fromEnd` from its last, costs the army at most `share`. */
  const bearable = (group: GroupPlan | MixPlan, share = rules.fightLoss, fromEnd = 1): boolean => {
    const { count: left, lost } = play({ group });
    return lost.at(-fromEnd)! <= share * (left + lost.at(-fromEnd)!);
  };
  // No army shoots down more than this while a target is in range.
  const gun = withBoost(stagedWeapon(start.weapon, start.stage), start.boost);
  const shooters = start.count + tankPower(start.tanks.length, start.count);
  const shieldAt = (speed: number): number => Math.max(SHIELD_ENEMY_HP, armed ? shieldHp(gun, speed, shooters / start.count) : 0);
  const seconds = gun.range / 7.5;
  const most = Math.ceil(shooters * Math.max(3, gun.fireRate * blastEnemies(gun)) * seconds) + 10;
  const mostHp = Math.ceil(shooters * Math.max(3, gun.fireRate * gun.damage) * seconds) + 10;

  const archers = Math.round(start.count * ARCHERS);

  for (const part of parts) {
    side = -side;
    if (part.kind === 'crate') {
      const content = part.content === 'soldiers' ? soldiers(round2(start.count * 0.3)) : special;
      const crate = (hp: number): CratePlan => ({ after: part.after, x: 1.2 * side, hp, content });
      const hp = largest(mostHp, (n) => !play({ crate: crate(n) }).bounced);
      if (hp === 0) return null;
      crates.push(crate(Math.max(1, Math.round(hp * rules.pressure * (content.kind === 'tank' ? TANK_CRATE_EASE : CRATE_EASE)))));
    } else if (part.kind === 'wave') {
      const group = (count: number): GroupPlan => ({ meet: part.meet + OFF_GRID, count, speed: waveSpeed, x: 0.8 * side });
      const count = largest(most, (n) => play({ group: group(n) }).lost.at(-1) === 0);
      if (count === 0) return null;
      groups.push(group(Math.max(1, Math.round(count * (start.count < SMALL_ARMY ? SMALL_ARMY_PRESSURE : rules.pressure)))));
    } else if (part.kind === 'archers') {
      const group = (count: number): GroupPlan => ({ meet: part.meet + OFF_GRID, count, speed: TYPE_SPEED.archer, x: 0.8 * side, type: 'archer' });
      const count = largest(archers, (n) => bearable(group(n), ARROW_LOSS));
      if (count < LEAST_ARCHERS) return null;
      groups.push(group(count));
    } else if (part.kind === 'mix') {
      const counts = new Map<MixPart, number>();
      const plan = (): MixPlan | null =>
        mixPlan(part.of.flatMap((kind) => (counts.has(kind) ? [mixPart(kind, counts.get(kind)!, shieldAt)] : [])), 0.8 * side);
      // In the order they are shot at: whoever comes first takes fire off those behind. All of them again with the others
      // in place, because every part moves the whole group and with it the moment it sets off.
      const order = MIX_ORDER.filter((k) => part.of.includes(k));
      for (const kind of [...order, ...order]) {
        const count = largest(kind === 'archers' ? archers : most, (n) => {
          counts.set(kind, n);
          const group = plan();
          const behind = part.of.slice(part.of.indexOf(kind)).filter((k) => counts.has(k)).length;
          return group !== null && bearable(group, kind === 'archers' ? MIX_ARROW_LOSS : MIX_SHARE * rules.fightLoss, behind);
        });
        if (count < (kind === 'archers' ? LEAST_ARCHERS : 1)) return null;
        counts.set(kind, count);
      }
      const group = plan();
      if (!group) return null;
      groups.push(group);
    } else {
      const speed = part.kind === 'runners' ? TYPE_SPEED.runner : chargeSpeed;
      const group = (count: number): GroupPlan => ({
        meet: part.meet + OFF_GRID,
        count,
        speed,
        x: 0.8 * side,
        hp: shieldAt(speed),
        ...(part.kind === 'runners' ? { type: 'runner' } : {}),
      });
      const count = largest(most, (n) => bearable(group(n), rules.fightLoss * ((part.kind === 'charge' && part.share) || 1)));
      if (count === 0) return null;
      groups.push(group(count));
    }
  }
  return { groups, crates, lateHits: playStretch(start, way, groups, crates).lateHits };
}

/** `count` enemies of one kind for a mixed group; `shieldAt`: how thick a shield has to be at a speed. */
function mixPart(kind: MixPart, count: number, shieldAt: (speed: number) => number): EnemyPartData {
  if (kind === 'archers') return { count, type: 'archer' };
  if (kind === 'runners') return { count, type: 'runner', hp: MIX_THICKNESS * shieldAt(TYPE_SPEED.runner) };
  return { count, speed: MIX_SHIELD_SPEED, hp: MIX_THICKNESS * shieldAt(MIX_SHIELD_SPEED) };
}

/** `mix` as close to the next gate as there is room, or null if it is too long. */
function mixPlan(mix: readonly EnemyPartData[], x: number): MixPlan | null {
  const halves = mix.map(({ count }) => groupHalfLength(count, FORMATION_SPACING));
  const front = MIX_ROOM[1] - 2 * halves.reduce((sum, half) => sum + half, 0) - MIX_GAP * (mix.length - 1);
  return front < MIX_ROOM[0] ? null : { after: round3(front + halves[0]!) + OFF_GRID, wake: MIX_WAKE, x, mix };
}

/**
 * HP of a shield of which a soldier with `weapon` breaks `SHIELDS_PER_SOLDIER`
 * while a horde storms at him with `speed`: a whole number of hits, and a bit
 * less than their damage, so that rounding never asks for one more. `power`: how
 * many times his shots there are, with the tanks.
 */
export function shieldHp(weapon: Weapon, speed: number, power = 1): number {
  const shots = (power * weapon.fireRate * (weapon.range - CHARGE_CONTACT)) / (speed + RUN_SPEED);
  const hits = Math.ceil((shots * Math.max(blastEnemies(weapon), 1)) / SHIELDS_PER_SOLDIER);
  return Math.max(2, Math.floor(hits * weapon.damage));
}

/** The largest number from 1 to `max` (within 1 %) for which `ok` holds, 0 if there is none. `ok` must not become true again further up. */
function largest(max: number, ok: (n: number) => boolean): number {
  if (!ok(1)) return 0;
  let low = 1;
  let high = max;
  while (high - low > Math.max(1, low * 0.01)) {
    const middle = Math.floor((low + high) / 2);
    if (ok(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * Plays the stretch from one gate to right before the next one with the real
 * game logic: an army `start` on its way past `groups` and `crates`. Stretches
 * do not touch each other, because the first target behind a gate comes into
 * range only after the gate and the last one is decided before the next gate.
 * The player comes to the side of the next gate late, but dodges every obstacle.
 * Unless `toTheEnd`, it stops as soon as nothing is left to shoot at or fight.
 */
function playStretch(
  start: StretchArmy,
  { length, obstacles, side }: Way,
  groups: readonly (GroupPlan | MixPlan)[],
  crates: readonly CratePlan[],
  toTheEnd = true,
): StretchEnd {
  // Takes every shot that is left over, from its own side only.
  const last: Gate = { op: 'shoot', value: -1e9, max: 1 };
  const none: Gate = { op: 'mul', value: 1 };
  const inits = groups.flatMap((group): EnemyGroupInit[] => {
    if ('mix' in group) return buildEnemies(mixedGroup(group, 0), 0);
    const { meet, speed, x = 0, ...rest } = group;
    return [{ ...rest, z: meet * (1 + speed / RUN_SPEED), x, speed }];
  });
  const level = createLevelRun(
    {
      width: DEFAULT_TRACK_WIDTH,
      sections: [
        {
          length,
          gatePair: { distance: length, left: side === 'left' ? last : none, right: side === 'left' ? none : last },
          obstacles: obstacles.map(({ after, ...o }) => ({ ...OBSTACLE_DEFAULTS[o.kind], phase: 0, ...o, z: after })),
          crates: crates.map(({ after, x = 0, hp, content }) => ({ z: after, x, width: DEFAULT_CRATE_WIDTH, hp, content })),
          enemies: inits,
        },
      ],
      finale: { length: 20 },
    },
    start.count,
    start.weapon,
    { hp: 1, strikeInterval: 1, strike: { kind: 'fraction', fraction: 0 } },
    RUNNER_CONFIG,
    start.boost,
  );
  level.armament.stage = start.stage;
  level.army.tanks.push(...start.tanks.map((t) => ({ ...t })));
  const lost = inits.map(() => 0);
  let bounced = false;
  const play = (seconds: number, x: number): void => {
    stepLevel(level, seconds, () => besideObstacles(level, x));
    for (const c of level.contacts) lost[c.index]! += c.lost;
    for (const a of level.arrowHits) lost[a.index]! += a.lost;
    bounced ||= level.bounces.length > 0;
  };
  const seconds = length / RUN_SPEED - 2 * LOGIC_STEP;
  const lane = side === 'left' ? -LANE : LANE;
  const { crates: standing, enemies } = level.field;
  const decided = () => standing.every((c) => c.status !== 'standing') && enemies.every((g, i) => (g.count === 0 || level.fought[i] === 1) && g.arrows === 0);
  if (toTheEnd) {
    play(seconds - LATE_LEAD + CROSSING, -lane);
    play(LATE_LEAD - CROSSING, lane);
  } else {
    for (let t = 0; t < seconds && !decided(); t += 0.25) play(Math.min(0.25, seconds - t), -lane);
  }
  return {
    ...stretchArmy(level),
    lost,
    bounced,
    lateHits: level.gates.shooting[0]!.gate.value + 1e9,
  };
}
