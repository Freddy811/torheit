import { describe, expect, it } from 'vitest';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { TANKS_LEVEL } from './tanks-level.ts';

/** Plays with the army always on one side, until `done`. */
function play(x: number, done: (level: LevelRun) => boolean): LevelRun {
  const level = createLevelRun(TANKS_LEVEL.track, TANKS_LEVEL.startArmy, 'pistol', TANKS_LEVEL.boss, RUNNER_CONFIG);
  while (level.outcome === null && !done(level)) stepLevel(level, 1 / 60, x);
  return level;
}

describe('the test level for tanks', () => {
  it('every route wins', () => {
    const check = checkLevel(TANKS_LEVEL);
    expect(check.wins).toBe(check.routes.length);
  });

  it.each([-1.2, 1.2])('shows a tank beside a handful of soldiers and two beside a big army (x = %d)', (x) => {
    const small = play(x, (l) => l.gates.usedPairs.size === 2);
    expect(small.army.count).toBeLessThan(20);
    expect(small.army.tanks).toHaveLength(1);
    const big = play(x, (l) => l.army.count > 300);
    expect(big.army.tanks).toHaveLength(2);
  });

  it('has an obstacle that takes a tank from whoever runs into it, and both further in', () => {
    expect(play(1.2, (l) => l.obstacles[0]!.status === 'passed').army.tanks).toHaveLength(1);
    expect(play(2, (l) => l.obstacles[0]!.status === 'passed').army.tanks).toEqual([]);
    expect(play(-1.2, (l) => l.obstacles[0]!.status === 'passed').army.tanks).toHaveLength(2);
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(TANKS_LEVEL);
  });
});
