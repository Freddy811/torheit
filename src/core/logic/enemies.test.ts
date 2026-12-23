import { describe, expect, it } from 'vitest';
import {
  ARCHER_AIM_RANGE,
  ARCHER_RANGE,
  ARCHER_RELOAD,
  ARROW_FLIGHT,
  SHIELD_ENEMY_HP,
  STANDARD_ENEMY_HP,
  applyHits,
  createEncounter,
  createEnemyGroup,
  groupFigures,
  isWaiting,
  isDefeated,
  isInContact,
  moveEnemyGroup,
  resolveContact,
  stepArchers,
  stepEncounter,
  volleyLosses,
  type EncounterConfig,
} from './enemies.ts';
import { WEAPONS } from './weapons.ts';

describe('isWaiting', () => {
  it('holds a group with `wake` until the army is that close, others never', () => {
    const g = createEnemyGroup({ count: 5, z: 100, speed: 8, wake: 40 });
    expect(isWaiting(g, 59)).toBe(true);
    expect(isWaiting(g, 60)).toBe(false);
    expect(isWaiting(createEnemyGroup({ count: 5, z: 1000, speed: 8 }), 0)).toBe(false);
    expect(() => createEnemyGroup({ count: 5, z: 100, speed: 8, wake: 0 })).toThrow(RangeError);
  });
});

describe('createEnemyGroup', () => {
  it('has count, position and speed; standard enemies have 1 HP', () => {
    const g = createEnemyGroup({ count: 30, z: 100, x: 2, speed: 5 });
    expect(g).toMatchObject({ count: 30, z: 100, x: 2, speed: 5, hp: STANDARD_ENEMY_HP });
    expect(STANDARD_ENEMY_HP).toBe(1);
  });

  it('rejects invalid values', () => {
    expect(() => createEnemyGroup({ count: -1, z: 0, speed: 1 })).toThrow(RangeError);
    expect(() => createEnemyGroup({ count: 1.5, z: 0, speed: 1 })).toThrow(RangeError);
    expect(() => createEnemyGroup({ count: 1, z: 0, speed: -1 })).toThrow(RangeError);
    expect(() => createEnemyGroup({ count: 1, z: 0, speed: 1, hp: 0 })).toThrow(RangeError);
  });
});

describe('moveEnemyGroup', () => {
  it('walks against the running direction', () => {
    const g = createEnemyGroup({ count: 5, z: 100, speed: 8 });
    moveEnemyGroup(g, 0.5);
    expect(g.z).toBe(96);
  });

  it('a wiped-out group stops', () => {
    const g = createEnemyGroup({ count: 0, z: 100, speed: 8 });
    moveEnemyGroup(g, 1);
    expect(g.z).toBe(100);
  });
});

describe('applyHits', () => {
  it('each hit kills one standard enemy', () => {
    const g = createEnemyGroup({ count: 30, z: 0, speed: 1 });
    expect(applyHits(g, 12)).toBe(12);
    expect(g.count).toBe(18);
  });

  it('higher damage does not spill over to the next enemy', () => {
    const g = createEnemyGroup({ count: 30, z: 0, speed: 1 });
    expect(applyHits(g, 5, 3)).toBe(5);
    expect(g.count).toBe(25);
  });

  it('never kills more than the group has', () => {
    const g = createEnemyGroup({ count: 4, z: 0, speed: 1 });
    expect(applyHits(g, 100)).toBe(4);
    expect(g.count).toBe(0);
  });

  it('tougher enemies keep partial damage between calls', () => {
    const g = createEnemyGroup({ count: 3, z: 0, speed: 1, hp: 5 });
    expect(applyHits(g, 3)).toBe(0);
    expect(g.frontDamage).toBe(3);
    expect(applyHits(g, 2)).toBe(1);
    expect(applyHits(g, 7)).toBe(1);
    expect(g).toMatchObject({ count: 1, frontDamage: 2 });
  });

  it('zero hits change nothing', () => {
    const g = createEnemyGroup({ count: 3, z: 0, speed: 1 });
    expect(applyHits(g, 0)).toBe(0);
    expect(g.count).toBe(3);
  });
});

describe('contact', () => {
  it('is reached at the contact distance', () => {
    const g = createEnemyGroup({ count: 3, z: 11, speed: 1 });
    expect(isInContact(g, 10, 0.5)).toBe(false);
    g.z = 10.5;
    expect(isInContact(g, 10, 0.5)).toBe(true);
  });

  it('both sides lose min(army, enemies)', () => {
    expect(resolveContact(25, 18)).toEqual({ army: 7, enemies: 0, lost: 18 });
    expect(resolveContact(10, 18)).toEqual({ army: 0, enemies: 8, lost: 10 });
    expect(resolveContact(10, 10)).toEqual({ army: 0, enemies: 0, lost: 10 });
  });

  it('army 0 means defeat', () => {
    expect(isDefeated(0)).toBe(true);
    expect(isDefeated(1)).toBe(false);
    expect(isDefeated(resolveContact(10, 18).army)).toBe(true);
  });
});

