import { describe, expect, it } from 'vitest';
import { checkLevel } from './level-check.ts';
import { loadLevel } from './level-format.ts';
import { shareAfter, smallMistakes, worstSmallMistake } from './small-mistakes.ts';

/** 20 soldiers, then ×3 = 60, the third gate changes nothing. The boss hits once, after 10 s, and wipes out the army: 60 pistols deal 600 until then. */
const level = (bossHp: number) =>
  loadLevel({
    startArmy: 1,
    sections: [
      { gates: { left: { op: 'add', value: 19 }, right: { op: 'add', value: 1 } } },
      { gates: { left: { op: 'mul', value: 3 }, right: { op: 'mul', value: 1 } } },
      { gates: { left: { op: 'mul', value: 1 }, right: { op: 'sub', value: 1 } } },
    ],
    finale: { boss: { hp: bossHp, strikeInterval: 10, strike: { kind: 'fraction', fraction: 1 } } },
  });

describe('small mistakes (#117)', () => {
  it('are a soldier behind the first gate and 5 % behind the others', () => {
    expect(smallMistakes(3).map(({ gate, army }) => [gate, army(100)])).toEqual([[0, 99], [0, 101], [1, 95], [1, 105], [2, 95], [2, 105]]); // prettier-ignore
  });

  it('cost as much as they take when nothing makes them bigger', () => {
    const easy = level(1);
    const { sides, army } = checkLevel(easy).best!;
    expect(army).toBe(60);
    expect(smallMistakes(2).map((m) => shareAfter(easy, sides, army, m))).toEqual([57 / 60, 63 / 60, 57 / 60, 63 / 60]);
    expect(worstSmallMistake(easy, sides, army)).toBeCloseTo(0.05);
  });

  it('count as the whole army when they lose the level', () => {
    const close = level(590);
    const { sides, army } = checkLevel(close).best!;
    expect(shareAfter(close, sides, army, smallMistakes(2)[0]!)).toBe(0);
    expect(worstSmallMistake(close, sides, army)).toBe(1);
  });
});
