import { describe, expect, it } from 'vitest';
import { LEVELS } from './levels.ts';
import type { Level } from './logic/level-format.ts';
import { createLevelRun, stepLevel } from './logic/level-run.ts';
import { trackCrates, trackEnemies, trackGatePairs } from './logic/track.ts';

const DT = 1 / 60;
const CONFIG = { speed: 6, margin: 0.25, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };

/** Plays a level from its start army, taking gate pair i on side `sides[i]`. */
function play(data: Level, sides: number[]): { outcome: string | null; army: number } {
  const level = createLevelRun(data.track, data.startArmy, 'pistol', data.boss, CONFIG);
  const pairs = trackGatePairs(data.track);
  for (let f = 0; f < 60 * 120 && level.outcome === null; f++) {
    // Steer towards the side of the next gate pair (or the centre after the last).
    const next = pairs.findIndex((p) => p.distance >= level.army.distance);
    const x = next < 0 ? 0 : sides[next]! * 1.5;
    stepLevel(level, DT, x);
  }
  return { outcome: level.outcome, army: level.army.count };
}

function allRoutes(n: number): number[][] {
  const routes: number[][] = [];
  for (let m = 0; m < 1 << n; m++) routes.push(Array.from({ length: n }, (_, i) => ((m >> i) & 1 ? 1 : -1)));
  return routes;
}

describe('test levels', () => {
  LEVELS.forEach((level) => {
    it(`${level.name} can be won from a start army of ${level.startArmy} and can be lost`, () => {
      const results = allRoutes(trackGatePairs(level.track).length).map((sides) => play(level, sides));
      const wins = results.filter((r) => r.outcome === 'victory');
      expect(results.every((r) => r.outcome !== null)).toBe(true);
      expect(wins.length).toBeGreaterThan(0);
      expect(wins.length).toBeLessThan(results.length);
    });
  });
});

it('the converted test levels keep the gates, crates, groups and bosses of the former ones', () => {
  expect(LEVELS.map((l) => trackGatePairs(l.track).map((p) => p.distance))).toEqual([
    [30, 90, 150, 210, 270],
    [25, 85, 145, 205],
    [30, 90, 150, 210, 270, 330],
  ]);
  expect(LEVELS.map((l) => trackCrates(l.track).map((c) => c.z))).toEqual([[45, 125], [70, 160], [50, 175]]);
  expect(LEVELS.map((l) => trackEnemies(l.track).map((g) => g.z))).toEqual([
    [130, 175],
    [150, 200, 330],
    [120, 240, 350],
  ]);
  expect(LEVELS.map((l) => [l.boss.hp, l.boss.strikeInterval])).toEqual([
    [300, 2],
    [500, 2],
    [800, 1.5],
  ]);
  expect(LEVELS.every((l) => l.startArmy === 1 && l.track.width === 7)).toBe(true);
});
