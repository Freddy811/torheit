import { describe, expect, it } from 'vitest';
import { isGliding } from '../../../core/logic/gate-pairs.ts';
import { hammerLift } from '../../../core/logic/obstacles.ts';
import { createRandom, mixSeed } from '../../../core/logic/random.ts';
import { GATE_BLOCKS, GLIDE_BLOCKS, TARGET_BLOCKS, armsFor, blocksFor, featuresFor, foesFor, obstaclesFor, round2, withFoe } from './level-blocks.ts';
import { checkLevel } from './level-check.ts';
import { loadLevel, validateLevel } from './level-format.ts';
import { MAX_SWING, attemptLevel, difficulty, generateLevel, shieldHp, winChance } from './level-generator.ts';
import { WEAPON_IDS, stagedWeapon, type WeaponId } from '../../../core/logic/weapons.ts';
import { RUN_SPEED } from './runner-config.ts';
import { worstSmallMistake } from './small-mistakes.ts';
import { finaleStart, trackGatePairs, trackObstacles } from './track.ts';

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
const SEED = 17;

describe('generateLevel', () => {
  const level = generateLevel(13, SEED);

  it('makes the same level from the same number and seed, and another one from another seed', () => {
    expect(attemptLevel(13, SEED, level.attempt)).toEqual(level);
    expect(generateLevel(13, 32).data).not.toEqual(level.data);
  }, 60_000);

  it('throws away attempts that do not pass and takes the first one that does', () => {
    expect(level.attempt).toBeGreaterThan(0);
    for (let i = 0; i < level.attempt; i++) expect(attemptLevel(13, SEED, i)).toBeNull();
    expect(attemptLevel(13, SEED, level.attempt)).toEqual(level);
  });

  it('makes a valid level that the checker finds winnable, but not easy', () => {
    expect(validateLevel(level.data)).toEqual([]);
    const { minWins, maxWins } = difficulty(13);
    for (const switchLead of [Infinity, 1]) {
      const check = checkLevel(loadLevel(level.data), { switchLead });
      expect(check.wins).toBeGreaterThanOrEqual(minWins);
      expect(check.wins).toBeLessThanOrEqual(maxWins);
      expect(check.best!.sides).toEqual(level.route);
    }
  });

  it('places the obstacles of the level, the hammer so that it strikes as the army is below it (#135)', () => {
    // If the generator changes: `npm run levels -- 12 12 --seed 12 --dry`.
    const obstacles = trackObstacles(loadLevel(attemptLevel(12, 12, 211)!.data).track);
    expect(obstacles.map((o) => o.kind)).toEqual(['hammer', 'hammer']);
    for (const o of obstacles) {
      expect(hammerLift(o, o.z / RUN_SPEED + 0.01)).toBe(0);
      expect(hammerLift(o, o.z / RUN_SPEED - 0.05)).toBeGreaterThan(0);
    }
  });

  it('makes no level that hangs on a soldier or 5 % of the army (#117)', () => {
    expect(worstSmallMistake(loadLevel(level.data), level.route, level.check.best!.army)).toBeLessThanOrEqual(MAX_SWING);
  });

  describe('far beyond the levels of today (#51)', () => {
    // The first attempt that passes with this seed. If the generator changes: `npm run levels -- 40 40 --dry`.
    const far = attemptLevel(40, 40, 7301)!;

    it('makes a valid level with everything that level 40 has (#146)', () => {
      expect(far).not.toBeNull();
      expect(validateLevel(far.data)).toEqual([]);
      expect(far.check.beatable).toBe(true);
      const { track } = loadLevel(far.data);
      const rows = trackGatePairs(track);
      const features = featuresFor(40)!;
      expect(rows.filter(isGliding)).toHaveLength(features.catches + features.dodges);
      const crates = track.sections.flatMap((s) => (s.crates ?? []).map((c) => c.content));
      expect(crates).toEqual(expect.arrayContaining([...features.crates, { kind: 'weapon' }]));
      const weaponGates = rows.filter((row) => !isGliding(row) && [row.left.op, row.right.op].includes('weapon'));
      expect(weaponGates).toHaveLength(armsFor(40).gates.length);
    });

    it('has a + on the planned route at the last gate, which shrinks every earlier lead or lag (#146)', () => {
      const last = trackGatePairs(loadLevel(far.data).track).at(-1)!;
      if (isGliding(last)) throw new Error('the last gate glides');
      expect((far.route.at(-1) === 'left' ? last.left : last.right).op).toBe('add');
    });

    it('lets the boss fall halfway between two strikes, after four of them (#146)', () => {
      const { track, boss } = loadLevel(far.data);
      const fight = far.check.best!.seconds - finaleStart(track) / RUN_SPEED;
      expect(fight / boss.strikeInterval).toBeGreaterThan(4.4);
      expect(fight / boss.strikeInterval).toBeLessThan(4.6);
    });

    it('ends every lost boss fight soon, however small the army (#146)', () => {
      for (const { seconds, sides } of far.check.routes) expect(seconds, sides.join()).toBeLessThanOrEqual(75);
    });
  });

  it('leaves the levels before 7 to the hand-built ones', () => {
    expect(() => generateLevel(6)).toThrow(RangeError);
    expect(() => generateLevel(11.5)).toThrow(RangeError);
  });
});

