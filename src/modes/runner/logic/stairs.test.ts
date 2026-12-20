import { describe, expect, it } from 'vitest';
import { LEVELS } from './levels.ts';
import { STAIRS, reachedStep, soldiersNeeded } from './stairs.ts';

const multiplier = (army: number, best?: number) => reachedStep(army, best).multiplier;

describe('the bonus stairs', () => {
  it('have the steps ×1 to ×5, each harder to reach than the one before', () => {
    expect(STAIRS.map((s) => s.multiplier)).toEqual([1, 2, 3, 4, 5]);
    expect(STAIRS[0]!.percent).toBe(0);
    for (let i = 1; i < STAIRS.length; i++) expect(STAIRS[i]!.percent).toBeGreaterThan(STAIRS[i - 1]!.percent);
  });

  it.each([
    [1, 1],
    [99, 1],
    [100, 2],
    [199, 2],
    [200, 3],
    [399, 3],
    [400, 4],
    [799, 4],
    [800, 5],
    [1000, 5],
    [50_000, 5], // a start army from upgrades may beat the best route
  ])('%i soldiers left of 1000 at best reach ×%i', (army, expected) => {
    expect(multiplier(army, 1000)).toBe(expected);
  });

  it('ask for whole soldiers, rounded up', () => {
    expect(STAIRS.map((s) => soldiersNeeded(s, 739))).toEqual([0, 74, 148, 296, 592]);
    expect(multiplier(591, 739)).toBe(4);
    expect(multiplier(592, 739)).toBe(5);
    expect(soldiersNeeded(STAIRS[1]!, 30)).toBe(3); // no rounding error on top
  });

  it('follow another rule when given one', () => {
    const stairs = [{ multiplier: 1, percent: 0 }, { multiplier: 10, percent: 50 }];
    expect(reachedStep(49, 100, stairs).multiplier).toBe(1);
    expect(reachedStep(50, 100, stairs).multiplier).toBe(10);
  });

  it('stay at ×1 in a level without a best army', () => {
    expect(multiplier(5000)).toBe(1);
  });

  it('give ×5 on the best route of every level', () => {
    for (const level of LEVELS) expect(multiplier(level.bestArmy!, level.bestArmy), level.name).toBe(5);
  });
});
