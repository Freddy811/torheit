import { describe, expect, it } from 'vitest';
import { addDefeat, clearDefeats, hordeCut } from './defeat-help.ts';

describe('hordeCut', () => {
  it('begins with the third defeat, grows with every further one and stops at 20 %', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 100].map((n) => hordeCut({ 4: n }, 4))).toEqual([0, 0, 0, 5, 10, 15, 20, 20, 20]);
  });

  it('only counts the defeats of the same level', () => {
    expect(hordeCut({ 4: 6 }, 5)).toBe(0);
    expect(hordeCut({}, 4)).toBe(0);
  });

  it('follows other rules', () => {
    expect([1, 2, 3, 4].map((n) => hordeCut({ 0: n }, 0, { from: 2, perDefeat: 10, max: 15 }))).toEqual([0, 10, 15, 15]);
  });
});

describe('counting defeats', () => {
  it('counts per level and forgets only the level that was won', () => {
    const defeats = addDefeat(addDefeat(addDefeat({}, 4), 4), 7);
    expect(defeats).toEqual({ 4: 2, 7: 1 });
    expect(clearDefeats(defeats, 4)).toEqual({ 7: 1 });
    expect(clearDefeats({}, 4)).toEqual({});
  });
});
