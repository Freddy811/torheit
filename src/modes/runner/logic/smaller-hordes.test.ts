import { describe, expect, it } from 'vitest';
import { DEFEAT_HELP } from '../../../app/logic/defeat-help.ts';
import { checkLevel } from './level-check.ts';
import { LEVELS } from './levels.ts';
import { withSmallerHordes } from './smaller-hordes.ts';
import { trackEnemies, type Track } from './track.ts';

const TRACK: Track = {
  width: 6,
  sections: [
    { length: 40, enemies: [{ count: 100, z: 20, speed: 2, wake: 30 }, { count: 1, z: 30, speed: 0 }] },
    { length: 40 },
  ],
  finale: { length: 20 },
};

describe('withSmallerHordes', () => {
  it('changes nothing without help', () => {
    expect(withSmallerHordes(TRACK, 0)).toBe(TRACK);
  });

  it('shrinks every horde but leaves at least one enemy, and does not touch the level data', () => {
    const before = structuredClone(TRACK);
    const helped = withSmallerHordes(TRACK, 15);
    expect(trackEnemies(helped)).toEqual([{ count: 85, z: 20, speed: 2, wake: 30 }, { count: 1, z: 30, speed: 0 }]);
    expect({ ...helped, sections: null }).toEqual({ ...TRACK, sections: null });
    expect(helped.sections[1]).toBe(TRACK.sections[1]);
    expect(TRACK).toEqual(before);
  });

  // Levels 4 to 20 are the ones in which only a few routes win.
  it('lets more routes win with the first step already, and more still at the limit', { timeout: 60_000 }, () => {
    for (const level of LEVELS.slice(3)) {
      const wins = [0, DEFEAT_HELP.perDefeat, DEFEAT_HELP.max].map(
        (percent) => checkLevel({ ...level, track: withSmallerHordes(level.track, percent) }).wins,
      );
      expect(wins[1], level.name).toBeGreaterThan(wins[0]!);
      expect(wins[2], level.name).toBeGreaterThanOrEqual(wins[1]!);
    }
  });
});
