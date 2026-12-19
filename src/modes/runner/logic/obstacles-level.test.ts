import { describe, expect, it } from 'vitest';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { OBSTACLES_LEVEL } from './obstacles-level.ts';
import { RUNNER_CONFIG } from './runner-config.ts';

/** Plays with the army always as far as it goes on the side `side` picks (−1 left, 1 right); losses per obstacle until the boss. */
function play(side: (level: LevelRun, next: number) => number) {
  const level = createLevelRun(OBSTACLES_LEVEL.track, OBSTACLES_LEVEL.startArmy, 'pistol', OBSTACLES_LEVEL.boss, RUNNER_CONFIG);
  const lost = level.obstacles.map(() => 0);
  const size = level.obstacles.map(() => 0);
  while (level.outcome === null && !level.enteredFinale) {
    const next = level.obstacles.findIndex((o) => o.status !== 'passed');
    if (next >= 0) size[next] = Math.max(size[next]!, level.army.count);
    stepLevel(level, 1 / 60, side(level, next) * 1.05);
    for (const h of level.obstacleHits) lost[h.index]! += h.lost;
  }
  return { level, lost, size };
}

const kinds = OBSTACLES_LEVEL.track.sections.flatMap((s) => (s.obstacles ?? []).map((o) => o.kind));
const toward = (l: LevelRun, next: number) => (next < 0 ? 1 : Math.sign(l.obstacles[next]!.obstacle.x));

describe('the test level for obstacles', () => {
  it('shows all four kinds to a small and to a full army, and an abyss right before the better gate', () => {
    expect(kinds).toEqual(['saw', 'hammer', 'abyss', 'roller', 'saw', 'hammer', 'abyss', 'roller', 'abyss']);
    const { size } = play((l, next) => -toward(l, next));
    expect(Math.max(...size.slice(0, 4))).toBeLessThanOrEqual(30);
    expect(Math.min(...size.slice(4))).toBeGreaterThan(300);
  });

  it('takes some soldiers at every obstacle from an army that runs into it', () => {
    const { level, lost } = play(toward);
    for (const n of lost) expect(n).toBeGreaterThan(0);
    expect(level.army.count).toBeGreaterThan(0);
  });

  it('costs nothing if the army changes sides in time, and wins', () => {
    expect(checkLevel(OBSTACLES_LEVEL).wins).toBeGreaterThan(0);
    const level = createLevelRun(OBSTACLES_LEVEL.track, OBSTACLES_LEVEL.startArmy, 'pistol', OBSTACLES_LEVEL.boss, RUNNER_CONFIG);
    while (!level.enteredFinale) {
      const next = level.obstacles.findIndex((o) => o.status !== 'passed');
      const limit = 7 / 2 - 0.25 - (level.army.count > 100 ? 2.2 : 1.6);
      stepLevel(level, 1 / 60, -toward(level, next) * limit);
      expect(level.obstacleHits).toEqual([]);
    }
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(OBSTACLES_LEVEL);
  });
});
