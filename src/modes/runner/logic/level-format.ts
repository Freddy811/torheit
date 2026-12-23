/**
 * The level data format and its loader (GDD "Level-Design und Schwierigkeit",
 * "Aufbau einer Strecke").
 *
 * A level is plain data (a TypeScript object or parsed JSON) so new levels
 * need no code changes. `loadLevel` checks it and builds the track model
 * (`Track` with `GatePair`s, `Crate`s, `EnemyGroupInit`s and `Obstacle`s) plus the boss.
 *
 * Format (all positions in track units; `at` is measured forward from the
 * start of its own section, `x` laterally from the track centre, negative
 * is left):
 *
 * ```ts
 * const level: LevelData = {
 *   name: 'Level 1',                 // optional, shown in error messages
 *   startArmy: 1,                    // soldiers at the start, integer ≥ 1
 *   width: 7,                        // optional, track width, default 7
 *   sections: [                      // 3 to 8 sections, one after another
 *     {
 *       length: 60,                  // optional, default 60
 *       gates: {                     // the section's gate pair (required)
 *         at: 30,                    // optional, default length / 2; 0 < at < length
 *         left: { op: 'add', value: 20 },   // op: add | sub | mul | div, value: integer > 0
 *         right: { op: 'mul', value: 3 },
 *         // or a shooting gate: { op: 'shoot', value: -10, max: 25 }, value: start < 0, max > 0
 *         // or a weapon gate: { op: 'weapon', weapon: 'machineGun' }, weapon: one of WEAPON_IDS
 *         splitX: 0,                 // optional divider between the gates
 *         // or, instead of left and right, a single gliding gate:
 *         // gate: { op: 'mul', value: 3 },  // any of the gates above
 *         // phase: 0.25,            // optional, share of the period it is ahead, in [0, 1), default 0
 *         // period: 6,              // optional, seconds there and back, default 6
 *         // width: 3.5,             // optional, default half the track
 *         // amplitude: 1.75, x: 0,  // optional, way to each side of x; default from edge to edge
 *       },
 *       crates: [                    // optional; 0 ≤ at < length
 *         { at: 45, x: 0, hp: 30, content: { kind: 'weapon' } }, // the army's weapon rises one stage
 *         { at: 50, hp: 200, width: 1.6, content: { kind: 'soldiers', amount: 10 } },
 *         { at: 55, hp: 90, content: { kind: 'tank' } }, // at most 2 per level
 *         { at: 58, hp: 60, content: { kind: 'boost', boost: 'fireRate' } }, // or 'damage', 'range'; at most 2 of each per level
 *       ],
 *       enemies: [                   // optional; at ≥ 0, may lie beyond the section
 *         { at: 10, x: -1.5, count: 40, speed: 2, hp: 1 },
 *         { at: 50, count: 80, speed: 20, wake: 45 }, // optional wake: stands until the army is this close
 *         { at: 55, count: 30, type: 'runner', wake: 60 }, // or 'archer'; speed is optional then (TYPE_SPEED)
 *         // a mixed group (#45): its parts from front to back, each a group of its own close behind the
 *         // one before; at and wake are those of the first part, and all set off together
 *         { at: 40, x: 0, wake: 50, mix: [{ count: 9, speed: 4, hp: 5 }, { count: 12, type: 'archer' }] },
 *       ],
 *       obstacles: [                 // optional; kind: saw | hammer | abyss | roller
 *         { kind: 'saw', at: 25, x: 2.5 },  // size and movement of the kind (OBSTACLE_DEFAULTS)
 *         { kind: 'hammer', at: 40, x: -2.5, width: 1.8, depth: 1.8, period: 1.2, phase: 0.5 },
 *         { kind: 'roller', at: 45, x: 2.5, travel: 2 }, // travel: only saw (sideways) and roller (along)
 *       ],
 *     },
 *     // … more sections
 *   ],
 *   finale: {
 *     length: 20,                    // optional, default 20; the army stops at its end
 *     boss: { hp: 300, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } },
 *   },
 * };
 * ```
 *
 * Enemy groups without `wake` walk towards the army from the moment the level
 * starts: a group at absolute z with speed v meets an army running at 10 units/s at
 * about z·10/(10+v). That is why their `at` may lie past the end of their
 * section. Past the end of the bridge they would walk on air: let them wait
 * on the bridge with `wake` instead (#110).
 *
 * Every army can pass every obstacle without a loss, and `loadLevel` insists on
 * it (`validateObstacles`): an obstacle leaves room for the widest army on one
 * side, movement included, so on a bridge of width 7 it reaches in at most
 * about 2 from the edge. Two obstacles on opposite sides are far enough apart
 * to change sides in between, and none reaches the army at the start or while
 * it fights the boss. The next gate comes at least `OBSTACLE_GATE_GAP` behind
 * an obstacle, so both its gates can be reached without a loss (#135). As the
 * army always runs at the same speed, it meets a hammer at the same point of
 * its cycle each time.
 *
 * A gliding gate is also met at the same point of its way each time. There
 * every army, also the widest, must be able to go through it and past it
 * (`validateGlides`): a wide army moves its centre only about 1 to each side,
 * so the gate is never right in the middle of the bridge at that moment.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { validateBossConfig, type BossConfig } from './boss.ts';
import type { Crate, CrateContent } from '../../../core/logic/crates.ts';
import { ENEMY_TYPES, TYPE_SPEED, groupHalfLength, isEnemyType, type EnemyGroupInit, type EnemyType } from '../../../core/logic/enemies.ts';
import { glideX, type GatePair, type GateRow, type GlidingGate } from '../../../core/logic/gate-pairs.ts';
import type { Gate, GateOp } from '../../../core/logic/gates.ts';
import {
  FIGURE_RADIUS,
  OBSTACLE_DEFAULTS,
  obstacleReach,
  type Obstacle,
  type ObstacleKind,
} from '../../../core/logic/obstacles.ts';
import { MAX_FIGURES, formationFor } from '../../../core/logic/formation.ts';
import { DODGE_SECONDS, DODGE_SLACK, RUNNER_CONFIG } from './runner-config.ts';
import type { Track, TrackSection } from './track.ts';
import { MAX_TANKS } from '../../../core/logic/tanks.ts';
import { BOOST_KINDS, WEAPON_IDS, isBoostKind, isWeaponId } from '../../../core/logic/weapons.ts';

export const MIN_SECTIONS = 3;
export const MAX_SECTIONS = 8;
export const DEFAULT_TRACK_WIDTH = 7;
export const DEFAULT_SECTION_LENGTH = 60;
export const DEFAULT_FINALE_LENGTH = 20;
export const DEFAULT_CRATE_WIDTH = 1.6;
/**
 * From the end of all the ground an obstacle ever covers to the next gate
 * line. The rear of the widest army is past the obstacle about 6 before the
 * gate; that leaves every army at least 0.6 s in which it can start to change
 * sides without a loss and still reach the gate (#135, measured for all kinds).
 */
