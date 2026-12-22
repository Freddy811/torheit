import { describe, expect, it } from 'vitest';
import { createArmy } from './army.ts';
import { createCrateState, type Crate } from './crates.ts';
import { createEnemyGroup } from './enemies.ts';
import { createGateRun, updateGatePairs, type GatePair } from './gate-pairs.ts';
import { stepVehicleShooting } from './vehicle-shooting.ts';
import { TANK_LENGTH, VEHICLES, addVehicle, settleVehicles, soldierCount, tankOffset, vehicleStrength, type VehicleKind } from './vehicles.ts';
import { blastEnemies, createArmament, stepShooting, type Battlefield, type HitEvent, type WeaponBoost } from './weapons.ts';

/** An army of `soldiers` with these vehicles. */
function armyOf(soldiers: number, ...kinds: VehicleKind[]) {
  const army = createArmy(soldiers + kinds.reduce((sum, k) => sum + VEHICLES[k].worth, 0));
  for (const kind of kinds) addVehicle(army.vehicles, kind);
  return army;
}
const strengths = (army: { vehicles: readonly { kind: VehicleKind; strength: number }[] }) => army.vehicles.map((v) => [v.kind, v.strength]);
const crate = (z: number, hp: number, content: Crate['content'] = { kind: 'soldiers', amount: 1 }) => createCrateState({ z, x: 0, width: 1.6, hp, content });
const horde = (z: number, count: number) => createEnemyGroup({ z, count, speed: 0 });

const DT = 1 / 240;
/** Lets only the vehicles shoot for `seconds`. */
function shoot(army: ReturnType<typeof armyOf>, field: Battlefield, seconds: number, boost?: WeaponBoost): HitEvent[] {
  const events: HitEvent[] = [];
  const armament = createArmament('pistol', boost);
  for (let i = 0; i < Math.round(seconds / DT); i++) stepVehicleShooting(armament, army, field, DT, events);
  return events;
}

describe('army with vehicles', () => {
  it('counts a tank as 10 and a helicopter as 5', () => {
    const army = armyOf(12, 'tank', 'helicopter');
    expect(army.count).toBe(27);
    expect(soldierCount(army)).toBe(12);
    expect(vehicleStrength(army.vehicles, 'helicopter')).toBe(5);
  });

  it('loses soldiers first, then tanks bit by bit, helicopters last', () => {
    const army = armyOf(3, 'helicopter', 'tank', 'tank');
    const after = (count: number) => {
      army.count = count;
      settleVehicles(army);
      return strengths(army);
    };
    expect(after(25)).toEqual([['helicopter', 5], ['tank', 10], ['tank', 10]]);
    expect(after(22)).toEqual([['helicopter', 5], ['tank', 7], ['tank', 10]]);
    expect(after(14)).toEqual([['helicopter', 5], ['tank', 9]]);
    expect(after(3)).toEqual([['helicopter', 3]]);
    expect(after(0)).toEqual([]);
  });

  it('does not repair a damaged tank when soldiers join', () => {
    const army = armyOf(0, 'tank');
    army.count = 4;
    settleVehicles(army);
    army.count += 20;
    settleVehicles(army);
    expect(strengths(army)).toEqual([['tank', 4]]);
    expect(soldierCount(army)).toBe(20);
  });

  it.each([
    [{ op: 'add', value: 20 }, 42, 10],
    [{ op: 'mul', value: 3 }, 66, 10],
    [{ op: 'sub', value: 12 }, 10, 10],
    [{ op: 'sub', value: 15 }, 7, 7],
    [{ op: 'div', value: 2 }, 11, 10],
    [{ op: 'div', value: 4 }, 5, 5],
    [{ op: 'weapon', weapon: 'laser' }, 22, 10],
  ] as const)('gate %o makes 22 with a tank %i, the tank is left with %i', (gate, count, strength) => {
    const army = armyOf(12, 'tank');
    const pairs: GatePair[] = [{ distance: 5, left: gate, right: gate }];
    updateGatePairs(pairs, createGateRun(army, pairs), 0, 10, 0);
    settleVehicles(army);
    expect(army.count).toBe(count);
    expect(strengths(army)).toEqual([['tank', strength]]);
  });

  it('has at most 2 of a kind; one more counts as soldiers', () => {
    const army = armyOf(0, 'tank', 'tank', 'tank', 'helicopter');
    expect(army.vehicles.map((v) => [v.kind, v.slot])).toEqual([['tank', 0], ['tank', 1], ['helicopter', 0]]);
    expect(soldierCount(army)).toBe(10);
  });

  it('gives a new tank the place that is free', () => {
    const army = armyOf(0, 'tank', 'tank');
    army.vehicles.shift();
    addVehicle(army.vehicles, 'tank');
    expect(army.vehicles.map((v) => v.slot)).toEqual([1, 0]);
  });

  it('keeps tanks inside the formation and apart', () => {
    for (const half of [0, 0.5, 1, 3, 6]) {
      expect(tankOffset(0, half) - tankOffset(1, half)).toBeGreaterThanOrEqual(TANK_LENGTH);
      expect(tankOffset(0, half) + TANK_LENGTH / 2).toBeCloseTo(Math.max(half, TANK_LENGTH));
    }
  });
});

