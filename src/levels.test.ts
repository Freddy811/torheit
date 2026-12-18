import { describe, expect, it } from 'vitest';
import { LEVEL_BOSSES, LEVELS } from './levels.ts';
import { START_ARMY } from './logic/game-flow.ts';
import { createLevelRun, stepLevel } from './logic/level-run.ts';
import type { Track } from './logic/track.ts';
import { trackGatePairs } from './logic/track.ts';

const DT = 1 / 60;
const CONFIG = { speed: 6, margin: 0.25, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };

/** Plays a level from START_ARMY, taking gate pair i on side `sides[i]`. */
function play(track: Track, index: number, sides: number[]): { outcome: string | null; army: number } {
  const level = createLevelRun(track, START_ARMY, 'pistol', LEVEL_BOSSES[index]!, CONFIG);
  const pairs = trackGatePairs(track);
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
  LEVELS.forEach((track, index) => {
    it(`level ${index + 1} can be won from a start army of ${START_ARMY} and can be lost`, () => {
      const results = allRoutes(trackGatePairs(track).length).map((sides) => play(track, index, sides));
      const wins = results.filter((r) => r.outcome === 'victory');
      expect(results.every((r) => r.outcome !== null)).toBe(true);
      expect(wins.length).toBeGreaterThan(0);
      expect(wins.length).toBeLessThan(results.length);
    });
  });
});

it('every test level has a boss, every crate and group is on its track', () => {
  expect(LEVEL_BOSSES).toHaveLength(LEVELS.length);
  // (level() files anything past the last section into the last one)
  expect(LEVELS.map((t) => t.sections.reduce((n, s) => n + (s.enemies?.length ?? 0) + (s.crates?.length ?? 0), 0))).toEqual([4, 5, 5]);
});