export const OBSTACLE_GATE_GAP = 12;
/** Kept free between two parts of a mixed group. */
export const MIX_GAP = 1.5;
/** A gliding gate takes 3 s from one side to the other. */
export const DEFAULT_GLIDE_PERIOD = 6;

export interface GatePairData {
  /** Forward position inside the section; default half the section length. */
  readonly at?: number;
  readonly left: Gate;
  readonly right: Gate;
  readonly splitX?: number;
}

/** A single gate that slides from side to side, in place of the pair (#25). */
export interface GlidingGateData {
  /** Forward position inside the section; default half the section length. */
  readonly at?: number;
  readonly gate: Gate;
  /** The middle of its way, default the track centre. */
  readonly x?: number;
  /** Default half the track width. */
  readonly width?: number;
  /** How far it moves to each side of `x`; default as far as the track reaches. */
  readonly amplitude?: number;
  /** Seconds there and back, default `DEFAULT_GLIDE_PERIOD`. */
  readonly period?: number;
  /** In [0, 1), default 0: in the middle of its way at the start, moving right. */
  readonly phase?: number;
}

export interface CrateData {
  /** Forward position inside the section. */
  readonly at: number;
  readonly x?: number;
  readonly width?: number;
  readonly hp: number;
  readonly content: CrateContent;
}