describe('shots of the vehicles', () => {
  it('soldiers shoot without the share of the vehicles', () => {
    const field = { crates: [crate(10, 1e6)], enemies: [] };
    const hits = stepShooting(createArmament(), armyOf(12, 'tank', 'helicopter'), field, 1);
    expect(hits).toMatchObject([{ shots: 12 }]);
    expect(stepShooting(createArmament(), armyOf(0, 'tank'), field, 1)).toEqual([]);
  });

  it('a tank fires every 2 s for 60 damage, also with 1 of 10 left', () => {
    const army = armyOf(0, 'tank');
    army.count = 1;
    settleVehicles(army);
    const field = { crates: [crate(10, 1000)], enemies: [] };
    const events = shoot(army, field, 10);
    expect(events).toHaveLength(5);
    expect(events[0]).toMatchObject({ shots: 1, damage: 60, by: 'tank' });
    expect(field.crates[0]!.hp).toBe(700);
  });

  it('a shell takes a whole area out of a horde and hits what stands close by', () => {
    const area = blastEnemies(VEHICLES.tank.gun);
    expect(area).toBe(21);
    const field = { crates: [crate(12, 100), crate(13, 100)], enemies: [horde(10, 100)] };
    shoot(armyOf(0, 'tank'), field, 2);
    expect(field.enemies[0]!.count).toBe(100 - area);
    expect(field.crates.map((c) => c.hp)).toEqual([40, 100]);
  });

  it('a shell raises a shooting gate by 1', () => {
    const gate = { op: 'shoot', value: -10, max: 10 } as const;
    const { shooting } = createGateRun(createArmy(1), [{ distance: 10, left: gate, right: gate }]);
    shoot(armyOf(0, 'tank'), { crates: [], enemies: [], gates: shooting }, 4);
    expect(shooting.map((s) => s.gate.value)).toEqual([-10, -8]);
  });

  it('a helicopter shoots only at the nearest crate in range, over hordes', () => {
    const field = { crates: [crate(25, 1000), crate(20, 1000), crate(-1, 1000)], enemies: [horde(10, 50)] };
    const events = shoot(armyOf(0, 'helicopter'), field, 2);
    expect(field.crates.map((c) => c.hp)).toEqual([1000, 970, 1000]);
    expect(field.enemies[0]!.count).toBe(50);
    expect(events.every((e) => e.by === 'helicopter')).toBe(true);
    expect(shoot(armyOf(0, 'helicopter'), { crates: [crate(30.1, 5)], enemies: [horde(10, 50)] }, 2)).toEqual([]);
  });

  it('keeps one shot loaded, not more', () => {
    const army = armyOf(0, 'tank');
    shoot(army, { crates: [], enemies: [] }, 20);
    expect(shoot(army, { crates: [crate(10, 1000)], enemies: [] }, 1)).toHaveLength(1);
  });

  it('gets the boost from the shop', () => {
    const field = { crates: [crate(10, 10000)], enemies: [] };
    shoot(armyOf(0, 'tank'), field, 10, { damage: 50, fireRate: 100, range: 0 });
    expect(field.crates[0]!.hp).toBe(10000 - 10 * 90);
  });

  it('gets more range from a crate (#27)', () => {
    const far = () => ({ crates: [crate(35, 1000)], enemies: [] });
    for (const kind of ['tank', 'helicopter'] as const) {
      expect(shoot(armyOf(0, kind), far(), 4), kind).toEqual([]);
      expect(shoot(armyOf(0, kind), far(), 4, { damage: 0, fireRate: 0, range: 20 }).length, kind).toBeGreaterThan(0);
    }
  });

  it('a vehicle from a crate joins the army, whoever bursts it', () => {
    const content = { kind: 'vehicle', vehicle: 'tank' } as const;
    const army = armyOf(5);
    stepShooting(createArmament(), army, { crates: [crate(10, 5, content)], enemies: [] }, 1);
    expect(army.count).toBe(15);
    expect(strengths(army)).toEqual([['tank', 10]]);
    shoot(army, { crates: [crate(10, 5, content)], enemies: [] }, 2);
    expect(army.count).toBe(25);
    expect(army.vehicles.map((v) => v.slot)).toEqual([0, 1]);
  });
});
