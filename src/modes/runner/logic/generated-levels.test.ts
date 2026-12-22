import { describe, expect, it } from 'vitest';
import file from './generated-levels.json?raw';
import { GENERATED_LEVELS } from './generated-levels.ts';
import { FIRST_GENERATED_LEVEL } from './level-generator.ts';

/** `npm run levels` (tools/levels.mjs) writes generated-levels.json; whether the levels are up to date is checked in generated-levels-11-20.test.ts and so on, best-armies.json in levels-1-10.test.ts and so on. */
describe('generated-levels.json', () => {
  it('has every level once, in order, and nothing was changed by hand', () => {
    expect(GENERATED_LEVELS.map(({ number }) => number)).toEqual(GENERATED_LEVELS.map((_, i) => FIRST_GENERATED_LEVEL + i));
    expect(file).toBe(`${JSON.stringify(GENERATED_LEVELS, null, 1)}\n`);
  });
});
