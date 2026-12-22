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

  it('comes to an end whatever the damage: a rest always takes at least one more hit (#164)', () => {
    expect(hitsToDestroy(2e-9, 2.6)).toBe(1);
    expect(hitsToDestroy(0, 2.6)).toBe(0);
    for (const damage of [1.1, 1.3, 2.6, 3.2, 6.5]) {
      let left = 162_086;
      let shots = 0;
      while (left > 0) {
        const used = Math.min(317, hitsToDestroy(left, damage));
        expect(used).toBeGreaterThan(0);
        left = hpLeft(left, used * damage);
        shots += used;
      }
      expect(Math.abs(shots - 162_086 / damage)).toBeLessThanOrEqual(2);
    }
  });
});
