import { describe, expect, it } from 'vitest';
import { gateOf, gatePlaces } from '../../../core/logic/gate-pairs.ts';
import type { GateOp } from '../../../core/logic/gates.ts';
import { HAND_BUILT, peaks } from '../testing/levels-suite.ts';
import { LEVELS } from './levels.ts';
import { trackCrates, trackEnemies, trackGatePairs, trackObstacles } from './track.ts';

/** The rules for each single level are in levels-1-10.test.ts and so on. */
describe('all levels together', () => {
  it('are named Level 1 to Level 20, each starting with 1 soldier, the first 10 built by hand', () => {
    expect(HAND_BUILT).toBe(10);
    expect(LEVELS.map((l) => l.name)).toEqual(Array.from({ length: 20 }, (_, i) => `Level ${i + 1}`));
    expect(LEVELS.every((l) => l.startArmy === 1)).toBe(true);
  });

  it('follow the difficulty curve (GDD "Schwierigkeitskurve")', () => {
    const ops = (i: number) =>
      new Set<GateOp>(trackGatePairs(LEVELS[i]!.track).flatMap((p) => gatePlaces(p).map((place) => gateOf(p, place).op)));
    LEVELS.forEach((level, i) => {
      const crates = trackCrates(level.track);
      const enemies = trackEnemies(level.track);
      if (i < 3) {
        // 1–3: only +N and ×N, early targets to shoot, but no weapon crates yet.
        expect([...ops(i)].sort(), level.name).toEqual(['add', 'mul']);
        expect(enemies.length, level.name).toBeGreaterThan(0);
        expect(crates.every((c) => c.content.kind === 'soldiers'), level.name).toBe(true);
      } else if (i < 6) {
        // 4–6: −N and ÷N, enemy groups that hurt, no crates.
        expect(ops(i).has('sub') && ops(i).has('div'), level.name).toBe(true);
        expect(enemies.length, level.name).toBeGreaterThan(0);
        expect(crates.length, level.name).toBe(0);
      } else {
        // From 7 on: a weapon crate in every level.
        expect(crates.some((c) => c.content.kind === 'weapon'), level.name).toBe(true);
      }
      // From 11 on: shooting gates in every level, and none before.
      expect(ops(i).has('shoot'), level.name).toBe(i >= 10);
    });
    // Level 10 is the first real boss: the most HP and the fastest strikes so far.
    const boss = LEVELS[9]!.boss;
    expect(LEVELS.slice(0, 9).every((l) => l.boss.hp <= boss.hp && l.boss.strikeInterval >= boss.strikeInterval)).toBe(true);
    // From there on every boss is stronger than the one before. After level 20 his HP follow from what the army carries.
    for (let i = 10; i < 20; i++) {
      expect(LEVELS[i]!.boss.hp, LEVELS[i]!.name).toBeGreaterThan(LEVELS[i - 1]!.boss.hp);
      expect(LEVELS[i]!.boss.strikeInterval, LEVELS[i]!.name).toBeLessThanOrEqual(LEVELS[i - 1]!.boss.strikeInterval);
    }
  });

  it('grow the army a lot from the first level on, and more later', () => {
    expect(Math.max(...peaks(0))).toBeGreaterThanOrEqual(1000);
    expect(Math.max(...peaks(9))).toBeGreaterThan(Math.max(...peaks(0)));
  });

  it('have obstacles from 11 on, every kind first on its own, none before (#135)', () => {
    const kinds = LEVELS.map((level) => trackObstacles(level.track).map((o) => o.kind));
    kinds.slice(0, HAND_BUILT).forEach((list) => expect(list).toEqual([]));
    expect(kinds.slice(10, 14)).toEqual([['saw', 'saw'], ['hammer', 'hammer'], ['roller', 'roller'], ['abyss', 'abyss']]);
    for (const list of kinds.slice(14)) {
      expect(list).toHaveLength(3);
      expect(new Set(list).size).toBe(3);
    }
    expect(new Set(kinds.slice(14).flat()).size).toBe(4);
  });
});