interface EnemyPlaceData {
  /** Forward position from the section start; may lie beyond the section. */
  readonly at: number;
  readonly x?: number;
  /** The group stands still until its centre is this close to the army's; default: it walks from the start. */
  readonly wake?: number;
}

/** Who a group, or one part of a mixed group, is made of. */
export interface EnemyPartData {
  readonly count: number;
  /** Required without a type; default `TYPE_SPEED`. */
  readonly speed?: number;
  readonly hp?: number;
  readonly type?: EnemyType;
}

export interface EnemyGroupData extends EnemyPlaceData, EnemyPartData {}

/** Several kinds of enemies close behind each other (#45). `at` and `wake` are those of the first part. */
export interface MixedGroupData extends EnemyPlaceData {
  /** From front to back, at least two. */
  readonly mix: readonly EnemyPartData[];
}

export interface ObstacleData {
  readonly kind: ObstacleKind;
  /** Forward position inside the section. */
  readonly at: number;
  readonly x: number;
  // What is left out comes from `OBSTACLE_DEFAULTS`.
  readonly width?: number;
  readonly depth?: number;
  readonly travel?: number;
  readonly period?: number;
  /** In [0, 1), default 0. */
  readonly phase?: number;
}

export interface SectionData {
  readonly length?: number;
  readonly gates: GatePairData | GlidingGateData;
  readonly crates?: readonly CrateData[];
  readonly enemies?: readonly (EnemyGroupData | MixedGroupData)[];
  readonly obstacles?: readonly ObstacleData[];
}

export interface FinaleData {
  readonly length?: number;
  readonly boss: BossConfig;
}

export interface LevelData {
  readonly name?: string;
  readonly startArmy: number;
  readonly width?: number;
  readonly sections: readonly SectionData[];
  readonly finale: FinaleData;
}

/** A loaded level: everything `createLevelRun` needs besides the weapon and config. */
export interface Level {
  readonly name: string;
  readonly startArmy: number;
  readonly track: Track;
  readonly boss: BossConfig;
  /** Soldiers left on the best route without upgrades, the measure of the bonus stairs (stairs.ts). Only `LEVELS` have it. */
  readonly bestArmy?: number;
}

/** Thrown by `loadLevel`; `problems` lists every problem found, one per entry. */
export class LevelDataError extends Error {
  constructor(
    readonly levelName: string,
    readonly problems: readonly string[],
  ) {
    super(`${levelName} is invalid:\n- ${problems.join('\n- ')}`);
    this.name = 'LevelDataError';
  }
}

