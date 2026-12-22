import { describe, expect, it } from 'vitest';
import type { GateWay } from '../../../core/logic/gate-pairs.ts';
import type { Gate } from '../../../core/logic/gates.ts';
import { ARMY_MAX_HALF_WIDTH } from '../../../core/render/army-view.ts';
import { GATES_LEVEL } from './gates-level.ts';
import { checkLevel } from './level-check.ts';
import { LEVELS } from './levels.ts';
import { loadLevel, type ObstacleData, type SectionData } from './level-format.ts';
import { RUNNER_CONFIG } from './runner-config.ts';

const add = (value: number): Gate => ({ op: 'add', value });
const mul = (value: number): Gate => ({ op: 'mul', value });
const sub = (value: number): Gate => ({ op: 'sub', value });

/**
 * A level whose boss wipes out any army after 10 s: an army of N pistols wins
 * if the boss has at most 10·N HP, and then loses nobody.
 */
function makeLevel(bossHp: number, sections: readonly SectionData[], startArmy = 1) {
  return loadLevel({
    startArmy,
    sections,
    finale: { boss: { hp: bossHp, strikeInterval: 10, strike: { kind: 'fraction', fraction: 1 } } },
  });
}

/** Armies at the end from 1 soldier: 10 or 2, then ×3 or +5, then +0 or −4. The best is left, left, left: 30. */
const SUMS: readonly SectionData[] = [
  { gates: { left: add(9), right: mul(2) } },
  { gates: { left: mul(3), right: add(5) } },
  { gates: { left: mul(1), right: sub(4) } },
];
const name = (sides: readonly GateWay[]) => sides.map((s) => s[0]).join('');

describe('checkLevel', () => {
  it('plays crates with vehicles: they count, are not multiplied and win with the army', () => {
    const vehicle = (kind: 'tank' | 'helicopter', at: number) => ({ at, hp: 1, content: { kind: 'vehicle', vehicle: kind } }) as const;
    const [first, ...rest] = SUMS;
    const check = checkLevel(makeLevel(1, [{ gates: { ...first!.gates, at: 5 }, crates: [vehicle('tank', 40), vehicle('helicopter', 45)] }, ...rest]));
    // (1 + 9 + 15) × 3, (2 + 15) × 3, … and the last gate as before.
    expect(Object.fromEntries(check.routes.map((r) => [name(r.sides), r.army]))).toEqual({
      lll: 75, llr: 71, lrl: 30, lrr: 26, rll: 51, rlr: 47, rrl: 22, rrr: 18, // prettier-ignore
    });
  });

  it('takes a tank past an obstacle without a loss', () => {
    const [first, second, third] = SUMS;
    const crates = [{ at: 31, hp: 1, content: { kind: 'vehicle', vehicle: 'tank' } }] as const;
    const obstacles: readonly ObstacleData[] = [{ kind: 'abyss', at: 10, x: -2.5 }];
    const plain = checkLevel(makeLevel(1, [{ ...first!, crates }, second!, third!]));
    expect(checkLevel(makeLevel(1, [{ ...first!, crates }, { ...second!, obstacles }, third!])).best!.army).toBe(plain.best!.army);
  });

  it('finds the best route of a level that can be won', () => {
    const check = checkLevel(makeLevel(295, SUMS));
    expect(check.beatable).toBe(true);
    expect(check.wins).toBe(1);
    expect(check.best).toMatchObject({ sides: ['left', 'left', 'left'], outcome: 'victory', army: 30 });
  });

  it('recognises a level that cannot be won', () => {
    const check = checkLevel(makeLevel(305, SUMS));
    expect(check).toMatchObject({ beatable: false, best: null, wins: 0 });
    expect(check.routes.every((r) => r.outcome === 'defeat' && r.army === 0)).toBe(true);
  });

  it('plays all 2^n routes, each once', () => {
    const check = checkLevel(makeLevel(1, SUMS));
    expect(Object.fromEntries(check.routes.map((r) => [name(r.sides), r.army]))).toEqual({
      lll: 30, llr: 26, lrl: 15, lrr: 11, rll: 6, rlr: 2, rrl: 7, rrr: 3, // prettier-ignore
    });
    expect(check.routes).toHaveLength(8);
    expect(check.wins).toBe(8);
  });

  it('plays only the route it is asked for, with the same result', () => {
    const level = makeLevel(1, SUMS);
    const all = checkLevel(level);
    for (const result of all.routes) expect(checkLevel(level, { route: result.sides }).routes).toEqual([result]);
  });

  it('can change the army behind a gate (#117)', () => {
    const level = makeLevel(1, SUMS);
    const army = (gate: number, change: (n: number) => number) =>
      checkLevel(level, { route: ['left', 'left', 'left'], change: { gate, army: change } }).best!.army;
    expect(army(0, (n) => n - 1)).toBe(27); // (10 − 1) × 3
    expect(army(1, (n) => n - 1)).toBe(29);
    expect(army(0, () => 0)).toBe(3); // at least one soldier
  });

  it('counts every route behind a gate that takes the whole army as lost', () => {
    const check = checkLevel(makeLevel(1, [{ gates: { left: sub(5), right: add(1) } }, ...SUMS]));
    expect(check.routes).toHaveLength(16);
    const lost = check.routes.filter((r) => r.outcome === 'defeat');
    expect(lost).toHaveLength(8);
    expect(lost.every((r) => r.sides[0] === 'left' && r.army === 0)).toBe(true);
  });

  it('fights the hordes on the way', () => {
    const horde = (count: number) =>
      makeLevel(1, [...SUMS.slice(0, 2), { ...SUMS[2]!, enemies: [{ at: 50, count, speed: 20, wake: 40 }] }]);
    expect(checkLevel(horde(20)).beatable).toBe(true);
    expect(checkLevel(horde(1000)).beatable).toBe(false);
  });

  it('shoots crates: with the machine gun from one, the army beats three times the boss', () => {
    const crate = (hp: number) =>
      makeLevel(850, [...SUMS.slice(0, 2), { ...SUMS[2]!, crates: [{ at: 50, hp, content: { kind: 'weapon', weapon: 'machineGun' } }] }]);
    expect(checkLevel(makeLevel(850, SUMS)).beatable).toBe(false);
    expect(checkLevel(crate(30)).best).toMatchObject({ sides: ['left', 'left', 'left'], army: 30 });
    expect(checkLevel(crate(5000)).beatable).toBe(false); // runs into it
  });

  it('can start with another army and weapon', () => {
    const level = makeLevel(305, SUMS);
    expect(checkLevel(level, { startArmy: 2 }).best).toMatchObject({ army: 33 });
    expect(checkLevel(level, { startWeapon: 'machineGun' }).beatable).toBe(true);
  });

  it('gives the same result every time and leaves the level alone', () => {
    const before = structuredClone(GATES_LEVEL);
    expect(checkLevel(GATES_LEVEL)).toEqual(checkLevel(GATES_LEVEL));
    expect(GATES_LEVEL).toEqual(before);
  });

  it('plays with the width of the drawn army', () => {
    expect(RUNNER_CONFIG.maxHalfWidth).toBe(ARMY_MAX_HALF_WIDTH);
  });
});

