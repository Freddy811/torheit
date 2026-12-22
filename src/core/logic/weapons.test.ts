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
import { createGateRun, type GatePair } from './gate-pairs.ts';
import {
  CRATE_BOOSTS,
  NO_BOOST,
  SPARE_WEAPON_BOOST,
  STARTING_WEAPON,
  WEAPON_IDS,
  addBoost,
  boostedWeapon,
  findWeapon,
  passWeaponGate,
  WEAPONS,
  createArmament,
  hitRate,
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
    expect(damagePerSecond(10, WEAPONS.pistol)).toBe(10 * 1 * 1);
    expect(damagePerSecond(10, WEAPONS.machineGun)).toBe(10 * 1 * 3);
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
    expect(f.crates[0]!.hp).toBe(1000 - 10);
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
    // 7 × 3 shots/s × 137/60 s = 47.95 → 47 whole shots.
    expect(run()).toBe(500 - 47);
  });

  it('carries fractional shots between steps', () => {
    const army = { count: 1, distance: 100 };
    const f = field([crate(110, 100)]);
    const armament = createArmament('pistol');
    expect(stepShooting(armament, army, f, 0.6)).toEqual([]);
    const events = stepShooting(armament, army, f, 0.6);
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
    const events = stepShooting(createArmament('pistol'), army, f, 2); // 20 shots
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
      { target: { kind: 'boss' }, z: 110, x: 0, shots: 15, damage: 15, killed: 0, destroyed: false },
    ]);
    expect(f.boss!.hp).toBe(35);
  });
});

describe('weapon switch', () => {
  it('switchWeapon changes the fire rate from the next step', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 1000)]);
    const armament = createArmament('pistol');
    expect(totalDamage(stepShooting(armament, army, f, 1))).toBe(10);
    switchWeapon(armament, 'machineGun');
    expect(totalDamage(stepShooting(armament, army, f, 1))).toBe(30);
  });

  it('a bursting crate with a machine gun switches the weapon', () => {
    const army = { count: 10, distance: 100 };
    const f = field([crate(110, 5, { kind: 'weapon', weapon: 'machineGun' }), crate(118, 1000)]);
    const armament = createArmament('pistol');
    const events = stepShooting(armament, army, f, 1); // 10 pistol shots: 5 burst the crate, 5 spill over
    expect(events.map((e) => [e.target, e.shots, e.destroyed])).toEqual([
      [{ kind: 'crate', index: 0 }, 5, true],
      [{ kind: 'crate', index: 1 }, 5, false],
    ]);
    expect(armament.weapon).toBe('machineGun');
    expect(f.crates[0]!.status).toBe('burst');
    expect(totalDamage(stepShooting(armament, army, f, 1))).toBe(30);
  });

  it('a crate with a weapon that is not stronger leaves the own one and makes it faster', () => {
    for (const own of WEAPON_IDS) {
      for (const found of WEAPON_IDS) {
        const armament = createArmament(own, { damage: 20, fireRate: 5, range: 0 });
        const f = field([crate(105, 1, { kind: 'weapon', weapon: found })]);
        for (let i = 0; i < 240; i++) stepShooting(armament, { count: 10, distance: 100 }, f, 1 / 60);
        const better = WEAPON_IDS.indexOf(found) > WEAPON_IDS.indexOf(own);
        expect(armament.weapon, `${own} finds ${found}`).toBe(better ? found : own);
        expect(armament.boost).toEqual({ damage: 20, fireRate: better ? 5 : 15, range: 0 });
        expect(f.crates[0]!.boost).toEqual(better ? undefined : SPARE_WEAPON_BOOST);
      }
    }
  });

  it('boosts add up, whatever their size, and stay when the weapon changes', () => {
    const armament = createArmament('pistol');
    findWeapon(armament, 'pistol');
    findWeapon(armament, 'pistol');
    addBoost(armament, { damage: 0, fireRate: 25, range: 0 });
    expect(boostedWeapon(armament).fireRate).toBeCloseTo(1.45);
    findWeapon(armament, 'machineGun');
    expect(boostedWeapon(armament).fireRate).toBeCloseTo(3 * 1.45);
    expect(createArmament().boost).toEqual({ damage: 0, fireRate: 0, range: 0 }); // the next level starts without
  });

  it('a weapon gate always gives its weapon, only the own one gives the boost', () => {
    const armament = createArmament('laser');
    expect(passWeaponGate(armament, 'laser')).toEqual(SPARE_WEAPON_BOOST);
    expect(armament).toMatchObject({ weapon: 'laser', boost: SPARE_WEAPON_BOOST });
    expect(passWeaponGate(armament, 'shotgun')).toBeNull();
    expect(armament).toMatchObject({ weapon: 'shotgun', boost: SPARE_WEAPON_BOOST });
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
      const enc = createEncounter(10, createEnemyGroup({ count: 60, z: 120, speed: 6 }));
      const config = { ...WEAPONS[weapon], armyZ: 100, contactDistance: 1 };
      while (!enc.resolved) stepEncounter(enc, DT, config);
      return enc;
    };
    // Pistol: 10 shots/s for ~3.2 s in range ≈ 32 kills of 60, contact costs soldiers.
    expect(run('pistol').army).toBeLessThan(10);
    // Machine gun: 30 shots/s (≈ 95 in the same time) wipes the group out before contact.
    const mg = run('machineGun');
    expect(mg.group.count).toBe(0);
    expect(mg.army).toBe(10);
  });
});

