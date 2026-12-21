import { describe, expect, it } from 'vitest';
import { baseCoins, levelCoins } from './coins.ts';

describe('coins for a level', () => {
  it('start at the base amount and grow with the level', () => {
    expect([0, 1, 9, 19].map((level) => baseCoins(level))).toEqual([50, 60, 140, 240]);
    expect(baseCoins(2, { first: 7, perLevel: 3 })).toBe(13);
  });

  it('are base × multiplier × (1 + coin bonus)', () => {
    expect(levelCoins(0, 1)).toBe(50);
    expect(levelCoins(4, 3)).toBe(270);
    expect(levelCoins(4, 3, 10)).toBe(297);
    expect(levelCoins(4, 3, 100)).toBe(540);
    expect(levelCoins(4, 0, 100)).toBe(0);
  });

  it('need no rounding with the real rules, whatever the bonus', () => {
    for (let level = 0; level < 40; level++) {
      for (let bonus = 0; bonus <= 100; bonus += 10) {
        const exact = (baseCoins(level) / 10) * ((100 + bonus) / 10);
        expect(levelCoins(level, 1, bonus)).toBe(exact);
      }
    }
  });

  it('are whole numbers with any other rules, too', () => {
    expect(levelCoins(0, 1, 10, { first: 7, perLevel: 0 })).toBe(8); // 7.7
  });
});