describe('checkLevel: when the army changes sides', () => {
  /** 10 soldiers have 3 s = 30 shots on the last gate: −20 becomes +10, if they are in front of it all the time. */
  const shooting = makeLevel(
    1,
    [
      { gates: { left: mul(1), right: mul(1) } },
      { gates: { left: mul(1), right: mul(1) } },
      { gates: { left: { op: 'shoot', value: -20, max: 100 }, right: sub(9) } },
    ],
    10,
  );
  const armyOf = (route: string, switchLead?: number) =>
    checkLevel(shooting, switchLead === undefined ? {} : { switchLead }).routes.find((r) => name(r.sides) === route)!.army;

  it('by default early enough for a shooting gate to get every shot', () => {
    expect(armyOf('lrl')).toBe(armyOf('lll'));
    expect(armyOf('lrl')).toBeGreaterThanOrEqual(19);
    expect(armyOf('lrl')).toBeLessThanOrEqual(20);
  });

  it('a late change costs hits on a shooting gate', () => {
    expect(armyOf('lrl', 4)).toBe(armyOf('lrl'));
    expect(armyOf('lrl', 2.5)).toBeLessThan(armyOf('lrl'));
    expect(armyOf('lrl', 2.5)).toBeGreaterThan(armyOf('lrl', 2));
    expect(armyOf('lrl', 0.5)).toBe(0); // −15 or worse for 10 soldiers
    expect(armyOf('lll', 0.5)).toBe(armyOf('lll')); // nothing to change
  });

  it('marks routes the army cannot steer', () => {
    // Too late to get across: only the way straight on is left.
    const straight = checkLevel(makeLevel(1, SUMS), { switchLead: 0 });
    expect(straight.routes).toHaveLength(8);
    expect(straight.routes.filter((r) => r.outcome !== 'missed')).toHaveLength(1);
    // A divider so far out that a wide army never gets past it.
    const narrow = SUMS.map((s, i) => (i === 2 ? { ...s, gates: { ...s.gates, splitX: 3 } } : s));
    const check = checkLevel(makeLevel(1, narrow, 200));
    expect(check.routes.filter((r) => r.outcome === 'missed').map((r) => r.sides[2])).toEqual(Array(4).fill('right'));
    expect(check.wins).toBe(4);
  });

  it('rejects a negative lead', () => {
    expect(() => checkLevel(shooting, { switchLead: -1 })).toThrow(RangeError);
  });
});