describe('shooting gates as targets', () => {
  const pair: GatePair = {
    distance: 110,
    left: { op: 'add', value: 5 },
    right: { op: 'shoot', value: -30, max: 40 },
  };
  const withGate = (crates: Crate[] = [], enemies: EnemyGroupInit[] = [], p = pair): Battlefield => ({
    ...field(crates, enemies),
    gates: createGateRun({ count: 1 }, [p]).shooting,
  });
  const LEFT = -1;
  const RIGHT = 1;

  it('GDD example: 45 hits raise −30 to +15', () => {
    const f = withGate();
    const events = stepShooting(createArmament(), { count: 45, distance: 100, x: RIGHT }, f, 1);
    expect(events).toMatchObject([{ target: { kind: 'gate', index: 0 }, z: 110, x: RIGHT, shots: 45, destroyed: false }]);
    expect(f.gates![0]!.gate.value).toBe(15);
  });

  it('at the maximum the other shots go to the next target', () => {
    const f = withGate([], [{ z: 115, count: 100, speed: 0 }]);
    const army = { count: 80, distance: 100, x: RIGHT };
    const events = stepShooting(createArmament(), army, f, 1);
    expect(events.map((e) => [e.target.kind, e.shots, e.destroyed])).toEqual([
      ['gate', 70, true],
      ['enemy', 10, false],
    ]);
    expect(selectTarget(f, 100, 30, RIGHT)).toEqual({ kind: 'enemy', index: 0 });
  });

  it('are only hit from their own side of the pair', () => {
    const f = withGate([], [{ z: 115, count: 100, speed: 0 }]);
    expect(selectTarget(f, 100, 30, RIGHT)).toEqual({ kind: 'gate', index: 0 });
    expect(selectTarget(f, 100, 30, LEFT)).toEqual({ kind: 'enemy', index: 0 });
    const moved = withGate([], [], { ...pair, splitX: 2 });
    expect(selectTarget(moved, 100, 30, RIGHT)).toBeNull();
  });

  it('the nearest target still comes first', () => {
    const f = withGate([crate(105, 10)]);
    expect(selectTarget(f, 100, 30, RIGHT)).toEqual({ kind: 'crate', index: 0 });
    expect(selectTarget(f, 106, 30, RIGHT)).toEqual({ kind: 'gate', index: 0 });
  });

  it('are no target once the army is at the gate or out of range', () => {
    const f = withGate();
    expect(selectTarget(f, 110, 30, RIGHT)).toBeNull();
    expect(selectTarget(f, 79, 30, RIGHT)).toBeNull();
  });
});

