/**
 * The rules every level of the game has to keep, as tests: `describeLevels`.
 * Used by levels-1-10.test.ts and so on; what concerns all levels together is in levels.test.ts.
 */

import { MAX_GAP_SECONDS, PLAY_LANE, glideSide, sideOf, somethingHappened } from '../logic/replay.ts';
import { describe, expect, it } from 'vitest';
import { LEVELS, LEVEL_DATA } from '../logic/levels.ts';
import { RUNNER_CONFIG } from '../logic/runner-config.ts';
import { besideObstacles, checkLevel } from '../logic/level-check.ts';
import { OBSTACLE_GATE_GAP, type Level } from '../logic/level-format.ts';
import { createRandom } from '../../../core/logic/random.ts';
import { createLevelRun, stepLevel, type LevelRun } from '../logic/level-run.ts';
import { gateOf, isGliding, type GateRow } from '../../../core/logic/gate-pairs.ts';
import { applyGate, hitShootingGate, type Gate } from '../../../core/logic/gates.ts';
import { armyWidth } from '../../../core/logic/army.ts';
import { GROUP_MAX_FIGURES, GROUP_MAX_HALF_WIDTH, SHIELD_ENEMY_HP, STANDARD_ENEMY_HP, groupHalfLength, isWaiting } from '../../../core/logic/enemies.ts';
import { obstacleReach } from '../../../core/logic/obstacles.ts';
import { armsFor } from '../logic/level-blocks.ts';
import { MAX_SWING } from '../logic/level-generator.ts';
import { shareAfter, smallMistakes } from '../logic/small-mistakes.ts';
import { WEAPONS } from '../../../core/logic/weapons.ts';
import { trackEnemies, trackGatePairs, trackLength, trackObstacles } from '../logic/track.ts';

const DT = 1 / 60;
/** GDD "Eckdaten": Level-Dauer 30–60 Sekunden on the best route, levels 1–3 at most 45. */
const MIN_SECONDS = 30;
const MAX_SECONDS = 60;
const MAX_SECONDS_EARLY = 45;
/** No route, not even a lost one, takes longer than this. */
const LONGEST_SECONDS = 75;

export interface PlayResult {
  outcome: string | null;
  /** Soldiers left at the end. */
  army: number;
  /** Seconds from the start until the level was decided. */
  seconds: number;
  /** Army size right before each gate pair, in order. */
  beforeGate: number[];
  /** Longest time without an event (see `somethingHappened`), from the start to the end. */
  longestGap: number;
  /** The same, but any shot at a target counts as well. */
  longestIdle: number;
  /** Contact fights with enemy groups and the soldiers lost in them. */
  fights: number;
  fightLosses: number;
  /** Soldiers that fell to arrows. */
  arrowLosses: number;
  /** Soldiers lost at obstacles. */
  obstacleLosses: number;
  /** Army size when the boss fight began (0: never got there). */
  atBoss: number;
  /** Most enemy figures drawn at once. */
  maxFigures: number;
  /** Smallest distance from a drawn group's rear row to the end of the bridge, and from its side to the edge. */
  roomBehind: number;
  roomBeside: number;
}

/** `sides`: −1 or 1 per gate, the half of the bridge the army is on. */
export type RouteResult = PlayResult & { readonly sides: readonly number[] };

/** Groups further ahead of the army than this are not drawn (enemies-view.ts). */
const VIEW_AHEAD = 100;
/** Up to here they can be told apart; beyond, the fog swallows them. */
const CLEAR_AHEAD = 80;

/**
 * Plays a level from its start army, taking gate pair i on side `sides[i]`
 * (−1 left, 1 right; a gliding gate is on one of them as the army gets there), and dodging obstacles. `frame` gives the length of each frame.
 */
