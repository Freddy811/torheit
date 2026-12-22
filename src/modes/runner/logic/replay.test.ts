import { describe, expect, it } from 'vitest';
import { replay, sideOf } from './replay.ts';
import { loadLevel } from './level-format.ts';

const pair = { at: 20, left: { op: 'add', value: 5 }, right: { op: 'add', value: 1 } } as const;
const finale = { boss: { hp: 20, strikeInterval: 5, strike: { kind: 'fixed', amount: 0 } } } as const;

describe('replay: the longest gap', () => {
  it('is the time between two things that happen', () => {
    // Gates after 2, 6 and 14 s, the finale 6 s after the last one.
    const level = loadLevel({ name: 'Gaps', startArmy: 5, sections: [{ length: 40, gates: pair }, { length: 80, gates: pair }, { length: 80, gates: pair }], finale });
    expect(replay(level, ['left', 'left', 'left']).longestGap).toBeCloseTo(8, 1);
  });

  it('is shorter with a crate to shoot down in between', () => {
    const crates = [{ at: 65, x: 0, hp: 1, content: { kind: 'soldiers', amount: 1 } }] as const;
    const level = loadLevel({ name: 'Crate', startArmy: 5, sections: [{ length: 40, gates: pair }, { length: 80, gates: pair, crates: [...crates] }, { length: 80, gates: pair }], finale });
    expect(replay(level, ['left', 'left', 'left']).longestGap).toBeLessThan(7.5);
  });
});

describe('sideOf', () => {
  it('is where the army has to be, also to hit or miss a gliding gate', () => {
    expect(sideOf({ distance: 20, left: pair.left, right: pair.right }, 'left')).toBe(-1);
    const glide = { distance: 20, gate: pair.left, x: 0, width: 3.5, amplitude: 1.75, period: 6, phase: 0 };
    expect(sideOf(glide, 'past')).toBe(-sideOf(glide, 'through'));
  });
});