describe('the difficulty', () => {
  it('counts how often someone wins who is right at 70 % of the gates (#146)', () => {
    const route = (first: 'left' | 'right', second: 'left' | 'right', won: boolean) => ({
      sides: [first, second],
      outcome: won ? ('victory' as const) : ('defeat' as const),
      army: 1,
      seconds: 1,
    });
    // Only the first gate has to be right.
    const routes = [route('left', 'left', true), route('left', 'right', true), route('right', 'left', false), route('right', 'right', false)];
    expect(winChance({ routes }, ['left', 'right'])).toBeCloseTo(0.7);
    expect(winChance({ routes }, ['right', 'right'])).toBeCloseTo(0.3);
  });

  it('grows with the level number, from level 11 on', () => {
    expect(difficulty(11).army).toBeGreaterThan(difficulty(10).army);
    for (let n = 11; n < 60; n++) {
      const [a, b] = [difficulty(n), difficulty(n + 1)];
      expect(b.army).toBeGreaterThan(a.army);
      expect(b.strikeInterval).toBeLessThanOrEqual(a.strikeInterval);
      expect(b.fightLoss).toBeGreaterThanOrEqual(a.fightLoss);
      expect(b.pressure).toBeGreaterThanOrEqual(a.pressure);
      // Levels with a gate more have twice the routes.
      expect(b.maxWins / 2 ** b.sections).toBeLessThan(0.08);
      expect(b.obstacles).toBeGreaterThanOrEqual(a.obstacles);
    }
  });
});

