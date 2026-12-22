import { describe, expect, it } from 'vitest';
import { vehicleStrength } from '../../../core/logic/vehicles.ts';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { VEHICLES_LEVEL } from './vehicles-level.ts';

/** Plays with the army always on one side, until `done`. */
function play(x: number, done: (level: LevelRun) => boolean): LevelRun {
  const level = createLevelRun(VEHICLES_LEVEL.track, VEHICLES_LEVEL.startArmy, 'pistol', VEHICLES_LEVEL.boss, RUNNER_CONFIG);
  while (level.outcome === null && !done(level)) stepLevel(level, 1 / 60, x);
  return level;
}

const kinds = (level: LevelRun) => level.army.vehicles.map((v) => v.kind).sort();

describe('the test level for vehicles', () => {
  it('every route wins', () => {
    const check = checkLevel(VEHICLES_LEVEL);
    expect(check.wins).toBe(check.routes.length);
  });

  it.each([-1.2, 1.2])('damages the tank of a small army in the first fight (x = %d)', (x) => {
    const { army } = play(x, (l) => l.contacts.length > 0);
    const tank = army.vehicles.find((v) => v.kind === 'tank')!;
    expect(tank.strength).toBeLessThan(10);
    expect(army.count).toBe(vehicleStrength(army.vehicles)); // no soldier left
  });

  it('then gives a second one of each, and a big army', () => {
    const level = play(-1.2, (l) => l.army.count > 300);
    expect(kinds(level)).toEqual(['helicopter', 'helicopter', 'tank', 'tank']);
  });

  it('has an obstacle that takes tanks, but no helicopter', () => {
    const level = play(1.2, (l) => l.obstacles[0]!.status === 'passed');
    expect(kinds(level)).toEqual(['helicopter', 'helicopter']);
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(VEHICLES_LEVEL);
  });
});
