import { describe, expect, it } from 'vitest';
import { gateOf, gatePlaces, isGliding } from '../../../core/logic/gate-pairs.ts';
import type { GateOp } from '../../../core/logic/gates.ts';
import { HAND_BUILT, peaks } from '../testing/levels-suite.ts';
import { checkLevel } from './level-check.ts';
import { LEVELS } from './levels.ts';
import { trackCrates, trackEnemies, trackGatePairs, trackObstacles } from './track.ts';

/** The rules for each single level are in levels-1-10.test.ts and so on. */
describe('all levels together', () => {
  it('are named Level 1 to Level 30, each starting with 1 soldier, the first 6 built by hand', () => {
    expect(HAND_BUILT).toBe(6);
    expect(LEVELS.map((l) => l.name)).toEqual(Array.from({ length: 30 }, (_, i) => `Level ${i + 1}`));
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
        // From 7 on: a choice of weapons in every level, from 11 on a weapon crate as well.
        expect(ops(i).has('weapon'), level.name).toBe(true);
        expect(crates.some((c) => c.content.kind === 'weapon'), level.name).toBe(i >= 10);
      }
      // From 11 on: shooting gates in every level, unless a gliding gate or a third weapon gate takes their place.
      expect(ops(i).has('shoot'), level.name).toBe(i >= 10 && ![21, 24, 25, 27, 29, 30].includes(i + 1));
    });
    // Level 10 is the first real boss: the most HP and the fastest strikes so far.
    const boss = LEVELS[9]!.boss;
    expect(LEVELS.slice(0, 9).every((l) => l.boss.hp <= boss.hp && l.boss.strikeInterval >= boss.strikeInterval)).toBe(true);
    // From there on every boss is stronger; how much follows from the army and the weapon it carries.
    for (let i = 10; i < LEVELS.length; i++) {
      expect(LEVELS[i]!.boss.hp, LEVELS[i]!.name).toBeGreaterThan(boss.hp);
      expect(LEVELS[i]!.boss.strike).toMatchObject({ kind: 'fraction', fraction: 0.1 });
      expect(LEVELS[i]!.boss.strikeInterval, LEVELS[i]!.name).toBeLessThanOrEqual(LEVELS[i - 1]!.boss.strikeInterval);
    }
  });

  it('make each weapon from the gates the best choice somewhere (#164)', () => {
    const best = LEVELS.slice(HAND_BUILT).flatMap((level) => {
      const { sides } = checkLevel(level).best!;
      return trackGatePairs(level.track).flatMap((pair, g) => {
        const gate = isGliding(pair) ? pair.gate : sides[g] === 'left' ? pair.left : pair.right;
        return gate.op === 'weapon' ? [gate.weapon] : [];
      });
    });
    expect(new Set(best)).toEqual(new Set(['machineGun', 'rocket']));
  });

  it('grow the army a lot from the first level on, and more later', () => {
    expect(Math.max(...peaks(0))).toBeGreaterThanOrEqual(1000);
    expect(Math.max(...peaks(9))).toBeGreaterThan(Math.max(...peaks(0)));
  });

  it('introduce gliding gates in 21, upgrades in 22, the tank in 23 and a third weapon gate in 24, then mix them (#146)', () => {
    const news = LEVELS.map((level) => {
      const rows = trackGatePairs(level.track);
      const kinds = new Set(trackCrates(level.track).map((c) => c.content.kind));
      const weaponGates = rows.filter((row) => !isGliding(row) && [row.left.op, row.right.op].includes('weapon')).length;
      return [rows.some(isGliding) && 'glide', kinds.has('boost') && 'boost', kinds.has('tank') && 'tank', weaponGates > 2 && 'third'].filter(Boolean);
    });
    for (const list of news.slice(0, 20)) expect(list).toEqual([]);
    expect(news.slice(20, 24)).toEqual([['glide'], ['boost'], ['tank'], ['third']]);
    for (const list of news.slice(24)) expect(list).toEqual(expect.arrayContaining(['boost', 'tank']));
    const levelsWith = (what: string) => news.flatMap((list, i) => (i >= 24 && list.includes(what) ? [i + 1] : []));
    expect(levelsWith('glide')).toEqual([25, 27, 29]);
    expect(levelsWith('third')).toEqual([30]);
  });

  it('have runners and archers in every level from 21 on, first alone, later also mixed, but never everywhere (#46)', () => {
    LEVELS.forEach((level, i) => {
      const enemies = trackEnemies(level.track);
      const types = new Set(enemies.map((e) => e.type));
      expect([types.has('runner'), types.has('archer')], level.name).toEqual([i >= 20, i >= 20]);
      if (i < 20) return;
      const mixed = level.track.sections.filter((s) => s.enemies!.some((e) => e.wake !== undefined && e.type === 'archer'));
      expect(mixed.length, level.name).toBe([21, 22, 26, 29].includes(i + 1) ? 0 : 1);
      const plain = level.track.sections.filter((s) => s.enemies!.every((e) => e.type === undefined));
      expect(plain.length, level.name).toBeGreaterThanOrEqual(level.track.sections.length - 2);
    });
  });

  it('have obstacles from 11 on, every kind first on its own, none before (#135)', () => {
    const kinds = LEVELS.map((level) => trackObstacles(level.track).map((o) => o.kind));
    kinds.slice(0, 10).forEach((list) => expect(list).toEqual([]));
    expect(kinds.slice(10, 14)).toEqual([['saw', 'saw'], ['hammer', 'hammer'], ['roller', 'roller'], ['abyss', 'abyss']]);
    for (const list of kinds.slice(14)) {
      expect(list).toHaveLength(3);
      expect(new Set(list).size).toBe(3);
    }
    expect(new Set(kinds.slice(14).flat()).size).toBe(4);
  });
});