describe('stepEncounter', () => {
  // Group starts 10 ahead, walks 10/s; each step of 0.5 s moves it 5 closer.
  const config: EncounterConfig = { armyZ: 0, damage: 1, fireRate: 2, range: 10, contactDistance: 0 };

  it('group partly shot down before contact, rest fights 1:1', () => {
    const enc = createEncounter(8, createEnemyGroup({ count: 20, z: 10, speed: 10 }));

    stepEncounter(enc, 0.5, config); // 8 soldiers × 2/s × 0.5 s = 8 hits
    expect(enc.group.count).toBe(12);
    expect(enc.resolved).toBe(false);

    stepEncounter(enc, 0.5, config); // 8 more hits → 4 left, then contact
    expect(enc.resolved).toBe(true);
    expect(enc.group.count).toBe(0);
    expect(enc.army).toBe(4);
    expect(isDefeated(enc.army)).toBe(false);
  });

  it('enough firepower kills the group before contact without losses', () => {
    const enc = createEncounter(10, createEnemyGroup({ count: 20, z: 10, speed: 10 }));
    stepEncounter(enc, 0.5, config);
    stepEncounter(enc, 0.5, config);
    expect(enc).toMatchObject({ army: 10, resolved: true });
    expect(enc.group.count).toBe(0);
  });

  it('too small an army is wiped out → defeat', () => {
    const enc = createEncounter(4, createEnemyGroup({ count: 20, z: 10, speed: 10 }));
    stepEncounter(enc, 0.5, config); // 4 hits → 16
    stepEncounter(enc, 0.5, config); // 4 hits → 12, contact 4 vs 12
    expect(enc.army).toBe(0);
    expect(enc.group.count).toBe(8);
    expect(isDefeated(enc.army)).toBe(true);
  });

  it('an enemy with a shield falls at the fifth hit (#117)', () => {
    const group = createEnemyGroup({ count: 3, z: 10, speed: 0, hp: SHIELD_ENEMY_HP });
    expect([1, 1, 1, 1, 1].map((hits) => applyHits(group, hits, 1))).toEqual([0, 0, 0, 0, 1]);
    expect(group.count).toBe(2);
  });

  it('against shields a soldier less costs hardly more than that soldier (#117)', () => {
    /** Soldiers left of `army` after a charge that costs 100 soldiers 10. */
    const left = (army: number, count: number, hp: number) => {
      const enc = createEncounter(army, createEnemyGroup({ count, z: 10, speed: 10, hp }));
      while (!enc.resolved) stepEncounter(enc, 0.5, config);
      return enc.army;
    };
    const lost = (count: number, hp: number) => left(100, count, hp) - left(90, count, hp);
    expect(left(100, 210, STANDARD_ENEMY_HP)).toBe(90);
    expect(left(100, 50, SHIELD_ENEMY_HP)).toBe(90);
    expect(lost(210, STANDARD_ENEMY_HP)).toBe(30);
    expect(lost(50, SHIELD_ENEMY_HP)).toBe(14);
  });

  it('does not shoot out of range', () => {
    const enc = createEncounter(10, createEnemyGroup({ count: 20, z: 100, speed: 10 }));
    stepEncounter(enc, 0.5, config);
    expect(enc.group.count).toBe(20);
  });

  it('carries fractional shots over between frames', () => {
    const enc = createEncounter(1, createEnemyGroup({ count: 20, z: 10, speed: 0 }));
    stepEncounter(enc, 0.25, config); // half a shot
    expect(enc.group.count).toBe(20);
    for (let i = 0; i < 3; i++) stepEncounter(enc, 0.25, config); // 1 × 2/s × 1 s in total
    expect(enc.group.count).toBe(18);
  });

  it('does nothing once resolved', () => {
    const enc = createEncounter(8, createEnemyGroup({ count: 20, z: 10, speed: 10 }));
    stepEncounter(enc, 1, config);
    const snapshot = structuredClone(enc);
    stepEncounter(enc, 1, config);
    expect(enc).toEqual(snapshot);
  });
});

