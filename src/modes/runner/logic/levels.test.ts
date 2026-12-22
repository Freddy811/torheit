import { describe, expect, it } from 'vitest';
import { LEVELS, LEVEL_DATA } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { besideObstacles, checkLevel } from './level-check.ts';
import { OBSTACLE_GATE_GAP, type Level } from './level-format.ts';
import { createRandom } from '../../../core/logic/random.ts';
import { createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { gateOf, gatePlaces } from '../../../core/logic/gate-pairs.ts';
import { applyGate, hitShootingGate, type Gate, type GateOp } from '../../../core/logic/gates.ts';
import { armyWidth } from '../../../core/logic/army.ts';
import { GROUP_MAX_FIGURES, GROUP_MAX_HALF_WIDTH, SHIELD_ENEMY_HP, STANDARD_ENEMY_HP, groupHalfLength, isWaiting } from '../../../core/logic/enemies.ts';
import { obstacleReach } from '../../../core/logic/obstacles.ts';
import { MAX_SWING } from './level-generator.ts';
import { shareAfter, smallMistakes } from './small-mistakes.ts';
import { WEAPONS } from '../../../core/logic/weapons.ts';
import { trackCrates, trackEnemies, trackGatePairs, trackLength, trackObstacles } from './track.ts';

const DT = 1 / 60;
/** GDD "Eckdaten": Level-Dauer 30–60 Sekunden on the best route, levels 1–3 at most 45. */
const MIN_SECONDS = 30;
const MAX_SECONDS = 60;
const MAX_SECONDS_EARLY = 45;
/** No route, not even a lost one, takes longer than this. */
const LONGEST_SECONDS = 75;
/** GDD "Look & Feel": something happens all the time. Longest wait between two events. */
const MAX_GAP_SECONDS = 3;

interface PlayResult {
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

/** Groups further ahead of the army than this are not drawn (enemies-view.ts). */
const VIEW_AHEAD = 100;
/** Up to here they can be told apart; beyond, the fog swallows them. */
const CLEAR_AHEAD = 80;

/**
 * True if the last step brought something the player notices: a gate, a
 * target shot down, a fight, a bounce, the finale, a boss strike or the end.
 * Shots at a target that still stands do not count.
 */
function somethingHappened(level: LevelRun): boolean {
  return (
    level.gateEvents.some((e) => e.type === 'gate') ||
    level.hits.some((h) => h.destroyed) ||
    level.contacts.length + level.bounces.length + level.strikes.length > 0 ||
    level.enteredFinale ||
    level.outcome !== null
  );
}

/**
 * Plays a level from its start army, taking gate pair i on side `sides[i]`
 * (−1 left, 1 right), and dodging obstacles. `frame` gives the length of each frame.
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
    const x = next < 0 ? 0 : sides[next]! * 1.5;
    stepLevel(level, dt, () => besideObstacles(level, x));
    for (const h of level.obstacleHits) obstacleLosses += h.lost;
    fights += level.contacts.length;
    for (const c of level.contacts) fightLosses += c.lost;
    if (level.enteredFinale) atBoss = level.army.count;
    maxFigures = Math.max(maxFigures, figuresInView(level));
    for (const g of level.field.enemies) {
      if (g.count === 0 || g.z - level.army.distance > VIEW_AHEAD) continue;
      roomBehind = Math.min(roomBehind, trackLength(data.track) - g.z - groupHalfLength(g.count, RUNNER_CONFIG.spacing));
      const halfWidth = armyWidth(g.count, RUNNER_CONFIG.spacing, GROUP_MAX_HALF_WIDTH) / 2;
      roomBeside = Math.min(roomBeside, data.track.width / 2 - Math.abs(g.x) - halfWidth);
    }
    for (const e of level.gateEvents) if (e.type === 'gate') beforeGate.push(e.before);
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

/** Every route of a level with its result; computed once per level. */
const RESULTS = LEVELS.map((level) =>
  allRoutes(trackGatePairs(level.track).length).map((sides) => ({ sides, ...play(level, sides) })),
);

/** The best gate route: a victory with the most soldiers left. */
function bestRoute(i: number) {
  const wins = RESULTS[i]!.filter((r) => r.outcome === 'victory');
  return wins.reduce((a, b) => (b.army > a.army ? b : a), wins[0]!);
}

/** Army size right before each gate and at the end of the best route's last gate. */
function peaks(i: number): number[] {
  const best = bestRoute(i);
  const last = trackGatePairs(LEVELS[i]!.track).length - 1;
  const pair = trackGatePairs(LEVELS[i]!.track)[last]!;
  const before = best.beforeGate[last]!;
  return [...best.beforeGate, applyGate(before, gateOf(pair, best.sides[last] === 1 ? 'right' : 'left'))];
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
  'Level 7': [{ gate: 3, obvious: 'left', kind: 'Große Zahl, schlechte Wahl: +150 neben ×3' }],
  'Level 8': [
    { gate: 2, obvious: 'left', kind: 'Kleine Armee, falscher Multiplikator: ×4 neben +50' },
    { gate: 5, obvious: 'left', kind: 'Große Zahl, schlechte Wahl: +200 neben ×2' },
  ],
  'Level 9': [
    { gate: 3, obvious: 'left', kind: 'Reihenfolge zählt: erst +60, dann ×4' },
    { gate: 5, obvious: 'left', kind: 'Große Zahl, schlechte Wahl: +200 neben ×2' },
  ],
  'Level 10': [
    { gate: 2, obvious: 'left', kind: 'Kleine Armee, falscher Multiplikator: ×5 neben +60' },
    { gate: 6, obvious: 'right', kind: 'Große Zahl, schlechte Wahl: +2000 neben ×10' },
  ],
};

/** The levels built by hand. The rules for all levels hold for the generated ones (11 to 20) as well. */
const HAND_BUILT = LEVEL_DATA.length;
/** Small mistakes change what is left at the end of levels 4 to 10 by at most this share; the generated levels keep to `MAX_SWING`. */
const MAX_HAND_BUILT_SWING = 0.25;

describe('the 20 levels', () => {
  it('are 20, named Level 1 to Level 20, each starting with 1 soldier, the first 10 built by hand', () => {
    expect(HAND_BUILT).toBe(10);
    expect(LEVELS.map((l) => l.name)).toEqual(Array.from({ length: 20 }, (_, i) => `Level ${i + 1}`));
    expect(LEVELS.every((l) => l.startArmy === 1)).toBe(true);
  });

  it('follow the difficulty curve (GDD "Schwierigkeitskurve")', () => {
    const ops = (i: number) =>
      new Set<GateOp>(trackGatePairs(LEVELS[i]!.track).flatMap((p) => gatePlaces(p).map((place) => gateOf(p, place).op)));
    LEVELS.forEach((level, i) => {
      const crates = trackCrates(level.track);
      const enemies = trackEnemies(level.track);
      if (i < 3) {
        // 1–3: only +N and ×N, early targets to shoot, but no weapon crates yet.
        expect([...ops(i)].sort(), level.name).toEqual(['add', 'mul']);
        expect(enemies.length, level.name).toBeGreaterThan(0);
        expect(crates.every((c) => c.content.kind === 'soldiers'), level.name).toBe(true);
      } else if (i < 6) {
        // 4–6: −N and ÷N, enemy groups that hurt, no crates.
        expect(ops(i).has('sub') && ops(i).has('div'), level.name).toBe(true);
        expect(enemies.length, level.name).toBeGreaterThan(0);
        expect(crates.length, level.name).toBe(0);
      } else {
        // From 7 on: a weapon crate in every level.
        expect(crates.some((c) => c.content.kind === 'weapon'), level.name).toBe(true);
      }
      // From 11 on: shooting gates in every level, and none before.
      expect(ops(i).has('shoot'), level.name).toBe(i >= 10);
    });
    // Level 10 is the first real boss: the most HP and the fastest strikes so far.
    const boss = LEVELS[9]!.boss;
    expect(LEVELS.slice(0, 9).every((l) => l.boss.hp <= boss.hp && l.boss.strikeInterval >= boss.strikeInterval)).toBe(true);
    // From there on every boss is stronger than the one before.
    for (let i = 10; i < LEVELS.length; i++) {
      expect(LEVELS[i]!.boss.hp, LEVELS[i]!.name).toBeGreaterThan(LEVELS[i - 1]!.boss.hp);
      expect(LEVELS[i]!.boss.strikeInterval, LEVELS[i]!.name).toBeLessThanOrEqual(LEVELS[i - 1]!.boss.strikeInterval);
    }
  });

  LEVELS.forEach((level, i) => {
    it(`${level.name} is won on its best gate route and can be lost`, () => {
      const results = RESULTS[i]!;
      expect(results.every((r) => r.outcome !== null)).toBe(true);
      const wins = results.filter((r) => r.outcome === 'victory');
      expect(wins.length).toBeGreaterThan(0);
      expect(wins.length).toBeLessThan(results.length);
      // The route that takes the gate with more soldiers every time wins.
      const pairs = trackGatePairs(level.track);
      const greedy = play(level, greedyRoute(level));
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
      const checked = check.routes.map((r) => [r.sides.map((s) => (s === 'left' ? -1 : 1)).join(), key(r)]);
      expect(Object.fromEntries(checked)).toEqual(Object.fromEntries(RESULTS[i]!.map((r) => [r.sides.join(), key(r)])));
    });

    it(`${level.name} is short: 30–45 seconds up to level 3, then up to 60`, () => {
      // The whole level with the boss fight, on the best route.
      const best = bestRoute(i);
      expect(best.seconds).toBeGreaterThanOrEqual(MIN_SECONDS);
      expect(best.seconds).toBeLessThanOrEqual(i < 3 ? MAX_SECONDS_EARLY : MAX_SECONDS);
      // A weak army fights the boss for longer, but not forever.
      for (const r of RESULTS[i]!) expect(r.seconds, r.sides.join()).toBeLessThanOrEqual(LONGEST_SECONDS);
    });

    it(`${level.name} never leaves the player waiting for long`, () => {
      for (const r of RESULTS[i]!) {
        // On every route that wins something happens all the time, from the start to the end.
        if (r.outcome === 'victory') expect(r.longestGap, r.sides.join()).toBeLessThanOrEqual(MAX_GAP_SECONDS);
        // A weak army may need longer for a target, but then it is at least shooting.
        expect(r.longestIdle, r.sides.join()).toBeLessThanOrEqual(MAX_GAP_SECONDS);
      }
    });
  });

  it('grow the army a lot from the first level on, and more later', () => {
    expect(Math.max(...peaks(0))).toBeGreaterThanOrEqual(1000);
    expect(Math.max(...peaks(9))).toBeGreaterThan(Math.max(...peaks(0)));
  });

  LEVELS.slice(0, 3).forEach((level, i) => {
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

  LEVELS.slice(3).forEach((level, j) => {
    const i = j + 3;
    it(`${level.name}: enemy groups reach the army on the best route, at a bearable cost`, () => {
      const best = bestRoute(i);
      // Most sections have a horde that gets through, not just one in the whole level.
      expect(best.fights).toBeGreaterThanOrEqual(4);
      expect(best.fightLosses / (best.atBoss + best.fightLosses)).toBeGreaterThanOrEqual(0.05);
      expect(best.fightLosses / (best.atBoss + best.fightLosses)).toBeLessThanOrEqual(0.25);
      // Most other routes lose the whole army on the way, but there is more than one way to win.
      const results = RESULTS[i]!;
      expect(results.filter((r) => r.atBoss === 0).length).toBeGreaterThan(results.length / 2);
      expect(results.filter((r) => r.outcome === 'victory').length).toBeGreaterThanOrEqual(3);
    });
  });

  LEVELS.forEach((level, i) => {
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
      for (const r of RESULTS[i]!) expect(r.maxFigures, r.sides.join()).toBeLessThanOrEqual(1200);
    });
  });

  LEVELS.forEach((level, i) => {
    it(`${level.name} shows every horde on the bridge and in front of the boss (#110)`, () => {
      for (const r of RESULTS[i]!) {
        // The boss stands 2.5 short of the end of the bridge (boss-view.ts) and is about 1 deep to each side.
        expect(r.roomBehind, r.sides.join()).toBeGreaterThan(3.5);
        expect(r.roomBeside, r.sides.join()).toBeGreaterThanOrEqual(0);
      }
    });

    it(`${level.name}: waiting hordes keep clear of each other and of gates, and storm before they are shot at`, () => {
      const run = createLevelRun(level.track, 1, 'pistol', level.boss, RUNNER_CONFIG);
      const extent = run.field.enemies.map((g) => ({ g, half: groupHalfLength(g.count, RUNNER_CONFIG.spacing) }));
      for (const { g, half } of extent) {
        if (g.wake === Infinity) continue;
        expect(g.wake).toBeGreaterThan(Math.max(WEAPONS.pistol.range, WEAPONS.machineGun.range));
        // As soon as the player can make it out until it sets off.
        const from = g.z - Math.max(g.wake, CLEAR_AHEAD);
        if (!isWaiting(g, from - 1e-6) || g.wake >= CLEAR_AHEAD) continue;
        for (const p of trackGatePairs(level.track)) expect(Math.abs(p.distance - g.z)).toBeGreaterThan(half);
        for (const o of trackObstacles(level.track)) expect(Math.abs(o.z - g.z)).toBeGreaterThan(half + obstacleReach(o).depth / 2);
        for (const other of extent) {
          if (other.g === g || other.g.wake >= CLEAR_AHEAD) continue;
          expect(Math.abs(other.g.z - g.z)).toBeGreaterThan(half + other.half);
        }
      }
    });
  });

  it('have obstacles from 11 on, every kind first on its own, none before (#135)', () => {
    const kinds = LEVELS.map((level) => trackObstacles(level.track).map((o) => o.kind));
    kinds.slice(0, HAND_BUILT).forEach((list) => expect(list).toEqual([]));
    expect(kinds.slice(10, 14)).toEqual([['saw', 'saw'], ['hammer', 'hammer'], ['roller', 'roller'], ['abyss', 'abyss']]);
    for (const list of kinds.slice(14)) {
      expect(list).toHaveLength(3);
      expect(new Set(list).size).toBe(3);
    }
    expect(new Set(kinds.slice(14).flat()).size).toBe(4);
  });

  LEVELS.slice(HAND_BUILT).forEach((level, j) => {
    const i = j + HAND_BUILT;
    it(`${level.name}: obstacles stand between the second and the last gate and cost nobody who dodges (#135)`, () => {
      const gates = trackGatePairs(level.track).map((p) => p.distance);
      const obstacles = trackObstacles(level.track);
      for (const o of obstacles) {
        expect(o.z).toBeGreaterThan(gates[1]!);
        expect(o.z).toBeLessThan(gates.at(-1)!);
      }
      // Only an army that loses most of its soldiers in a fight right beside one may touch it: what is left spreads out.
      for (const r of RESULTS[i]!) if (r.outcome === 'victory') expect(r.obstacleLosses, r.sides.join()).toBe(0);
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

  LEVELS.forEach((level, i) => {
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
      for (const e of trackEnemies(level.track)) {
        const shields = i >= 3 && e.speed > RUNNER_CONFIG.speed;
        expect(e.hp ?? STANDARD_ENEMY_HP, `${e.count} at ${e.z}`).toBe(shields ? SHIELD_ENEMY_HP : STANDARD_ENEMY_HP);
      }
    });
  });

  LEVELS.slice(3, HAND_BUILT).forEach((level, j) => {
    const i = j + 3;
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

/** The route that takes, at every gate pair, the gate that leaves more soldiers (played step by step), a shooting gate shot up to its maximum. */
function greedyRoute(level: Level): number[] {
  const pairs = trackGatePairs(level.track);
  const sides: number[] = [];
  for (let g = 0; g < pairs.length; g++) {
    // Army size right before gate g with the choices so far (later gates on the left).
    const { beforeGate } = play(level, [...sides, ...Array<number>(pairs.length - g).fill(-1)]);
    const before = beforeGate[g] ?? 0;
    const pair = pairs[g]!;
    const after = (gate: Gate) => applyGate(before, gate.op === 'shoot' ? hitShootingGate(gate, gate.max - gate.value) : gate);
    sides.push(after(gateOf(pair, 'right')) > after(gateOf(pair, 'left')) ? 1 : -1);
  }
  return sides;
}
