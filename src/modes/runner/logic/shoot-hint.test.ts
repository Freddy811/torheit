import { describe, expect, it } from 'vitest';
import { createLevelRun } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { shootingGateInRange } from './shoot-hint.ts';

/** Gates of level `n` (1-based) in front of which the hint is due. */
function duePairs(n: number): number[] {
  const data = LEVELS[n - 1]!;
  const level = createLevelRun(data.track, data.startArmy, 'pistol', data.boss, RUNNER_CONFIG);
  return level.gatePairs.flatMap((pair, i) => {
    level.army.distance = pair.distance - 25;
    return shootingGateInRange(level) ? [i] : [];
  });
}

describe('shootingGateInRange', () => {
  it('is first true in level 11, in front of its only shooting gate', () => {
    for (let n = 1; n <= 10; n++) expect(duePairs(n)).toEqual([]);
    expect(duePairs(11)).toEqual([4]);
  });

  it('is true from shooting range on until the gate is passed', () => {
    const data = LEVELS[10]!;
    const level = createLevelRun(data.track, data.startArmy, 'pistol', data.boss, RUNNER_CONFIG);
    const gate = level.gatePairs[4]!.distance;
    const due = [31, 30, 1, 0].map((ahead) => {
      level.army.distance = gate - ahead;
      return shootingGateInRange(level);
    });
    expect(due).toEqual([false, true, true, false]);
  });
});
