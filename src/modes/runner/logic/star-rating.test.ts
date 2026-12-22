import { describe, expect, it } from 'vitest';
import { MAX_STARS } from '../../../app/logic/stars.ts';
import { LEVELS } from './levels.ts';
import { STAR_PERCENTS, starsFor } from './star-rating.ts';

describe('starsFor', () => {
  it.each([
    [1, 1],
    [499, 1],
    [500, 2],
    [899, 2],
    [900, 3],
    [1000, 3],
    [50_000, 3], // a start army from upgrades may beat the best route
  ])('gives for %i soldiers left of 1000 at best %i stars', (army, stars) => {
    expect(starsFor(army, 1000)).toBe(stars);
  });

  it('asks for whole soldiers, rounded up', () => {
    expect([369, 370, 665, 666].map((army) => starsFor(army, 739))).toEqual([1, 2, 2, 3]);
  });

  it('gives one star in a level without a best army', () => {
    expect(starsFor(5000, undefined)).toBe(1);
  });

  it('gives all stars on the best route of every level', () => {
    expect(STAR_PERCENTS).toHaveLength(MAX_STARS);
    for (const level of LEVELS) expect(starsFor(level.bestArmy!, level.bestArmy), level.name).toBe(MAX_STARS);
  });
});