describe('the blocks', () => {
  it('appear from the level on that the GDD "Schwierigkeitskurve" names', () => {
    const roles = (number: number) => new Set(GATE_BLOCKS.filter((b) => b.from <= number).map((b) => b.role));
    expect(roles(3)).toEqual(new Set(['growth']));
    expect(roles(7)).toContain('opening');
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

  it('open with two similar +, so that soldiers from the shop are not multiplied (#164)', () => {
    const openings = GATE_BLOCKS.filter((b) => b.role === 'opening');
    expect(openings).toHaveLength(1);
    const random = createRandom(1);
    for (let growth = 7; growth <= 15; growth++) {
      const { good, bad } = openings[0]!.build({ army: 1, growth, hits: 0, rival: 0.75, random })!;
      expect([good.op, bad.op]).toEqual(['add', 'add']);
      expect(good.value).toBe(growth);
      expect(bad.value).toBeGreaterThanOrEqual(growth / 2);
      expect(bad.value).toBeLessThan(growth);
    }
  });

  it('offer the machine gun from 7 on, a weapon crate from 11 on, the rocket launcher from 15 on, each next to soldiers (#171)', () => {
    for (let n = 7; n < 60; n++) {
      const { gates, crates } = armsFor(n);
      expect(new Set(gates.map((g) => g.weapon)), `level ${n}`).toEqual(new Set(n < 15 ? ['machineGun'] : ['machineGun', 'rocket']));
      expect(gates[0]!.weapon).toBe('machineGun');
      expect(crates).toBe(n < 11 ? 0 : 1);
      // The boss gets HP for the weapon carried, so whoever starts with the MP must not run into him with it.
      expect(gates.some((g) => g.take)).toBe(true);
    }
  });

  it('make the weapon the right choice at some gates and the soldiers at others (#171)', () => {
    const takes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => armsFor(from + i).gates.map((g) => g.take)).flat();
    for (const [from, to] of [[7, 10], [11, 14], [15, 20], [21, 30]] as const) {
      expect(takes(from, to)).toContain(true);
      expect(takes(from, to)).toContain(false);
    }
  });

  it('make the shields as thick as the weapon needs (#164)', () => {
    const hp = (weapon: WeaponId, stage = 1) => shieldHp(stagedWeapon(weapon, stage), 28);
    expect(hp('rocket')).toBeGreaterThan(hp('machineGun'));
    for (const weapon of WEAPON_IDS) expect(hp(weapon, 2), weapon).toBeGreaterThanOrEqual(hp(weapon));
  });

  it('bring one new obstacle per level from 11 to 14, then all of them (#135)', () => {
    const kinds = (number: number) => obstaclesFor(number).map((b) => b.kind);
    expect([10, 11, 12, 13, 14].map(kinds)).toEqual([[], ['saw'], ['hammer'], ['roller'], ['abyss']]);
    for (const n of [15, 20, 40]) expect(kinds(n)).toEqual(['saw', 'hammer', 'roller', 'abyss']);
  });

  it('bring one new kind of thing per level from 21 to 24, then mix them (#146)', () => {
    const kinds = (number: number) => {
      const f = featuresFor(number)!;
      return [f.catches + f.dodges > 0 && 'glide', ...f.crates.map((c) => c.kind), armsFor(number).gates.length > 2 && 'weapon gate'].filter(Boolean);
    };
    expect(featuresFor(20)).toBeNull();
    expect([21, 22, 23, 24].map((n) => [...new Set(kinds(n))])).toEqual([['glide'], ['boost'], ['tank'], ['weapon gate']]);
    // A gliding gate, a third weapon gate or neither, never both: there would be no room to grow.
    for (let n = 25; n < 60; n++) {
      expect(kinds(n), `level ${n}`).toEqual(expect.arrayContaining(['tank', 'boost']));
      expect(kinds(n).filter((kind) => kind === 'glide' || kind === 'weapon gate'), `level ${n}`).toHaveLength([1, 0, 1, 0, 1, 1][(n - 25) % 6]!);
    }
    const mixed = Array.from({ length: 6 }, (_, i) => featuresFor(25 + i)!);
    const contents = mixed.flatMap((f) => f.crates.map((c) => (c.kind === 'boost' ? c.boost : c.kind)));
    expect(new Set(contents)).toEqual(new Set(['tank', 'fireRate', 'damage', 'range']));
  });

  it('bring runners and archers from level 21 on, each on its own before they come mixed (#46)', () => {
    const foes = (number: number) => foesFor(number).map((f) => f.name);
    expect(foes(20)).toEqual([]);
    for (const n of [21, 22]) expect([...foes(n)].sort()).toEqual(['archers', 'runners']);
    for (let n = 21; n < 60; n++) {
      expect(foes(n).length, `level ${n}`).toBeGreaterThan(0);
      // Between the first and the last section there is always a horde without them.
      expect(foes(n).length, `level ${n}`).toBeLessThan(difficulty(n).sections - 2);
      for (const { name, from } of foesFor(n)) expect(from, name).toBeLessThanOrEqual(n);
    }
  });

  it('put runners and archers in place of the charge, a mixed group also in place of the second wave (#46)', () => {
    const waves = TARGET_BLOCKS.find((b) => b.name === 'Waves and a charge')!;
    const kinds = (number: number, name: string) => withFoe(waves, foesFor(number).find((f) => f.name === name)!).map((p) => p.kind);
    expect(kinds(21, 'runners')).toEqual(['wave', 'wave', 'runners']);
    expect(kinds(21, 'archers')).toEqual(['wave', 'wave', 'archers', 'charge']);
    expect(kinds(27, 'all')).toEqual(['wave', 'mix']);
  });

  it('give gliding gates that are worth hitting or missing (#146)', () => {
    const random = createRandom(1);
    const ops = (role: string) => GLIDE_BLOCKS.filter((b) => b.role === role).map((b) => b.build({ army: 100, growth: 3, random }));
    expect(ops('catch')).toEqual([{ op: 'mul', value: 3 }, { op: 'add', value: 200 }]);
    for (const gate of ops('dodge')) expect(['div', 'sub']).toContain(gate.op);
  });

  it('use numbers that are quick to read', () => {
    expect([1, 7, 10, 16, 123, 1249, 98765].map(round2)).toEqual([1, 7, 10, 16, 120, 1200, 99000]);
  });
});