describe('checkLevel: obstacles (#31)', () => {
  const still = (obstacles: Partial<Record<number, readonly ObstacleData[]>>, startArmy: number) =>
    makeLevel(
      1,
      [0, 1, 2].map((i) => ({ gates: { left: mul(1), right: mul(1) }, obstacles: obstacles[i] ?? [] })),
      startArmy,
    );
  const armies = (level: ReturnType<typeof makeLevel>) =>
    Object.fromEntries(checkLevel(level).routes.map((r) => [name(r.sides), r.army]));

  it('every army passes every obstacle between two gates without a loss, whatever its route', () => {
    const level = (n: number) =>
      still(
        {
          0: [{ kind: 'saw', at: 48, x: 2.5 }],
          1: [{ kind: 'hammer', at: 14, x: -2.5 }, { kind: 'roller', at: 48, x: -2.45 }],
          2: [{ kind: 'abyss', at: 14, x: 2.5 }, { kind: 'saw', at: 46, x: -2.5 }],
        },
        n,
      );
    for (const n of [1, 8, 60, 300, 5000]) {
      expect(Object.values(armies(level(n)))).toEqual(Array(8).fill(n));
    }
  });

  it('every army reaches both gates behind one without a loss, however close it may stand (#135)', () => {
    // The end 12 before the gate at 30; 0.5 s before the gate is early enough to change sides.
    for (const [kind, end] of [['saw', 0.15], ['hammer', 0.9], ['abyss', 2], ['roller', 2.5]] as const) {
      for (const n of [1, 20, 60, 300, 1000, 50_000]) {
        const level = still({ 1: [{ kind, at: 18 - end, x: 2.5 }] }, n);
        for (const switchLead of [Infinity, 0.5]) {
          const routes = checkLevel(level, { switchLead }).routes;
          expect(routes.map((r) => [r.outcome, r.army]), `${kind} ${n}`).toEqual(Array(8).fill(['victory', n]));
        }
      }
    }
  });
});

describe('checkLevel with upgrades (#36)', () => {
  it('takes the boost into account', () => {
    expect(checkLevel(makeLevel(305, SUMS)).beatable).toBe(false);
    expect(checkLevel(makeLevel(305, SUMS), { boost: { damage: 10, fireRate: 0, range: 0 } }).beatable).toBe(true);
    expect(checkLevel(makeLevel(305, SUMS), { boost: { damage: 0, fireRate: 5, range: 0 } }).beatable).toBe(true);
  });

  it('every start weapon can win every level with a weapon crate, a stronger one on more routes (#154)', () => {
    const levels = LEVELS.slice(6); // from level 7 on; before that a better weapon is only ever a help
    let before = 0;
    for (const startWeapon of ['shotgun', 'machineGun', 'rocket', 'laser'] as const) {
      const checks = levels.map((level) => checkLevel(level, { startWeapon }));
      expect(levels.filter((_, i) => !checks[i]!.beatable)).toEqual([]);
      const wins = checks.reduce((sum, check) => sum + check.wins, 0);
      expect(wins, startWeapon).toBeGreaterThan(before);
      before = wins;
    }
  }, 60_000);
});

describe('checkLevel: gliding gates (#25)', () => {
  const same = { gates: { left: mul(1), right: mul(1) } };
  /** Met after 9 s in the third section, at 1.75 · sin(2π · (1.5 + phase)). */
  const gliding = (gate: Gate, phase: number, startArmy: number) =>
    makeLevel(1, [same, same, { gates: { at: 30, gate, phase } }], startArmy);
  const armies = (level: ReturnType<typeof makeLevel>, switchLead = Infinity) =>
    checkLevel(level, { switchLead }).routes.map((r) => [r.sides[2], r.outcome, r.army]);

  it('plays through it and past it, with every army and wherever it is', () => {
    for (const n of [1, 30, 300, 5000]) {
      for (const phase of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9]) {
        const routes = armies(gliding(add(7), phase, n + 10), 0.5);
        expect(routes).toHaveLength(8);
        for (const [way, outcome, army] of routes) {
          expect([way, outcome, army], `${n} ${phase}`).toEqual([way, 'victory', way === 'through' ? n + 17 : n + 10]);
        }
      }
    }
  });

  it('stays in front of a shooting gate and gets all its shots, past it only some', () => {
    const level = makeLevel(1, [same, same, { gates: { at: 40, gate: { op: 'shoot', value: -200, max: 1000 }, phase: 0.6 } }], 100);
    const route = checkLevel(level).routes.find((r) => r.sides[2] === 'through')!;
    expect(route.army).toBeGreaterThanOrEqual(100 + 300 - 200 - 5); // 100 pistols, 3 s in range
    expect(route.army).toBeLessThanOrEqual(100 + 300 - 200);
  });

  it('counts every route behind a gliding gate that takes the whole army as lost', () => {
    const level = makeLevel(1, [{ gates: { gate: sub(5), phase: 0.25 } }, same, same]);
    const routes = checkLevel(level).routes;
    expect(routes.filter((r) => r.outcome === 'defeat').map((r) => r.sides[0])).toEqual(Array(4).fill('through'));
    expect(routes.filter((r) => r.outcome === 'victory').map((r) => r.sides[0])).toEqual(Array(4).fill('past'));
  });
});