describe('shooting at a gliding gate (#25)', () => {
  const row = {
    distance: 20, gate: { op: 'shoot', value: -5, max: 100 }, x: 0, width: 3.5, amplitude: 1.75, period: 6, phase: 0, // prettier-ignore
  } as const;

  it('hits it only while the centre of the army is in front of it', () => {
    const field = { crates: [], enemies: [], gates: createGateRun({ count: 1 }, [row]).shooting, time: 1.5 };
    const armament = createArmament('pistol');
    const army = { count: 10, distance: 0, x: 1 };
    stepShooting(armament, army, field, 1);
    expect(field.gates[0]!.gate.value).toBe(5);
    field.time = 4.5; // on the other side
    expect(stepShooting(armament, army, field, 1)).toEqual([]);
    expect(field.gates[0]!.gate.value).toBe(5);
    army.x = -1;
    stepShooting(armament, army, field, 1);
    expect(field.gates[0]!.gate.value).toBe(15);
  });
});

describe('upgrades from crates (#27)', () => {
  const upgrade = (boost: 'fireRate' | 'damage' | 'range', z = 105) => crate(z, 1, { kind: 'boost', boost });
  /** Lets an army burst the crates one after the other. */
  const collect = (armament: ReturnType<typeof createArmament>, ...crates: Crate[]) => {
    const f = field(crates);
    for (let i = 0; i < 200 && f.crates.some((c) => c.status === 'standing'); i++) stepShooting(armament, { count: 10, distance: 100 }, f, DT);
    return f;
  };

  it('add their percentage to every weapon and tell the renderer', () => {
    const armament = createArmament('pistol');
    const f = collect(armament, upgrade('fireRate'));
    expect(armament.boost).toEqual({ ...NO_BOOST, fireRate: CRATE_BOOSTS.fireRate });
    expect(f.crates[0]!.boost).toEqual(armament.boost);
    collect(armament, upgrade('damage'), upgrade('range'));
    expect(armament.boost).toEqual(CRATE_BOOSTS);
    for (const id of WEAPON_IDS) {
      switchWeapon(armament, id);
      const weapon = boostedWeapon(armament);
      expect(weapon.fireRate).toBeCloseTo(WEAPONS[id].fireRate * 1.15);
      expect(weapon.damage).toBeCloseTo(WEAPONS[id].damage * 1.25);
      expect(weapon.range).toBeCloseTo(WEAPONS[id].range * 1.2);
    }
  });

  it('stack without a limit, also with those from the shop', () => {
    const armament = createArmament('laser', { damage: 40, fireRate: 10, range: 0 });
    collect(armament, upgrade('fireRate'), upgrade('fireRate'), upgrade('fireRate'), upgrade('damage'), upgrade('range'), upgrade('range'));
    expect(armament.boost).toEqual({ damage: 65, fireRate: 55, range: 40 });
  });

  it('leave the size of the army and its weapon alone', () => {
    const army = { count: 10, distance: 100 };
    const armament = createArmament('shotgun');
    stepShooting(armament, army, field([upgrade('damage')]), 1);
    expect(army.count).toBe(10);
    expect(armament.weapon).toBe('shotgun');
  });

  it('range: targets further away can be hit', () => {
    const far = () => field([crate(135, 100)]);
    const army = { count: 10, distance: 100 };
    expect(stepShooting(createArmament(), army, far(), 1)).toEqual([]);
    expect(stepShooting(createArmament('pistol', { ...NO_BOOST, range: 20 }), army, far(), 1)).toMatchObject([{ shots: 10 }]);
  });

  it('range: the shotgun also spreads later', () => {
    const shotgun = boostedWeapon(createArmament('shotgun', { ...NO_BOOST, range: 20 }));
    expect(hitRate(shotgun, 10.8)).toBe(5);
    expect(hitRate(WEAPONS.shotgun, 10.8)).toBeLessThan(4);
  });

  it('damage: one crate saves a pistol a hit on a shield', () => {
    const shots = (boost = NO_BOOST) => shotsToWipeOut(createEnemyGroup({ z: 0, count: 1, speed: 0, hp: 5 }), boostedWeapon(createArmament('pistol', boost)).damage);
    expect(shots()).toBe(5);
    expect(shots({ ...NO_BOOST, damage: CRATE_BOOSTS.damage })).toBe(4);
  });
});