const GATE_OPS: readonly GateOp[] = ['add', 'sub', 'mul', 'div', 'shoot', 'weapon'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const show = (v: unknown) => (v === undefined ? 'nothing' : JSON.stringify(v));

/**
 * Checks level data (also untyped, e.g. from JSON) and returns every problem
 * as a readable message with its path, e.g.
 * `sections[1].gates.left.value must be an integer > 0, got 0`.
 * An empty list means the level can be loaded.
 */
export function validateLevel(data: unknown): string[] {
  const problems: string[] = [];
  const fail = (path: string, rule: string, got: unknown) => problems.push(`${path} must be ${rule}, got ${show(got)}`);
  const positive = (path: string, v: unknown) => {
    if (!isNum(v) || v <= 0) fail(path, 'a number > 0', v);
  };
  const optional = (path: string, v: unknown, check: (path: string, v: unknown) => void) => {
    if (v !== undefined) check(path, v);
  };
  const finite = (path: string, v: unknown) => {
    if (!isNum(v)) fail(path, 'a number', v);
  };
  const phase = (path: string, v: unknown) => {
    if (!isNum(v) || v < 0 || v >= 1) fail(path, 'a number in [0, 1)', v);
  };
  const integer = (path: string, v: unknown, min: number) => {
    if (!Number.isInteger(v) || (v as number) < min) fail(path, `an integer ≥ ${min}`, v);
  };

  if (!isObj(data)) {
    problems.push(`level must be an object, got ${show(data)}`);
    return problems;
  }
  optional('name', data.name, (p, v) => {
    if (typeof v !== 'string') fail(p, 'a string', v);
  });
  integer('startArmy', data.startArmy, 1);
  optional('width', data.width, positive);
  const halfWidth = (isNum(data.width) ? data.width : DEFAULT_TRACK_WIDTH) / 2;
  const onTrack = (path: string, v: unknown) => {
    if (!isNum(v) || Math.abs(v) > halfWidth) fail(path, `a number between ${-halfWidth} and ${halfWidth}`, v);
  };

  const sections = data.sections;
  if (!Array.isArray(sections)) {
    fail('sections', 'a list of sections', sections);
  } else {
    if (sections.length < MIN_SECTIONS || sections.length > MAX_SECTIONS) {
      problems.push(`a level needs ${MIN_SECTIONS} to ${MAX_SECTIONS} sections, got ${sections.length}`);
    }
    sections.forEach((s: unknown, i) => validateSection(`sections[${i}]`, s));
    if (problems.length === 0) {
      validateCrateCounts(sections as SectionData[], problems);
      validateObstacles(sections as SectionData[], halfWidth, problems);
      validateGlides(sections as SectionData[], halfWidth, problems);
    }
  }

  const finale = data.finale;
  if (!isObj(finale)) {
    fail('finale', 'an object with the boss', finale);
  } else {
    optional('finale.length', finale.length, (p, v) => {
      if (!isNum(v) || v < 0) fail(p, 'a number ≥ 0', v);
    });
    validateBoss('finale.boss', finale.boss);
  }
  return problems;

  function validateSection(path: string, s: unknown): void {
    if (!isObj(s)) return void fail(path, 'an object', s);
    optional(`${path}.length`, s.length, positive);
    const length = isNum(s.length) && s.length > 0 ? s.length : DEFAULT_SECTION_LENGTH;
    const inSection = (p: string, v: unknown, allowStart: boolean) => {
      const ok = isNum(v) && (allowStart ? v >= 0 : v > 0) && v < length;
      if (!ok) fail(p, `a number in ${allowStart ? '[0' : '(0'}, ${length}) (inside the section)`, v);
    };

    const gates = s.gates;
    if (!isObj(gates)) {
      fail(`${path}.gates`, 'a gate pair (every section has one)', gates);
    } else {
      optional(`${path}.gates.at`, gates.at, (p, v) => inSection(p, v, false));
      if (gates.gate !== undefined) {
        validateGlidingGate(`${path}.gates`, gates);
      } else {
        validateGate(`${path}.gates.left`, gates.left);
        validateGate(`${path}.gates.right`, gates.right);
        optional(`${path}.gates.splitX`, gates.splitX, onTrack);
      }
    }

    optional(`${path}.crates`, s.crates, (p, list) => {
      if (!Array.isArray(list)) return void fail(p, 'a list', list);
      list.forEach((c: unknown, j) => {
        const cp = `${p}[${j}]`;
        if (!isObj(c)) return void fail(cp, 'an object', c);
        inSection(`${cp}.at`, c.at, true);
        optional(`${cp}.x`, c.x, onTrack);
        optional(`${cp}.width`, c.width, positive);
        integer(`${cp}.hp`, c.hp, 1);
        validateContent(`${cp}.content`, c.content);
      });
    });

    optional(`${path}.enemies`, s.enemies, (p, list) => {
      if (!Array.isArray(list)) return void fail(p, 'a list', list);
      list.forEach((g: unknown, j) => {
        const gp = `${p}[${j}]`;
        if (!isObj(g)) return void fail(gp, 'an object', g);
        if (!isNum(g.at) || g.at < 0) fail(`${gp}.at`, 'a number ≥ 0', g.at);
        optional(`${gp}.x`, g.x, onTrack);
        optional(`${gp}.wake`, g.wake, positive);
        if (g.mix === undefined) return validateEnemies(gp, g);
        for (const key of ['count', 'speed', 'hp', 'type']) {
          if (g[key] !== undefined) fail(`${gp}.${key}`, 'left out (every part of a mixed group has its own)', g[key]);
        }
        if (!Array.isArray(g.mix) || g.mix.length < 2) return void fail(`${gp}.mix`, 'a list of at least 2 parts', g.mix);
        g.mix.forEach((part: unknown, k) => {
          const path = `${gp}.mix[${k}]`;
          if (!isObj(part)) return void fail(path, 'an object', part);
          for (const key of ['at', 'x', 'wake']) {
            if (part[key] !== undefined) fail(`${path}.${key}`, 'left out (it belongs to the whole group)', part[key]);
          }
          validateEnemies(path, part);
        });
      });
    });

    optional(`${path}.obstacles`, s.obstacles, (p, list) => {
      if (!Array.isArray(list)) return void fail(p, 'a list', list);
      list.forEach((o: unknown, j) => validateObstacle(`${p}[${j}]`, o, inSection));
    });
  }

  function validateEnemies(path: string, g: Obj): void {
    integer(`${path}.count`, g.count, 1);
    optional(`${path}.type`, g.type, (p, v) => {
      if (!isEnemyType(v)) fail(p, `one of ${ENEMY_TYPES.join(', ')}`, v);
    });
    if (g.speed !== undefined || g.type === undefined) {
      if (!isNum(g.speed) || g.speed < 0) fail(`${path}.speed`, 'a number ≥ 0', g.speed);
    }
    optional(`${path}.hp`, g.hp, positive);
  }

  function validateObstacle(path: string, o: unknown, inSection: (p: string, v: unknown, allowStart: boolean) => void): void {
    if (!isObj(o)) return void fail(path, 'an object', o);
    if (typeof o.kind !== 'string' || !Object.hasOwn(OBSTACLE_DEFAULTS, o.kind)) {
      fail(`${path}.kind`, `one of ${Object.keys(OBSTACLE_DEFAULTS).join(', ')}`, o.kind);
    }
    inSection(`${path}.at`, o.at, true);
    onTrack(`${path}.x`, o.x);
    optional(`${path}.width`, o.width, positive);
    optional(`${path}.depth`, o.depth, positive);
    optional(`${path}.period`, o.period, positive);
    optional(`${path}.travel`, o.travel, (p, v) => {
      if (o.kind !== 'saw' && o.kind !== 'roller') fail(p, 'left out (only saw and roller move)', v);
      else if (!isNum(v) || v < 0) fail(p, 'a number ≥ 0', v);
    });
    optional(`${path}.phase`, o.phase, phase);
  }

  function validateGlidingGate(path: string, g: Obj): void {
    validateGate(`${path}.gate`, g.gate);
    for (const key of ['left', 'right', 'splitX']) {
      if (g[key] !== undefined) fail(`${path}.${key}`, 'left out (a gliding gate stands alone)', g[key]);
    }
    optional(`${path}.x`, g.x, onTrack);
    optional(`${path}.width`, g.width, positive);
    optional(`${path}.amplitude`, g.amplitude, positive);
    optional(`${path}.period`, g.period, positive);
    optional(`${path}.phase`, g.phase, phase);
  }

  function validateGate(path: string, g: unknown): void {
    if (!isObj(g)) return void fail(path, 'a gate like { op: "add", value: 10 }', g);
    if (!GATE_OPS.includes(g.op as GateOp)) fail(`${path}.op`, `one of ${GATE_OPS.join(', ')}`, g.op);
    if (g.op === 'weapon') {
      if (!isWeaponId(g.weapon)) fail(`${path}.weapon`, `one of ${WEAPON_IDS.join(', ')}`, g.weapon);
      if (g.value !== undefined) fail(`${path}.value`, 'left out (a weapon gate has no number)', g.value);
    } else if (g.op === 'shoot') {
      if (!Number.isInteger(g.value) || (g.value as number) >= 0) fail(`${path}.value`, 'an integer < 0 (start value)', g.value);
      integer(`${path}.max`, g.max, 1);
    } else {
      integer(`${path}.value`, g.value, 1);
    }
  }

  function validateContent(path: string, c: unknown): void {
    if (!isObj(c)) return void fail(path, 'a crate content', c);
    if (c.kind === 'weapon') {
      if (c.weapon !== undefined) fail(`${path}.weapon`, 'left out (the crate raises the weapon the army has)', c.weapon);
    } else if (c.kind === 'soldiers') {
      integer(`${path}.amount`, c.amount, 1);
    } else if (c.kind === 'boost') {
      if (!isBoostKind(c.boost)) fail(`${path}.boost`, `one of ${BOOST_KINDS.join(', ')}`, c.boost);
    } else if (c.kind !== 'tank') {
      fail(`${path}.kind`, '"weapon", "soldiers", "tank" or "boost"', c.kind);
    }
  }

  function validateBoss(path: string, b: unknown): void {
    if (!isObj(b)) return void fail(path, 'a boss like { hp, strikeInterval, strike }', b);
    finite(`${path}.hp`, b.hp);
    finite(`${path}.strikeInterval`, b.strikeInterval);
    const strike = b.strike;
    if (!isObj(strike) || (strike.kind !== 'fraction' && strike.kind !== 'fixed')) {
      return void fail(`${path}.strike`, '{ kind: "fraction", fraction } or { kind: "fixed", amount }', strike);
    }
    try {
      validateBossConfig(b as unknown as BossConfig);
    } catch (e) {
      problems.push(`${path}: ${(e as Error).message}`);
    }
  }
}

/** How far the longest army reaches ahead of and behind its centre, bodies included. */
const ARMY_REACH = (() => {
  const formation = formationFor(RUNNER_CONFIG.spacing, RUNNER_CONFIG.maxHalfWidth);
  let reach = 0;
  for (let n = 1; n <= MAX_FIGURES; n++) reach = Math.max(reach, formation.halfLength(n));
  return reach + FIGURE_RADIUS;
})();
/** The army runs this far while the player changes sides. */
const DODGE_RUN = RUNNER_CONFIG.speed * DODGE_SECONDS;

/** Every army must be able to pass all obstacles without a loss (see the top). For sections that are valid otherwise. */
function validateObstacles(sections: readonly SectionData[], halfWidth: number, problems: string[]): void {
  const { margin, maxHalfWidth } = RUNNER_CONFIG;
  const needed = margin + 2 * maxHalfWidth + FIGURE_RADIUS + DODGE_SLACK;
  const round = (n: number) => Number(n.toFixed(2));
  const placed: { path: string; near: number; far: number; freeLeft: boolean }[] = [];
  const gates: number[] = [];
  let start = 0;
  sections.forEach((s, i) => {
    (s.obstacles ?? []).forEach((data, j) => {
      const path = `sections[${i}].obstacles[${j}]`;
      const { x, width, distance, depth } = obstacleReach(buildObstacle(data, start));
      const left = x - width / 2 + halfWidth;
      const right = halfWidth - (x + width / 2);
      if (left < 0 || right < 0) problems.push(`${path} must stay on the track, movement included`);
      if (Math.max(left, right) < needed) {
        problems.push(
          `${path} must leave ${round(needed)} free on one side for the widest army, got ${round(Math.max(left, right))}`,
        );
      }
      placed.push({ path, near: distance - depth / 2, far: distance + depth / 2, freeLeft: left > right });
    });
    const length = s.length ?? DEFAULT_SECTION_LENGTH;
    gates.push(start + (s.gates.at ?? length / 2));
    start += length;
  });

  placed.sort((a, b) => a.near - b.near);
  placed.forEach((o, i) => {
    const first = ARMY_REACH + DODGE_RUN;
    if (o.near < first) problems.push(`${o.path} must begin at least ${round(first)} behind the start, got ${round(o.near)}`);
    if (o.far > start - ARMY_REACH) {
      problems.push(`${o.path} must end at least ${round(ARMY_REACH)} before the finale, got ${round(start - o.far)}`);
    }
    const gate = gates.find((at) => at > o.near);
    if (gate !== undefined && gate - o.far < OBSTACLE_GATE_GAP) {
      problems.push(`${o.path} must end at least ${OBSTACLE_GATE_GAP} before the next gate, got ${round(gate - o.far)}`);
    }
    for (const before of placed.slice(0, i)) {
      const gap = 2 * ARMY_REACH + DODGE_RUN;
      if (before.freeLeft === o.freeLeft || o.near - before.far >= gap) continue;
      problems.push(
        `${o.path} must be at least ${round(gap)} behind ${before.path} on the other side, got ${round(o.near - before.far)}`,
      );
    }
  });
}

/** A level has at most this many crates with the same upgrade. */
const MAX_BOOSTS_PER_KIND = 2;

/**
 * An army has room for `MAX_TANKS` tanks, so a level gives no more. In play upgrades add up without a limit, so the level keeps them few
 * (#27). For sections that are valid otherwise.
 */
function validateCrateCounts(sections: readonly SectionData[], problems: string[]): void {
  const contents = sections.flatMap((s) => (s.crates ?? []).map((c) => c.content));
  const tanks = contents.filter((c) => c.kind === 'tank').length;
  if (tanks > MAX_TANKS) problems.push(`a level has at most ${MAX_TANKS} crates with a tank, got ${tanks}`);
  for (const kind of BOOST_KINDS) {
    const n = contents.filter((c) => c.kind === 'boost' && c.boost === kind).length;
    if (n > MAX_BOOSTS_PER_KIND) problems.push(`a level has at most ${MAX_BOOSTS_PER_KIND} crates with ${kind}, got ${n}`);
  }
}

/** At every gliding gate each army must have the choice (see the top). For sections that are valid otherwise. */
function validateGlides(sections: readonly SectionData[], halfWidth: number, problems: string[]): void {
  const { margin, maxHalfWidth, speed } = RUNNER_CONFIG;
  /** How far the centre of the widest army gets to each side. */
  const reach = halfWidth - margin - maxHalfWidth - DODGE_SLACK;
  let start = 0;
  sections.forEach((s, i) => {
    const length = s.length ?? DEFAULT_SECTION_LENGTH;
    if ('gate' in s.gates) {
      const path = `sections[${i}].gates`;
      const row = buildGlidingGate(s.gates, start, length, halfWidth);
      const half = row.width / 2;
      if (Math.abs(row.x) + row.amplitude + half > halfWidth + 1e-9) problems.push(`${path} must stay on the track, movement included`);
      const x = glideX(row, row.distance / speed);
      const at = `as the army gets there its middle is at ${Number(x.toFixed(2))}`;
      if (Math.abs(x) - half > reach) problems.push(`${path} must be in reach of the widest army, but ${at}`);
      if (half - Math.abs(x) > reach) problems.push(`${path} must leave room for the widest army to go past, but ${at}`);
    }
    start += length;
  });
}

function buildGlidingGate(g: GlidingGateData, start: number, length: number, halfWidth: number): GlidingGate {
  const { x = 0, width = halfWidth, period = DEFAULT_GLIDE_PERIOD, phase = 0 } = g;
  const { amplitude = halfWidth - width / 2 - Math.abs(x) } = g;
  return { distance: start + (g.at ?? length / 2), gate: copyGate(g.gate), x, width, amplitude, period, phase };
}

function buildObstacle({ at, ...data }: ObstacleData, start: number): Obstacle {
  return { ...OBSTACLE_DEFAULTS[data.kind], phase: 0, ...data, z: start + at };
}

/** One group, or one per part of a mixed group. */
export function buildEnemies(data: EnemyGroupData | MixedGroupData, start: number): EnemyGroupInit[] {
  const { at, x = 0, wake } = data;
  const parts: readonly EnemyPartData[] = 'mix' in data ? data.mix : [data];
  let behind = 0; // from the middle of the first part to the middle of this one
  return parts.map(({ count, speed, hp, type }, i) => {
    if (i > 0) behind += halfLength(parts[i - 1]!) + MIX_GAP + halfLength(parts[i]!);
    return {
      z: start + at + behind,
      x,
      count,
      speed: speed ?? TYPE_SPEED[type!],
      ...(wake !== undefined ? { wake: wake + behind } : {}),
      ...(hp !== undefined ? { hp } : {}),
      ...(type !== undefined ? { type } : {}),
    };
  });
}

const halfLength = ({ count }: EnemyPartData): number => groupHalfLength(count, RUNNER_CONFIG.spacing);

/**
 * Checks the level data and builds the level: section-relative positions
 * become the absolute track coordinates of `Track`, defaults are filled in.
 * Throws a `LevelDataError` listing every problem if the data is invalid.
 */
export function loadLevel(data: LevelData, index?: number): Level {
  const name = typeof data?.name === 'string' ? data.name : index !== undefined ? `Level ${index + 1}` : 'Level';
  const problems = validateLevel(data);
  if (problems.length > 0) throw new LevelDataError(name, problems);

  let start = 0;
  const sections: TrackSection[] = data.sections.map((s) => {
    const length = s.length ?? DEFAULT_SECTION_LENGTH;
    const g = s.gates;
    const gatePair: GateRow =
      'gate' in g ? buildGlidingGate(g, start, length, (data.width ?? DEFAULT_TRACK_WIDTH) / 2) : buildGatePair(g, start, length);
    const crates: Crate[] = (s.crates ?? []).map((c) => ({
      z: start + c.at,
      x: c.x ?? 0,
      width: c.width ?? DEFAULT_CRATE_WIDTH,
      hp: c.hp,
      content: { ...c.content },
    }));
    const enemies = (s.enemies ?? []).flatMap((e) => buildEnemies(e, start));
    const obstacles = (s.obstacles ?? []).map((o) => buildObstacle(o, start));
    start += length;
    return { length, gatePair, crates, enemies, ...(obstacles.length > 0 ? { obstacles } : {}) };
  });

  return {
    name,
    startArmy: data.startArmy,
    track: {
      width: data.width ?? DEFAULT_TRACK_WIDTH,
      sections,
      finale: { length: data.finale.length ?? DEFAULT_FINALE_LENGTH },
    },
    boss: { ...data.finale.boss },
  };
}

function buildGatePair(g: GatePairData, start: number, length: number): GatePair {
  return {
    distance: start + (g.at ?? length / 2),
    left: copyGate(g.left),
    right: copyGate(g.right),
    ...(g.splitX !== undefined ? { splitX: g.splitX } : {}),
  };
}

function copyGate(g: Gate): Gate {
  if (g.op === 'weapon') return { op: g.op, weapon: g.weapon };
  return g.op === 'shoot' ? { op: g.op, value: g.value, max: g.max } : { op: g.op, value: g.value };
}
