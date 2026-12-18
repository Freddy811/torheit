import { describe, expect, it } from 'vitest';
import { createCrateState, type Crate } from './crates.ts';
import {
  createEncounter,
  createEnemyGroup,
  isInContact,
  moveEnemyGroup,
  stepEncounter,
  type EnemyGroupInit,
} from './enemies.ts';
import {
  STARTING_WEAPON,
  WEAPONS,
  createArmament,
  damagePerSecond,
  selectTarget,
  shotsToWipeOut,
  stepShooting,
  switchWeapon,
  type Battlefield,
  type HitEvent,
} from './weapons.ts';

const DT = 1 / 60;

function crate(z: number, hp: number, content: Crate['content'] = { kind: 'soldiers', amount: 0 }, x = 0): Crate {
  return { z, x, width: 2, hp, content };
}

function field(crates: Crate[] = [], enemies: EnemyGroupInit[] = []): Battlefield {
  return { crates: crates.map(createCrateState), enemies: enemies.map(createEnemyGroup) };
}

function totalDamage(events: HitEvent[]): number {
  return events.reduce((sum, e) => sum + e.damage, 0);
}

describe('weapon table', () => {
  it('starts with the pistol', () => {
    expect(STARTING_WEAPON).toBe('pistol');
    expect(createArmament().weapon).toBe('pistol');
  });

  it('every entry is keyed by its own id and has positive values', () => {
    for (const [key, weapon] of Object.entries(WEAPONS)) {
      expect(weapon.id).toBe(key);
      expect(weapon.damage).toBeGreaterThan(0);
      expect(weapon.fireRate).toBeGreaterThan(0);
      expect(weapon.range).toBeGreaterThan(0);
    }
  });

  it('machine gun fires faster than the pistol at the same damage', () => {
    expect(WEAPONS.machineGun.damage).toBe(WEAPONS.pistol.damage);
    expect(WEAPONS.machineGun.fireRate).toBeGreaterThan(WEAPONS.pistol.fireRate);
  });
});

describe('damagePerSecond', () => {
  it('is soldiers × damage × fire rate', () => {
    expect(damagePerSecond(10, WEAPONS.pistol)).toBe(10 * 1 * 2);
    expect(damagePerSecond(10, WEAPONS.machineGun)).toBe(10 * 1 * 6);
    expect(damagePerSecond(0, WEAPONS.machineGun)).toBe(0);
  });
});

describe('selectTarget', () => {
  it('picks the nearest target in front, crates and enemies alike', () => {
    const f = field([crate(115, 10)], [{ count: 5, z: 108, speed: 0 }]);
    expect(selectTarget(f, 100, 20)).toEqual({ kind: 'enemy', index: 0 });
    f.enemies[0]!.z = 120;
    expect(selectTarget(f, 100, 20)).toEqual({ kind: 'crate', index: 0 });
  });

  it('ignores targets behind the army or out of range', () => {
    const f = field([crate(99, 10), crate(121, 10)]);
    expect(selectTarget(f, 100, 20)).toBeNull();
    expect(selectTarget(f, 100, 21)).toEqual({ kind: 'crate', index: 1 });
  });

  it('ignores the lateral position', () => {
    const f = field([crate(110, 10, undefined, -3), crate(112, 10, undefined, 0)]);
    expect(selectTarget(f, 100, 20)).toEqual({ kind: 'crate', index: 0 });
  });

  it('skips destroyed targets', () => {
    const f = field([crate(105, 1)], [{ count: 0, z: 103, speed: 0 }]);
    f.crates[0] = { ...f.crates[0]!, status: 'burst', hp: 0 };
    expect(selectTarget(f, 100, 20)).toBeNull();
  });

  it('includes the boss', () => {
    const f: Battlefield = { ...field([crate(130, 10)]), boss: { z: 110, x: 0, hp: 500 } };
    expect(selectTarget(f, 100, 40)).toEqual({ kind: 'boss' });
    f.boss!.hp = 0;
    expect(selectTarget(f, 100, 40)).toEqual({ kind: 'crate', index: 0 });
  });

  it('on equal distance prefers crates, then enemies', () => {
    const f = field([crate(110, 10)], [{ count: 5, z: 110, speed: 0 }]);
    expect(selectTarget(f, 100, 20)).toEqual({ kind: 'crate', index: 0 });
  });
});

