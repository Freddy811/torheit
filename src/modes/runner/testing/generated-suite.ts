import { describe, expect, it } from 'vitest';
import { GENERATED_LEVELS } from '../logic/generated-levels.ts';
import { attemptLevel } from '../logic/level-generator.ts';

/**
 * Makes levels `from` to `to` again and compares them with
 * generated-levels.json. All checks of the generator run again, too. That takes
 * seconds per level, so every ten levels have a test file of their own.
 */
export function describeGenerated(from: number, to: number): void {
  describe(`generated levels ${from} to ${to}`, () => {
    const levels = GENERATED_LEVELS.filter(({ number }) => number >= from && number <= to);
    it.each(levels)('level $number is what the generator makes and passes its checks', ({ number, attempt, data }) => {
      const level = attemptLevel(number, number, attempt);
      expect(level && JSON.stringify(level.data), 'out of date: run `npm run levels`').toBe(JSON.stringify(data));
    });
  });
}
