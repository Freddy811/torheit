import { describe, expect, it } from 'vitest';
import { createArmy } from './army.ts';
import { createCrateState, type Crate } from './crates.ts';
import { createEnemyGroup } from './enemies.ts';
import { createGateRun } from './gate-pairs.ts';
import { MAX_TANKS, TANK_LENGTH, TANK_WIDTH, addTank, tankOffset, tankPower } from './tanks.ts';
import { blastEnemies, createArmament, stepShooting, stepTankShooting, WEAPONS, type Battlefield, type HitEvent, type WeaponBoost, type WeaponId } from './weapons.ts';

/** An army of `soldiers` with so many tanks. */
function armyOf(soldiers: number, tanks: number) {
  const army = createArmy(soldiers);
  for (let n = 0; n < tanks; n++) addTank(army.tanks);
  return army;
}
const crate = (z: number, hp: number, content: Crate['content'] = { kind: 'soldiers', amount: 1 }) => createCrateState({ z, x: 0, width: 1.6, hp, content });
const horde = (z: number, count: number) => createEnemyGroup({ z, count, speed: 0 });

const DT = 1 / 240;
/** Lets only the tanks shoot for `seconds`. */
function shoot(army: ReturnType<typeof armyOf>, field: Battlefield, seconds: number, weapon: WeaponId = 'pistol', boost?: WeaponBoost): HitEvent[] {
  const events: HitEvent[] = [];
  const armament = createArmament(weapon, boost);
  for (let i = 0; i < Math.round(seconds / DT); i++) stepTankShooting(armament, army, field, DT, events);
  return events;
}

describe('tanks of the army', () => {
  it('have the firepower of a quarter of the soldiers each, and of 10 at least', () => {
    expect([1, 40, 100, 8000].map((n) => tankPower(1, n))).toEqual([10, 10, 25, 2000]);
    expect(tankPower(2, 100)).toBe(50);
    expect(tankPower(0, 100)).toBe(0);
  });

  it('there are never more than two, and a new one takes the place that is free', () => {
    const army = armyOf(5, MAX_TANKS + 1);
    expect(army.tanks.map((t) => t.slot)).toEqual([0, 1]);
    army.tanks.shift();
    addTank(army.tanks);
    expect(army.tanks.map((t) => t.slot)).toEqual([1, 0]);
    expect(army.count).toBe(5);
  });

  it('lead the army: in its first row, one in the middle, two side by side', () => {
    for (const half of [0, 0.5, 1, 3, 6]) expect(tankOffset(half) + TANK_LENGTH / 2).toBeCloseTo(Math.max(half, TANK_LENGTH));
    expect(armyOf(5, 1).tanks.map((t) => t.x)).toEqual([0]);
    const [left, right] = armyOf(5, 2).tanks.map((t) => t.x);
    expect(left).toBe(-right!);
    expect(right! - left!).toBeGreaterThan(TANK_WIDTH);
  });

  it('one stays on its side when the other is gone', () => {
    const army = armyOf(5, 2);
    const { x } = army.tanks[1]!;
    army.tanks.shift();
    expect(army.tanks[0]!.x).toBe(x);
    addTank(army.tanks);
    expect(army.tanks.map((t) => t.x)).toEqual([x, -x]);
  });
});

describe('shells', () => {
  it.each([100, 8000])('one a second does as much as a quarter of %i soldiers', (soldiers) => {
    for (const weapon of ['pistol', 'machineGun', 'rocket'] as const) {
      const damage = (shells: boolean) => {
        const field = { crates: [crate(10, 1e9)], enemies: [] };
        if (shells) shoot(armyOf(soldiers, 1), field, 10, weapon);
        else stepShooting(createArmament(weapon), createArmy(soldiers / 4), field, 10);
        return 1e9 - field.crates[0]!.hp;
      };
      expect(damage(true), weapon).toBeCloseTo(damage(false), 3);
    }
  });

  it('come one at a time and are marked as shells', () => {
    const events = shoot(armyOf(100, 1), { crates: [crate(10, 1e6)], enemies: [] }, 5);
    expect(events).toHaveLength(5);
    expect(events[0]).toMatchObject({ shots: 25, by: 'tank' });
  });

  it('kill as the weapon of the army does, with the blast of rockets', () => {
    const kills = (weapon: WeaponId) => {
      const field = { crates: [], enemies: [horde(10, 10_000)] };
      shoot(armyOf(100, 1), field, 1, weapon);
      return 10_000 - field.enemies[0]!.count;
    };
    expect(kills('pistol')).toBe(25);
    expect(kills('rocket')).toBe(25 * blastEnemies(WEAPONS.rocket));
  });

  it('raise a shooting gate like the shots of the soldiers', () => {
    const gate = { op: 'shoot', value: -100, max: 100 } as const;
    const { shooting } = createGateRun(createArmy(1), [{ distance: 10, left: gate, right: gate }]);
    shoot(armyOf(100, 1), { crates: [], enemies: [], gates: shooting }, 2);
    expect(shooting.map((s) => s.gate.value).sort((a, b) => a - b)).toEqual([-100, -50]);
  });

  it('keep one loaded, not more', () => {
    const army = armyOf(100, 1);
    shoot(army, { crates: [], enemies: [] }, 20);
    expect(shoot(army, { crates: [crate(10, 1e6)], enemies: [] }, 0.5)).toHaveLength(1);
  });

  it('get the upgrades of the army', () => {
    const boost = { damage: 50, fireRate: 100, range: 0 };
    const field = { crates: [crate(10, 1e6)], enemies: [] };
    shoot(armyOf(100, 1), field, 10, 'pistol', boost);
    expect(1e6 - field.crates[0]!.hp).toBeCloseTo(10 * 25 * 2 * 1.5);
    const far = () => ({ crates: [crate(35, 1000)], enemies: [] });
    expect(shoot(armyOf(100, 1), far(), 4)).toEqual([]);
    expect(shoot(armyOf(100, 1), far(), 4, 'pistol', { damage: 0, fireRate: 0, range: 20 })).not.toEqual([]);
  });

  it('a tank from a crate joins the army, whoever bursts it', () => {
    const army = armyOf(5, 0);
    stepShooting(createArmament(), army, { crates: [crate(10, 5, { kind: 'tank' })], enemies: [] }, 1);
    expect(army.tanks).toHaveLength(1);
    shoot(army, { crates: [crate(10, 5, { kind: 'tank' })], enemies: [] }, 2);
    expect(army.tanks).toHaveLength(2);
    expect(army.count).toBe(5);
  });
});
