import { describe, expect, it } from 'vitest';
import { hitsToDestroy, hpLeft } from './hp.ts';

describe('hp', () => {
  it('counts whole hits, the last one may be too much', () => {
    expect(hitsToDestroy(150, 1)).toBe(150);
    expect(hitsToDestroy(150, 20)).toBe(8);
    expect(hpLeft(150, 20)).toBe(130);
    expect(hpLeft(10, 20)).toBe(0);
  });

  it('needs no extra hit because of rounding, in one go or hit by hit', () => {
    for (let percent = 0; percent <= 100; percent += 10) {
      const damage = (100 + percent) / 100;
      for (const hits of [1, 3, 10, 77, 1000]) {
        const hp = (hits * (100 + percent)) / 100;
        expect(hitsToDestroy(hp, damage)).toBe(hits);
        let left = hp;
        for (let i = 0; i < hits; i++) {
          expect(left).toBeGreaterThan(0);
          left = hpLeft(left, damage);
        }
        expect(left).toBe(0);
      }
    }
  });
});
