import { describe, expect, it } from 'vitest';
import { LEVELS, RUN_SPEED } from './levels.ts';
import type { Level } from './logic/level-format.ts';
import { createLevelRun, stepLevel, type LevelRun } from './logic/level-run.ts';
import { applyGate, type GateOp } from './logic/gates.ts';
import { trackCrates, trackEnemies, trackGatePairs } from './logic/track.ts';

const DT = 1 / 60;
/** The game's settings (main.ts). */
const CONFIG = { speed: RUN_SPEED, margin: 0.25, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };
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
}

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

/** Plays a level from its start army, taking gate pair i on side `sides[i]` (−1 left, 1 right). */
function play(data: Level, sides: readonly number[]): PlayResult {
  const level = createLevelRun(data.track, data.startArmy, 'pistol', data.boss, CONFIG);
  const pairs = trackGatePairs(data.track);
  const beforeGate: number[] = [];
  let frames = 0;
  let lastEvent = 0;
  let longestGap = 0;
  let lastAction = 0;
  let longestIdle = 0;
  for (; frames < 60 * 300 && level.outcome === null; frames++) {
    // Steer towards the side of the next gate pair (or the centre after the last).
    const next = pairs.findIndex((p) => p.distance >= level.army.distance);
    const x = next < 0 ? 0 : sides[next]! * 1.5;
    stepLevel(level, DT, x);
    for (const e of level.gateEvents) if (e.type === 'gate') beforeGate.push(e.before);
    if (somethingHappened(level)) {
      longestGap = Math.max(longestGap, (frames + 1 - lastEvent) * DT);
      lastEvent = frames + 1;
    }
    if (somethingHappened(level) || level.hits.length > 0) {
      longestIdle = Math.max(longestIdle, (frames + 1 - lastAction) * DT);
      lastAction = frames + 1;
    }
  }
  return { outcome: level.outcome, army: level.army.count, seconds: frames * DT, beforeGate, longestGap, longestIdle };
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
  return [...best.beforeGate, applyGate(before, best.sides[last] === 1 ? pair.right : pair.left)];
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

describe('the 10 levels', () => {
  it('are 10, named Level 1 to Level 10, each starting with 1 soldier', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(Array.from({ length: 10 }, (_, i) => `Level ${i + 1}`));
    expect(LEVELS.every((l) => l.startArmy === 1)).toBe(true);
  });

  it('follow the difficulty curve (GDD "Schwierigkeitskurve")', () => {
    const ops = (i: number) =>
      new Set<GateOp>(trackGatePairs(LEVELS[i]!.track).flatMap((p) => [p.left.op, p.right.op]));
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
        // 7–10: a weapon crate in every level.
        expect(crates.some((c) => c.content.kind === 'weapon'), level.name).toBe(true);
      }
    });
    // Level 10 is the first real boss: the most HP and the fastest strikes.
    const boss = LEVELS[9]!.boss;
    expect(LEVELS.every((l) => l.boss.hp <= boss.hp && l.boss.strikeInterval >= boss.strikeInterval)).toBe(true);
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

  it('forgive one wrong gate in level 1', () => {
    const greedy = greedyRoute(LEVELS[0]!);
    greedy.forEach((_, g) => {
      const oneWrong = greedy.map((side, j) => (j === g ? -side : side));
      expect(play(LEVELS[0]!, oneWrong).outcome, `gate ${g + 1}`).toBe('victory');
    });
  });

  LEVELS.slice(3).forEach((level, j) => {
    const i = j + 3;
    it(`${level.name} has a trap where the obvious gate is the wrong one`, () => {
      const traps = TRAPS[level.name] ?? [];
      expect(traps.length).toBeGreaterThan(0);
      const best = bestRoute(i);
      const pairs = trackGatePairs(level.track);
      for (const trap of traps) {
        const pair = pairs[trap.gate - 1]!;
        const before = best.beforeGate[trap.gate - 1]!;
        const obvious = trap.obvious === 'left' ? pair.left : pair.right;
        const other = trap.obvious === 'left' ? pair.right : pair.left;
        // The best route walks around the obvious gate …
        expect(best.sides[trap.gate - 1], trap.kind).toBe(trap.obvious === 'left' ? 1 : -1);
        // … because there it gives fewer soldiers.
        expect(applyGate(before, obvious), trap.kind).toBeLessThan(applyGate(before, other));
      }
    });
  });
});

/** The route that takes, at every gate pair, the gate that leaves more soldiers (played step by step). */
function greedyRoute(level: Level): number[] {
  const pairs = trackGatePairs(level.track);
  const sides: number[] = [];
  for (let g = 0; g < pairs.length; g++) {
    // Army size right before gate g with the choices so far (later gates on the left).
    const { beforeGate } = play(level, [...sides, ...Array<number>(pairs.length - g).fill(-1)]);
    const before = beforeGate[g] ?? 0;
    const pair = pairs[g]!;
    sides.push(applyGate(before, pair.right) > applyGate(before, pair.left) ? 1 : -1);
  }
  return sides;
}