function play(data: Level, sides: readonly number[], frame: number | (() => number) = DT): PlayResult {
  const level = createLevelRun(data.track, data.startArmy, 'pistol', data.boss, RUNNER_CONFIG);
  const pairs = trackGatePairs(data.track);
  const beforeGate: number[] = [];
  let time = 0;
  let lastEvent = 0;
  let longestGap = 0;
  let lastAction = 0;
  let longestIdle = 0;
  let fights = 0;
  let fightLosses = 0;
  let arrowLosses = 0;
  let obstacleLosses = 0;
  let atBoss = 0;
  let maxFigures = 0;
  let roomBehind = Infinity;
  let roomBeside = Infinity;
  while (time < 300 && level.outcome === null) {
    const dt = typeof frame === 'number' ? frame : frame();
    time += dt;
    // Steer towards the side of the next gate pair (or the centre after the last).
    const next = pairs.findIndex((p) => p.distance >= level.army.distance);
    const x = next < 0 ? 0 : sides[next]! * PLAY_LANE;
    stepLevel(level, dt, () => besideObstacles(level, x));
    for (const h of level.obstacleHits) obstacleLosses += h.lost;
    fights += level.contacts.length;
    for (const c of level.contacts) fightLosses += c.lost;
    for (const a of level.arrowHits) arrowLosses += a.lost;
    if (level.enteredFinale) atBoss = level.army.count;
    maxFigures = Math.max(maxFigures, figuresInView(level));
    for (const g of level.field.enemies) {
      if (g.count === 0 || g.z - level.army.distance > VIEW_AHEAD) continue;
      roomBehind = Math.min(roomBehind, trackLength(data.track) - g.z - groupHalfLength(g.count, RUNNER_CONFIG.spacing));
      const halfWidth = armyWidth(g.count, RUNNER_CONFIG.spacing, GROUP_MAX_HALF_WIDTH) / 2;
      roomBeside = Math.min(roomBeside, data.track.width / 2 - Math.abs(g.x) - halfWidth);
    }
    for (const e of level.gateEvents) {
      if (e.type === 'gate') beforeGate.push(e.before);
      else if (e.type === 'past') beforeGate.push(level.army.count);
    }
    if (somethingHappened(level)) {
      longestGap = Math.max(longestGap, time - lastEvent);
      lastEvent = time;
    }
    if (somethingHappened(level) || level.hits.length > 0) {
      longestIdle = Math.max(longestIdle, time - lastAction);
      lastAction = time;
    }
  }
  return {
    outcome: level.outcome,
    army: level.army.count,
    seconds: time,
    beforeGate,
    longestGap,
    longestIdle,
    fights,
    fightLosses,
    arrowLosses,
    obstacleLosses,
    atBoss,
    maxFigures,
    roomBehind,
    roomBeside,
  };
}

/** Enemy figures drawn now: groups up to 100 units ahead (enemies-view.ts), each capped. */
function figuresInView(level: LevelRun): number {
  let sum = 0;
  for (const g of level.field.enemies) {
    if (g.z - level.army.distance <= VIEW_AHEAD) sum += Math.min(g.count, GROUP_MAX_FIGURES);
  }
  return sum;
}

function allRoutes(n: number): number[][] {
  const routes: number[][] = [];
  for (let m = 0; m < 1 << n; m++) routes.push(Array.from({ length: n }, (_, i) => ((m >> i) & 1 ? 1 : -1)));
  return routes;
}

const results: RouteResult[][] = [];

/** Every route of a level with its result; computed once per level and only for levels someone asks for. */
export function resultsOf(i: number): readonly RouteResult[] {
  const level = LEVELS[i]!;
  return (results[i] ??= allRoutes(trackGatePairs(level.track).length).map((sides) => ({ sides, ...play(level, sides) })));
}

/** The best gate route: a victory with the most soldiers left. */
function bestRoute(i: number) {
  const wins = resultsOf(i).filter((r) => r.outcome === 'victory');
  return wins.reduce((a, b) => (b.army > a.army ? b : a), wins[0]!);
}

/** The gate of `row` on that half of the bridge as the army gets there, or null beside a gliding gate. */
function gateAt(row: GateRow, side: number): Gate | null {
  if (!isGliding(row)) return side === 1 ? row.right : row.left;
  return side === glideSide(row) ? row.gate : null;
}

/** Army size right before each gate and at the end of the best route's last gate. */
export function peaks(i: number): number[] {
  const best = bestRoute(i);
  const last = trackGatePairs(LEVELS[i]!.track).length - 1;
  const pair = trackGatePairs(LEVELS[i]!.track)[last]!;
  const before = best.beforeGate[last]!;
  const gate = gateAt(pair, best.sides[last]!);
  return [...best.beforeGate, gate ? applyGate(before, gate) : before];
}

/**
 * The traps from GDD "Fallen wie in den Ads", from level 4 on: on the best
 * route, the gate that looks better (`obvious`) gives fewer soldiers than
 * the other one.
 */
