import { describe, expect, it } from 'vitest';
import { createRandom, mixSeed } from '../../../core/logic/random.ts';
import { GATE_BLOCKS, TARGET_BLOCKS, blocksFor, round2 } from './level-blocks.ts';
import { checkLevel } from './level-check.ts';
import { loadLevel, validateLevel } from './level-format.ts';
import { MAX_SWING, attemptLevel, difficulty, generateLevel } from './level-generator.ts';
import { worstSmallMistake } from './small-mistakes.ts';

describe('the random numbers', () => {
  it('are the same for the same seed', () => {
    const numbers = (seed: number) => Array.from({ length: 5 }, createRandom(seed));
    expect(numbers(mixSeed(11, 3))).toEqual(numbers(mixSeed(11, 3)));
    expect(mixSeed(11, 3)).not.toBe(mixSeed(3, 11));
  });

  it('spread well even for neighbouring seeds, and no seed is 0', () => {
    const seeds = Array.from({ length: 1000 }, (_, i) => mixSeed(0, i));
    expect(new Set(seeds).size).toBe(1000);
    expect(seeds).not.toContain(0);
    const mean = seeds.reduce((sum, seed) => sum + createRandom(seed)(), 0) / 1000;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

/** Needs only a few attempts, so the tests stay quick. */
const SEED = 6;

describe('generateLevel', () => {
  const level = generateLevel(12, SEED);

  it('makes the same level from the same number and seed, and another one from another seed', () => {
    expect(attemptLevel(12, SEED, level.attempt)).toEqual(level);
    expect(generateLevel(12, 5).data).not.toEqual(level.data);
  }, 60_000);

  it('throws away attempts that do not pass and takes the first one that does', () => {
    expect(level.attempt).toBeGreaterThan(0);
    for (let i = 0; i < level.attempt; i++) expect(attemptLevel(12, SEED, i)).toBeNull();
    expect(attemptLevel(12, SEED, level.attempt)).toEqual(level);
  });

  it('makes a valid level that the checker finds winnable, but not easy', () => {
    expect(validateLevel(level.data)).toEqual([]);
    const { minWins, maxWins } = difficulty(12);
    for (const switchLead of [Infinity, 1]) {
      const check = checkLevel(loadLevel(level.data), { switchLead });
      expect(check.wins).toBeGreaterThanOrEqual(minWins);
      expect(check.wins).toBeLessThanOrEqual(maxWins);
      expect(check.best!.sides).toEqual(level.route);
    }
  });

  it('makes no level that hangs on a soldier or 5 % of the army (#117)', () => {
    expect(worstSmallMistake(loadLevel(level.data), level.route, level.check.best!.army)).toBeLessThanOrEqual(MAX_SWING);
  });

  it('also works far beyond the levels of today (#51)', () => {
    const far = generateLevel(40, 7);
    expect(far.check.beatable).toBe(true);
    expect(far.data.finale.boss.hp).toBe(difficulty(40).bossHp);
  }, 60_000);

  it('leaves the levels before 11 to the hand-built ones', () => {
    expect(() => generateLevel(10)).toThrow(RangeError);
    expect(() => generateLevel(11.5)).toThrow(RangeError);
  });
});

describe('the difficulty', () => {
  it('grows with the level number, from where level 10 ends', () => {
    expect(difficulty(11).bossHp).toBeGreaterThan(39000);
    for (let n = 11; n < 60; n++) {
      const [a, b] = [difficulty(n), difficulty(n + 1)];
      expect(b.bossHp).toBeGreaterThan(a.bossHp);
      expect(b.strikeInterval).toBeLessThanOrEqual(a.strikeInterval);
      expect(b.reserve).toBeLessThanOrEqual(a.reserve);
      expect(b.fightLoss).toBeGreaterThanOrEqual(a.fightLoss);
      expect(b.pressure).toBeGreaterThanOrEqual(a.pressure);
      expect(b.maxWins).toBeLessThanOrEqual(a.maxWins);
    }
  });
});

describe('the blocks', () => {
  it('appear from the level on that the GDD "Schwierigkeitskurve" names', () => {
    const roles = (number: number) => new Set(GATE_BLOCKS.filter((b) => b.from <= number).map((b) => b.role));
    expect(roles(3)).toEqual(new Set(['opening', 'growth']));
    expect(roles(4)).toContain('red');
    expect(roles(10)).not.toContain('shoot');
    expect(roles(11)).toContain('shoot');
    expect(blocksFor(TARGET_BLOCKS, 6, 'weapon')).toEqual([]);
    expect(blocksFor(TARGET_BLOCKS, 7, 'weapon')).toHaveLength(1);
  });

  it('keep their promise: the good gate is better, and shooting gates start red', () => {
    const random = createRandom(1);
    for (const { name, role, build } of GATE_BLOCKS) {
      const army = role === 'opening' ? 1 : name.startsWith('Small') ? 10 : 100;
      const gates = build({ army, growth: role === 'opening' ? 10 : 3, hits: 400, rival: 0.6, random })!;
      expect(gates, name).not.toBeNull();
      const after = (gate: typeof gates.good) =>
        ({ add: army + gate.value, sub: army - gate.value, mul: army * gate.value, div: army / gate.value, shoot: army + ('max' in gate ? gate.max : 0) })[gate.op];
      expect(after(gates.good), name).toBeGreaterThan(after(gates.bad));
      for (const gate of [gates.good, gates.bad]) if (gate.op === 'shoot') expect(gate.value, name).toBeLessThan(0);
      if (role === 'shoot') expect([gates.good.op, gates.bad.op], name).toContain('shoot');
    }
  });

  it('use numbers that are quick to read', () => {
    expect([1, 7, 10, 16, 123, 1249, 98765].map(round2)).toEqual([1, 7, 10, 16, 120, 1200, 99000]);
  });
});
