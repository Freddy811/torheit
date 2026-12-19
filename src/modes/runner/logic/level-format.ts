/**
 * The level data format and its loader (GDD "Level-Design und Schwierigkeit",
 * "Aufbau einer Strecke").
 *
 * A level is plain data (a TypeScript object or parsed JSON) so new levels
 * need no code changes. `loadLevel` checks it and builds the track model
 * (`Track` with `GatePair`s, `Crate`s and `EnemyGroupInit`s) plus the boss.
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
 *   sections: [                      // 3 to 6 sections, one after another
 *     {
 *       length: 60,                  // optional, default 60
 *       gates: {                     // the section's gate pair (required)
 *         at: 30,                    // optional, default length / 2; 0 < at < length
 *         left: { op: 'add', value: 20 },   // op: add | sub | mul | div, value: integer > 0
 *         right: { op: 'mul', value: 3 },
 *         // or a shooting gate: { op: 'shoot', value: -10, max: 25 }, value: start < 0, max > 0
 *         splitX: 0,                 // optional divider between the gates
 *       },
 *       crates: [                    // optional; 0 ≤ at < length
 *         { at: 45, x: 0, hp: 30, content: { kind: 'weapon', weapon: 'machineGun' } },
 *         { at: 50, hp: 200, width: 1.6, content: { kind: 'soldiers', amount: 10 } },
 *       ],
 *       enemies: [                   // optional; at ≥ 0, may lie beyond the section
 *         { at: 10, x: -1.5, count: 40, speed: 2, hp: 1 },
 *         { at: 50, count: 80, speed: 20, wake: 45 }, // optional wake: stands until the army is this close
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
 * New contents (obstacles …) are added to this format in
 * their own issues.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { validateBossConfig, type BossConfig } from './boss.ts';
import type { Crate, CrateContent } from '../../../core/logic/crates.ts';
import type { EnemyGroupInit } from '../../../core/logic/enemies.ts';
import type { GatePair } from '../../../core/logic/gate-pairs.ts';
import type { Gate, GateOp } from '../../../core/logic/gates.ts';
import type { Track, TrackSection } from './track.ts';
import { WEAPONS } from '../../../core/logic/weapons.ts';

export const MIN_SECTIONS = 3;
export const MAX_SECTIONS = 6;
export const DEFAULT_TRACK_WIDTH = 7;
export const DEFAULT_SECTION_LENGTH = 60;
export const DEFAULT_FINALE_LENGTH = 20;
export const DEFAULT_CRATE_WIDTH = 1.6;

export interface GatePairData {
  /** Forward position inside the section; default half the section length. */
  readonly at?: number;
  readonly left: Gate;
  readonly right: Gate;
  readonly splitX?: number;
}

export interface CrateData {
  /** Forward position inside the section. */
  readonly at: number;
  readonly x?: number;
  readonly width?: number;
  readonly hp: number;
  readonly content: CrateContent;
}

export interface EnemyGroupData {
  /** Forward position from the section start; may lie beyond the section. */
  readonly at: number;
  readonly x?: number;
  readonly count: number;
  readonly speed: number;
  /** The group stands still until its centre is this close to the army's; default: it walks from the start. */
  readonly wake?: number;
  readonly hp?: number;
}

export interface SectionData {
  readonly length?: number;
  readonly gates: GatePairData;
  readonly crates?: readonly CrateData[];
  readonly enemies?: readonly EnemyGroupData[];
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

const GATE_OPS: readonly GateOp[] = ['add', 'sub', 'mul', 'div', 'shoot'];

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
      validateGate(`${path}.gates.left`, gates.left);
      validateGate(`${path}.gates.right`, gates.right);
      optional(`${path}.gates.splitX`, gates.splitX, onTrack);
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
        integer(`${gp}.count`, g.count, 1);
        if (!isNum(g.speed) || g.speed < 0) fail(`${gp}.speed`, 'a number ≥ 0', g.speed);
        optional(`${gp}.wake`, g.wake, positive);
        optional(`${gp}.hp`, g.hp, positive);
      });
    });
  }

  function validateGate(path: string, g: unknown): void {
    if (!isObj(g)) return void fail(path, 'a gate like { op: "add", value: 10 }', g);
    if (!GATE_OPS.includes(g.op as GateOp)) fail(`${path}.op`, `one of ${GATE_OPS.join(', ')}`, g.op);
    if (g.op === 'shoot') {
      if (!Number.isInteger(g.value) || (g.value as number) >= 0) fail(`${path}.value`, 'an integer < 0 (start value)', g.value);
      integer(`${path}.max`, g.max, 1);
    } else {
      integer(`${path}.value`, g.value, 1);
    }
  }

  function validateContent(path: string, c: unknown): void {
    if (!isObj(c)) return void fail(path, 'a crate content', c);
    if (c.kind === 'weapon') {
      if (typeof c.weapon !== 'string' || !(c.weapon in WEAPONS)) {
        fail(`${path}.weapon`, `one of ${Object.keys(WEAPONS).join(', ')}`, c.weapon);
      }
    } else if (c.kind === 'soldiers') {
      integer(`${path}.amount`, c.amount, 1);
    } else {
      fail(`${path}.kind`, '"weapon" or "soldiers"', c.kind);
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
    const gatePair: GatePair = {
      distance: start + (g.at ?? length / 2),
      left: copyGate(g.left),
      right: copyGate(g.right),
      ...(g.splitX !== undefined ? { splitX: g.splitX } : {}),
    };
    const crates: Crate[] = (s.crates ?? []).map((c) => ({
      z: start + c.at,
      x: c.x ?? 0,
      width: c.width ?? DEFAULT_CRATE_WIDTH,
      hp: c.hp,
      content: { ...c.content },
    }));
    const enemies: EnemyGroupInit[] = (s.enemies ?? []).map((e) => ({
      z: start + e.at,
      x: e.x ?? 0,
      count: e.count,
      speed: e.speed,
      ...(e.wake !== undefined ? { wake: e.wake } : {}),
      ...(e.hp !== undefined ? { hp: e.hp } : {}),
    }));
    start += length;
    return { length, gatePair, crates, enemies };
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

function copyGate(g: Gate): Gate {
  return g.op === 'shoot' ? { op: g.op, value: g.value, max: g.max } : { op: g.op, value: g.value };
}