const TRAPS: Record<string, readonly { gate: number; obvious: 'left' | 'right'; kind: string }[]> = {
  'Level 4': [{ gate: 3, obvious: 'left', kind: 'Große Zahl, schlechte Wahl: +100 neben ×3' }],
  'Level 5': [{ gate: 2, obvious: 'left', kind: 'Kleine Armee, falscher Multiplikator: ×5 neben +40' }],
  'Level 6': [{ gate: 4, obvious: 'left', kind: 'Reihenfolge zählt: erst +150, dann ×5' }],
};

/** The levels built by hand. The rules for all levels hold for the generated ones (from 7 on) as well. */
export const HAND_BUILT = LEVEL_DATA.length;
/** Small mistakes change what is left at the end of levels 4 to 6 by at most this share; the generated levels keep to `MAX_SWING`. */
const MAX_HAND_BUILT_SWING = 0.25;


/**
 * The rules for single levels, for levels `from` to `to` (counted from 1). They
 * are spread over several test files, so that they run side by side.
 */
export function describeLevels(from: number, to: number): void {
  describe(`levels ${from} to ${to}`, () => {
    /** Those of the levels at the indices from `start` to before `end` that belong here. */
    const each = (start: number, end: number, test: (level: Level, i: number) => void): void => {
      for (let i = Math.max(start, from - 1); i < Math.min(end, to, LEVELS.length); i++) test(LEVELS[i]!, i);
    };

    each(0, LEVELS.length, (level, i) => {
      it(`${level.name} is won on its best gate route and can be lost`, () => {
        const results = resultsOf(i);
        expect(results.every((r) => r.outcome !== null)).toBe(true);
        const wins = results.filter((r) => r.outcome === 'victory');
        expect(wins.length).toBeGreaterThan(0);
        expect(wins.length).toBeLessThan(results.length);
        // The route that takes the gate with more soldiers and the better weapon every time wins.
        const pairs = trackGatePairs(level.track);
        const greedy = play(level, greedyRoute(level, bestRoute(i).sides));
        expect(greedy.outcome).toBe('victory');
        expect(greedy.beforeGate).toHaveLength(pairs.length);
      });

      it(`${level.name}: the level checker reaches the same verdict on every route (#38)`, () => {
        const check = checkLevel(level);
        expect(check.beatable).toBe(true);
        expect(check.best!.army).toBe(bestRoute(i).army);
        expect(level.bestArmy, 'best-armies.json is out of date: run `npm run levels`').toBe(check.best!.army);
        // While it dodges, the checker's army glides and this one jumps, so a shooting gate may get a few hits more or less.
        const dodges = trackObstacles(level.track).length > 0;
        const key = (r: { outcome: string | null; army: number }) => (dodges ? r.outcome : `${r.outcome} ${r.army}`);
        const checked = check.routes.map((r) => [r.sides.map((way, g) => sideOf(trackGatePairs(level.track)[g]!, way)).join(), key(r)]);
        expect(Object.fromEntries(checked)).toEqual(Object.fromEntries(resultsOf(i).map((r) => [r.sides.join(), key(r)])));
      });

      it(`${level.name} is short: 30–45 seconds up to level 3, then up to 60`, () => {
        // The whole level with the boss fight, on the best route.
        const best = bestRoute(i);
        expect(best.seconds).toBeGreaterThanOrEqual(MIN_SECONDS);
        expect(best.seconds).toBeLessThanOrEqual(i < 3 ? MAX_SECONDS_EARLY : MAX_SECONDS);
        // A weak army fights the boss for longer, but not forever.
        for (const r of resultsOf(i)) expect(r.seconds, r.sides.join()).toBeLessThanOrEqual(LONGEST_SECONDS);
      });

      it(`${level.name} never leaves the player waiting for long`, () => {
        for (const r of resultsOf(i)) {
          // On every route that wins something happens all the time, from the start to the end.
          if (r.outcome === 'victory') expect(r.longestGap, r.sides.join()).toBeLessThanOrEqual(MAX_GAP_SECONDS);
          // A weak army may need longer for a target, but then it is at least shooting.
          expect(r.longestIdle, r.sides.join()).toBeLessThanOrEqual(MAX_GAP_SECONDS);
        }
      });
    });

    each(0, 3, (level, i) => {
      it(`${level.name} forgives one wrong gate`, () => {
        const best = bestRoute(i).sides;
        best.forEach((_, g) => {
          const oneWrong = best.map((side, j) => (j === g ? -side : side));
          expect(play(level, oneWrong).outcome, `gate ${g + 1}`).toBe('victory');
        });
      });

      it(`${level.name} costs no more than a small fight on the best route`, () => {
        expect(bestRoute(i).fights).toBeLessThanOrEqual(1);
        expect(bestRoute(i).fightLosses).toBeLessThanOrEqual(5);
      });
    });

    each(3, LEVELS.length, (level, i) => {
      it(`${level.name}: enemy groups reach the army on the best route, at a bearable cost`, () => {
        const best = bestRoute(i);
        // Most sections have a horde that gets through, not just one in the whole level.
        expect(best.fights).toBeGreaterThanOrEqual(4);
        const fallen = best.fightLosses + best.arrowLosses;
        expect(fallen / (best.atBoss + fallen)).toBeGreaterThanOrEqual(0.05);
        expect(fallen / (best.atBoss + fallen)).toBeLessThanOrEqual(0.25);
        // Most other routes lose the whole army on the way, but there is more than one way to win.
        const results = resultsOf(i);
        expect(results.filter((r) => r.atBoss === 0).length).toBeGreaterThan(results.length / 2);
        expect(results.filter((r) => r.outcome === 'victory').length).toBeGreaterThanOrEqual(3);
      });
    });

    each(0, LEVELS.length, (level, i) => {
      it(`${level.name} costs the same soldiers at any frame rate, however uneven (#113)`, () => {
        const best = bestRoute(i);
        const random = createRandom(i + 1);
        const uneven = (hz: number, by: number) => () => (1 + by * (2 * random() - 1)) / hz;
        const frames: Record<string, number | (() => number)> = {
          '30 Hz': 1 / 30,
          '120 Hz': 1 / 120,
          '144 Hz': 1 / 144,
          '240 Hz': 1 / 240,
          '60 Hz ±10 %': uneven(60, 0.1),
          '120 Hz ±10 %': uneven(120, 0.1),
          '60 Hz with dropped frames': () => (random() < 0.1 ? 1 / 20 : 1 / 60),
        };
        for (const [name, frame] of Object.entries(frames)) {
          const { outcome, army, fightLosses, beforeGate } = play(level, best.sides, frame);
          expect({ outcome, army, fightLosses, beforeGate }, name).toEqual({
            outcome: best.outcome,
            army: best.army,
            fightLosses: best.fightLosses,
            beforeGate: best.beforeGate,
          });
        }
      });

      it(`${level.name} never shows too many enemies at once`, () => {
        for (const r of resultsOf(i)) expect(r.maxFigures, r.sides.join()).toBeLessThanOrEqual(1200);
      });
    });

    each(0, LEVELS.length, (level, i) => {
      it(`${level.name} shows every horde on the bridge and in front of the boss (#110)`, () => {
        for (const r of resultsOf(i)) {
          // The boss stands 2.5 short of the end of the bridge (boss-view.ts) and is about 1 deep to each side.
          expect(r.roomBehind, r.sides.join()).toBeGreaterThan(3.5);
          expect(r.roomBeside, r.sides.join()).toBeGreaterThanOrEqual(0);
        }
      });

      it(`${level.name}: waiting hordes keep clear of each other and of gates, and storm before they are shot at`, () => {
        const run = createLevelRun(level.track, 1, 'pistol', level.boss, RUNNER_CONFIG);
        const extent = run.field.enemies.map((g) => ({ g, half: groupHalfLength(g.count, RUNNER_CONFIG.spacing) }));
        for (const { g, half } of extent) {
          if (g.wake === Infinity && g.speed > 0) continue;
          expect(g.wake).toBeGreaterThan(Math.max(WEAPONS.pistol.range, WEAPONS.machineGun.range));
          // As soon as the player can make it out until it sets off.
          const from = g.z - Math.max(g.wake, CLEAR_AHEAD);
          // Archers stay where they are all the time.
          if (g.speed > 0 && (!isWaiting(g, from - 1e-6) || g.wake >= CLEAR_AHEAD)) continue;
          for (const p of trackGatePairs(level.track)) expect(Math.abs(p.distance - g.z)).toBeGreaterThan(half);
          for (const o of trackObstacles(level.track)) expect(Math.abs(o.z - g.z)).toBeGreaterThan(half + obstacleReach(o).depth / 2);
          for (const other of extent) {
            if (other.g === g || other.g.wake >= CLEAR_AHEAD) continue;
            expect(Math.abs(other.g.z - g.z)).toBeGreaterThan(half + other.half);
          }
        }
      });
    });

    each(10, LEVELS.length, (level, i) => {
      it(`${level.name}: obstacles stand between the second and the last gate and cost nobody who dodges (#135)`, () => {
        const gates = trackGatePairs(level.track).map((p) => p.distance);
        const obstacles = trackObstacles(level.track);
        for (const o of obstacles) {
          expect(o.z).toBeGreaterThan(gates[1]!);
          expect(o.z).toBeLessThan(gates.at(-1)!);
        }
        // Only an army that loses most of its soldiers in a fight right beside one may touch it: what is left spreads out.
        for (const r of resultsOf(i)) if (r.outcome === 'victory') expect(r.obstacleLosses, r.sides.join()).toBe(0);
        if (i < 14) return;
        // "Gier bestraft": one is as close to a gate as allowed, on the side of the better one.
        const greed = obstacles.filter((o) => {
          const reach = obstacleReach(o);
          const next = gates.findIndex((g) => g > o.z);
          return gates[next]! - reach.distance - reach.depth / 2 < OBSTACLE_GATE_GAP + 0.01 && Math.sign(o.x) === bestRoute(i).sides[next];
        });
        expect(greed).toHaveLength(1);
      });
    });

    each(0, LEVELS.length, (level, i) => {
      it(`${level.name}: a soldier or 5 % less costs about as much, not the army (#117)`, () => {
        const { best } = checkLevel(level);
        for (const mistake of smallMistakes(best!.sides.length)) {
          const share = shareAfter(level, best!.sides, best!.army, mistake);
          // Levels 1–3 start with so few soldiers that one of them is a lot, but no small mistake loses them.
          if (i < 3) expect(share, mistake.name).toBeGreaterThan(0.4);
          else expect(Math.abs(share - 1), mistake.name).toBeLessThanOrEqual(i < HAND_BUILT ? MAX_HAND_BUILT_SWING : MAX_SWING);
        }
      });

      it(`${level.name}: ${i < 3 ? 'no horde has shields' : 'the hordes that storm have shields, the slow waves none'} (#117)`, () => {
        const enemies = trackEnemies(level.track);
        /** Where the army is when the group sets off; the same for all parts of a mixed group. */
        const start = (e: (typeof enemies)[number]): number => e.z - (e.wake ?? Infinity);
        for (const e of enemies) {
          // In a mixed group the shields in front walk (#46).
          const guards = !e.type && enemies.some((other) => other.type && Math.abs(start(other) - start(e)) < 1e-6);
          const shields = i >= 3 && (e.speed > RUNNER_CONFIG.speed || guards);
          const hp = e.hp ?? STANDARD_ENEMY_HP;
          if (!shields) expect(hp, `${e.count} at ${e.z}`).toBe(STANDARD_ENEMY_HP);
          // With a weapon from a gate the shields are as thick as it needs (#164).
          else if (i < HAND_BUILT) expect(hp).toBe(SHIELD_ENEMY_HP);
          else expect(hp, `${e.count} at ${e.z}`).toBeGreaterThanOrEqual(SHIELD_ENEMY_HP);
        }
      });
    });

    each(0, LEVELS.length, (level, i) => {
      it(`${level.name}: ${i < 20 ? 'has no runners or archers yet' : 'runners and archers cost the best route some soldiers, but never many'} (#46)`, () => {
        const enemies = trackEnemies(level.track);
        const typed = enemies.flatMap((e, index) => (e.type ? [index] : []));
        if (i < 20) return expect(typed).toEqual([]);
        expect(new Set(typed.map((index) => enemies[index]!.type))).toEqual(new Set(['runner', 'archer']));
        // A single archer looks lost (#182).
        for (const e of enemies) if (e.type === 'archer') expect(e.count).toBeGreaterThanOrEqual(3);
        const { sides } = bestRoute(i);
        const pairs = trackGatePairs(level.track);
        const run = createLevelRun(level.track, level.startArmy, 'pistol', level.boss, RUNNER_CONFIG);
        const taken = enemies.map(() => ({ before: 0, lost: 0 }));
        while (run.outcome === null) {
          const next = pairs.findIndex((p) => p.distance >= run.army.distance);
          stepLevel(run, DT, () => besideObstacles(run, next < 0 ? 0 : sides[next]! * PLAY_LANE));
          for (const { index, lost } of [...run.contacts, ...run.arrowHits]) {
            taken[index]!.before ||= run.army.count + lost;
            taken[index]!.lost += lost;
          }
        }
        for (const index of typed) {
          const { before, lost } = taken[index]!;
          expect(lost, `${enemies[index]!.type} ${index}`).toBeGreaterThan(0);
          // A soldier is a lot in the small armies of the first sections.
          expect(lost, `${enemies[index]!.type} ${index}`).toBeLessThanOrEqual(Math.max(2, 0.13 * before));
        }
      });
    });

    each(HAND_BUILT, LEVELS.length, (level, i) => {
      it(`${level.name}: a weapon gate stands next to one that makes the army bigger, and the choice counts (#171)`, () => {
        const best = bestRoute(i);
        const planned = armsFor(i + 1).gates;
        const choices = trackGatePairs(level.track).flatMap((pair, g) => {
          if (isGliding(pair) || (pair.left.op !== 'weapon' && pair.right.op !== 'weapon')) return [];
          return [{ g, chosen: best.sides[g] === 1 ? pair.right : pair.left, other: best.sides[g] === 1 ? pair.left : pair.right }];
        });
        expect(choices.map(({ chosen }) => chosen.op === 'weapon')).toEqual(planned.map(({ take }) => take));
        choices.forEach(({ g, chosen, other }, n) => {
          const [weapon, soldiers] = chosen.op === 'weapon' ? [chosen, other] : [other, chosen];
          expect(weapon).toMatchObject({ op: 'weapon', weapon: planned[n]!.weapon });
          expect(['add', 'mul']).toContain(soldiers.op);
          const wrong = resultsOf(i).find((r) => r.sides.every((side, k) => (side === best.sides[k]) === (k !== g)))!;
          expect(wrong.outcome === 'victory' ? wrong.army : 0, `gate ${g + 1}`).toBeLessThan(0.9 * best.army);
        });
      });
    });

    each(3, HAND_BUILT, (level, i) => {
      it(`${level.name} has a trap where the obvious gate is the wrong one`, () => {
        const traps = TRAPS[level.name] ?? [];
        expect(traps.length).toBeGreaterThan(0);
        const best = bestRoute(i);
        const pairs = trackGatePairs(level.track);
        for (const trap of traps) {
          const pair = pairs[trap.gate - 1]!;
          const before = best.beforeGate[trap.gate - 1]!;
          const obvious = gateOf(pair, trap.obvious);
          const other = gateOf(pair, trap.obvious === 'left' ? 'right' : 'left');
          // The best route walks around the obvious gate …
          expect(best.sides[trap.gate - 1], trap.kind).toBe(trap.obvious === 'left' ? 1 : -1);
          // … because there it gives fewer soldiers.
          expect(applyGate(before, obvious), trap.kind).toBeLessThan(applyGate(before, other));
        }
      });
    });
  });
}

/** The route that takes the better weapon and, at every other gate pair, the gate that leaves more soldiers (played step by step), a shooting gate shot up to its maximum. */
function greedyRoute(level: Level, best: readonly number[]): number[] {
  const pairs = trackGatePairs(level.track);
  const sides: number[] = [];
  for (let g = 0; g < pairs.length; g++) {
    // Army size right before gate g with the choices so far (later gates on the left).
    const { beforeGate } = play(level, [...sides, ...Array<number>(pairs.length - g).fill(-1)]);
    const before = beforeGate[g] ?? 0;
    const pair = pairs[g]!;
    // Which weapon is better, no number tells.
    if (!isGliding(pair) && (pair.left.op === 'weapon' || pair.right.op === 'weapon')) {
      sides.push(best[g]!);
      continue;
    }
    const after = (gate: Gate | null): number => {
      if (!gate) return before;
      return applyGate(before, gate.op === 'shoot' ? hitShootingGate(gate, gate.max - gate.value) : gate);
    };
    sides.push(after(gateAt(pair, 1)) > after(gateAt(pair, -1)) ? 1 : -1);
  }
  return sides;
}