describe('stepShooting', () => {
  it('deals soldiers × damage × fire rate per second with a fixed dt', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 1000)]);
    const armament = createArmament('pistol');
    let damage = 0;
    for (let i = 0; i < 60; i++) damage += totalDamage(stepShooting(armament, army, f, DT));
    expect(damage).toBe(damagePerSecond(10, WEAPONS.pistol));
    expect(f.crates[0]!.hp).toBe(1000 - 20);
  });

  it('is deterministic: the same steps give the same result', () => {
    const run = () => {
      const army = { count: 7, distance: 100 };
      const f = field([crate(110, 500)]);
      const armament = createArmament('machineGun');
      for (let i = 0; i < 137; i++) stepShooting(armament, army, f, DT);
      return f.crates[0]!.hp;
    };
    expect(run()).toBe(run());
    // 7 × 6 shots/s × 137/60 s = 95.9 → 95 whole shots.
    expect(run()).toBe(500 - 95);
  });

  it('carries fractional shots between steps', () => {
    const army = { count: 1, distance: 100 };
    const f = field([crate(110, 100)]);
    const armament = createArmament('pistol');
    expect(stepShooting(armament, army, f, 0.3)).toEqual([]);
    const events = stepShooting(armament, army, f, 0.3);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ target: { kind: 'crate', index: 0 }, shots: 1, damage: 1, destroyed: false });
  });

  it('does not shoot or build up shots without a target in range', () => {
    const army = { count: 50, distance: 100 };
    const f = field([crate(200, 10)]);
    const armament = createArmament();
    expect(stepShooting(armament, army, f, 1)).toEqual([]);
    expect(armament.shotCarry).toBe(0);
  });

  it('an empty army does not shoot', () => {
    const f = field([crate(110, 10)]);
    expect(stepShooting(createArmament(), { count: 0, distance: 100 }, f, 1)).toEqual([]);
  });

  it('rejects a negative dt', () => {
    expect(() => stepShooting(createArmament(), { count: 1, distance: 0 }, field(), -1)).toThrow(RangeError);
  });

  it('spills extra shots to the next target and reports each hit', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(105, 3), crate(115, 100)], [{ count: 4, z: 110, speed: 0 }]);
    const events = stepShooting(createArmament('pistol'), army, f, 1); // 20 shots
    expect(events.map((e) => [e.target.kind, e.shots, e.destroyed])).toEqual([
      ['crate', 3, true],
      ['enemy', 4, true],
      ['crate', 13, false],
    ]);
    expect(events[1]!.killed).toBe(4);
    expect(events[1]).toMatchObject({ z: 110, x: 0 });
    expect(f.crates[1]!.hp).toBe(87);
  });

  it('loses extra shots when nothing is left in range', () => {
    const f = field([crate(105, 3)]);
    const events = stepShooting(createArmament('pistol'), { count: 10, distance: 100 }, f, 1);
    expect(events).toHaveLength(1);
    expect(events[0]!.shots).toBe(3);
  });

  it('damages the boss', () => {
    const f: Battlefield = { ...field(), boss: { z: 110, x: 0, hp: 50 } };
    const events = stepShooting(createArmament('machineGun'), { count: 5, distance: 100 }, f, 1);
    expect(events).toEqual([
      { target: { kind: 'boss' }, z: 110, x: 0, shots: 30, damage: 30, killed: 0, destroyed: false },
    ]);
    expect(f.boss!.hp).toBe(20);
  });
});

describe('weapon switch', () => {
  it('switchWeapon changes the fire rate from the next step', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 1000)]);
    const armament = createArmament('pistol');
    expect(totalDamage(stepShooting(armament, army, f, 1))).toBe(20);
    switchWeapon(armament, 'machineGun');
    expect(totalDamage(stepShooting(armament, army, f, 1))).toBe(60);
  });

  it('a bursting crate with a machine gun switches the weapon', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 5, { kind: 'weapon', weapon: 'machineGun' }), crate(118, 1000)]);
    const armament = createArmament('pistol');
    const events = stepShooting(armament, army, f, 0.5); // 10 pistol shots: 5 burst the crate, 5 spill over
    expect(events.map((e) => [e.target, e.shots, e.destroyed])).toEqual([
      [{ kind: 'crate', index: 0 }, 5, true],
      [{ kind: 'crate', index: 1 }, 5, false],
    ]);
    expect(armament.weapon).toBe('machineGun');
    expect(f.crates[0]!.status).toBe('burst');
    expect(totalDamage(stepShooting(armament, army, f, 0.5))).toBe(30);
  });

  it('a bursting crate with soldiers raises the army count', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 5, { kind: 'soldiers', amount: 8 })]);
    stepShooting(createArmament(), army, f, 1);
    expect(army.count).toBe(18);
  });
});

describe('enemies against the weapons', () => {
  it('a group walking in falls to the shots before contact', () => {
    const army = { count: 20, distance: 100 };
    const f = field([], [{ count: 30, z: 140, speed: 6 }]);
    const group = f.enemies[0]!;
    const armament = createArmament('pistol');
    let contact = false;
    for (let i = 0; i < 600 && group.count > 0 && !contact; i++) {
      moveEnemyGroup(group, DT);
      stepShooting(armament, army, f, DT);
      contact = isInContact(group, army.distance, 1);
    }
    expect(group.count).toBe(0);
    expect(contact).toBe(false);
  });

  it('tough enemies need hp ÷ damage shots each', () => {
    const g = createEnemyGroup({ count: 3, z: 0, speed: 0, hp: 3 });
    expect(shotsToWipeOut(g, 1)).toBe(9);
    expect(shotsToWipeOut(g, 2)).toBe(6);
    g.frontDamage = 2;
    expect(shotsToWipeOut(g, 1)).toBe(7);
  });

  it('weapon values plug straight into stepEncounter', () => {
    const run = (weapon: 'pistol' | 'machineGun') => {
      const enc = createEncounter(10, createEnemyGroup({ count: 100, z: 120, speed: 6 }));
      const config = { ...WEAPONS[weapon], armyZ: 100, contactDistance: 1 };
      while (!enc.resolved) stepEncounter(enc, DT, config);
      return enc;
    };
    // Pistol: 20 shots/s for ~3.2 s in range ≈ 63 kills of 100, contact costs soldiers.
    expect(run('pistol').army).toBeLessThan(10);
    // Machine gun: 60 shots/s (≈ 190 in the same time) wipes the group out before contact.
    const mg = run('machineGun');
    expect(mg.group.count).toBe(0);
    expect(mg.army).toBe(10);
  });
});
