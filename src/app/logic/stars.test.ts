import { describe, expect, it } from 'vitest';
import { addStars, totalStars } from './stars.ts';

describe('stars per level', () => {
  it('keep the best result', () => {
    let stars = addStars({}, 4, 2);
    expect(stars).toEqual({ 4: 2 });
    stars = addStars(stars, 4, 1);
    expect(stars).toEqual({ 4: 2 });
    stars = addStars(stars, 4, 3);
    expect(addStars(stars, 0, 1)).toEqual({ 0: 1, 4: 3 });
  });

  it('are summed up over the levels there are', () => {
    expect(totalStars({}, 20)).toBe(0);
    expect(totalStars({ 0: 3, 4: 2, 19: 1, 20: 3, x: 3 }, 20)).toBe(6);
  });
});