describe('groupFigures (#111, #122)', () => {
  it('shows every enemy of a horde that starts with up to 300', () => {
    for (const count of [0, 1, 14, 299, 300]) expect(groupFigures(count, 300)).toBe(count);
  });

  it.each([301, 1400, 10_000])('keeps a horde of %i full at first, then thins it out to none', (start) => {
    expect(groupFigures(start, start)).toBe(300);
    expect(groupFigures(0, start)).toBe(0);
    expect(groupFigures(1, start)).toBe(1);
    let last = 300;
    for (let count = start; count >= 0; count--) {
      const figures = groupFigures(count, start);
      expect(figures).toBeLessThanOrEqual(Math.min(last, count));
      expect(last - figures).toBeLessThanOrEqual(1);
      last = figures;
    }
    expect(groupFigures(Math.ceil(start * 0.6), start)).toBe(Math.min(300, Math.ceil(start * 0.6)));
    expect(groupFigures(Math.round(start / 4), start)).toBeLessThan(220);
  });

  it('shows a horde of 10,000 neither full to the end nor almost gone with 300 left', () => {
    const figures = [10_000, 5000, 2500, 1000, 300, 100].map((count) => groupFigures(count, 10_000));
    expect(figures).toEqual([300, 300, 213, 135, 74, 43]);
  });
});

describe('archers (#45)', () => {
  const STEP = 1 / 240;
  const archers = (count: number) => createEnemyGroup({ count, z: 40, speed: 0, type: 'archer' });

  it('shoot at fixed intervals at an army in range, first aiming, and their arrows need a moment', () => {
    const g = archers(10);
    const shot: number[] = [];
    const landed: number[] = [];
    for (let i = 1; i <= 2.5 / STEP; i++) {
      const r = stepArchers(g, ARCHER_RANGE, STEP);
      if (r.shot > 0) shot.push(i * STEP);
      if (r.landed > 0) landed.push(i * STEP);
    }
    expect(shot).toHaveLength(3);
    shot.forEach((t, i) => expect(t).toBeCloseTo((i + 1) * ARCHER_RELOAD, 2));
    landed.forEach((t, i) => expect(t).toBeCloseTo(shot[i]! + ARROW_FLIGHT, 2));
  });

  it('shoot one arrow each as long as they live; arrows in the air land without them', () => {
    const g = archers(10);
    expect(stepArchers(g, 20, ARCHER_RELOAD)).toEqual({ shot: 10, landed: 0 });
    applyHits(g, 6);
    expect(stepArchers(g, 20, ARCHER_RELOAD)).toEqual({ shot: 4, landed: 10 });
    applyHits(g, 4);
    expect(stepArchers(g, 20, ARCHER_RELOAD)).toEqual({ shot: 0, landed: 4 });
    expect(stepArchers(g, 20, ARCHER_RELOAD)).toEqual({ shot: 0, landed: 0 });
  });

  it('reach as far as every weapon does without upgrades (#182)', () => {
    for (const { range } of Object.values(WEAPONS)) expect(ARCHER_RANGE).toBe(range);
  });

  it('aim before the army is in range, hold and shoot the moment it is (#182)', () => {
    const g = archers(10);
    const none = { shot: 0, landed: 0 };
    expect(stepArchers(g, ARCHER_AIM_RANGE + 0.1, 10)).toEqual(none);
    expect(g.reload).toBe(ARCHER_RELOAD); // too far away to aim at
    expect(stepArchers(g, ARCHER_AIM_RANGE, ARCHER_RELOAD / 2)).toEqual(none);
    expect(g.reload).toBeCloseTo(ARCHER_RELOAD / 2);
    for (let i = 0; i < 10; i++) expect(stepArchers(g, ARCHER_RANGE + 0.1, 1)).toEqual(none);
    expect(g.reload).toBe(0); // ready, however long it takes
    expect(stepArchers(g, ARCHER_RANGE, STEP)).toEqual({ shot: 10, landed: 0 });
    // The next volley takes as long as ever.
    expect(stepArchers(g, ARCHER_RANGE, ARCHER_RELOAD - 2 * STEP).shot).toBe(0);
    expect(stepArchers(g, ARCHER_RANGE, STEP).shot).toBe(10);
  });

  it('do not shoot without an army to shoot at, and nobody else shoots', () => {
    const g = archers(10);
    expect(stepArchers(g, Infinity, 10)).toEqual({ shot: 0, landed: 0 });
    expect(g.reload).toBe(ARCHER_RELOAD);
    for (const type of [{}, { type: 'runner' }] as const) {
      expect(stepArchers(createEnemyGroup({ count: 5, z: 9, speed: 1, ...type }), 9, 10)).toEqual({ shot: 0, landed: 0 });
    }
  });

  it('take a soldier per arrow, at most 4 % of the army, and never the last one', () => {
    expect(volleyLosses(10, 1000)).toBe(10);
    expect(volleyLosses(500, 1000)).toBe(40);
    expect(volleyLosses(500, 10)).toBe(1);
    expect(volleyLosses(500, 1)).toBe(0);
    expect(volleyLosses(500, 0)).toBe(0);
    expect(volleyLosses(0, 1000)).toBe(0);
  });
});
