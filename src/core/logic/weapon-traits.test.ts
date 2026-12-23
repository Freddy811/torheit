import { describe, expect, it } from 'vitest';
import { createCrateState, type Crate } from './crates.ts';
import { createEnemyGroup, type EnemyGroupInit } from './enemies.ts';
import { createGateRun, type GatePair } from './gate-pairs.ts';
import { applyGate, gateLabel, isGoodGate } from './gates.ts';
import {
  MAX_STAGE,
  STAGE_BONUS,
  WEAPONS,
  WEAPON_IDS,
  blastEnemies,
  createArmament,
  isWeaponId,
  stepShooting,
  type Battlefield,
  type HitEvent,
  type WeaponId,
} from './weapons.ts';

const ARMY_AT = 100;

function crate(z: number, hp: number, content: Crate['content'] = { kind: 'soldiers', amount: 0 }): Crate {
  return { z, x: 0, width: 2, hp, content };
}

function field(crates: Crate[] = [], enemies: EnemyGroupInit[] = [], pairs: GatePair[] = []): Battlefield {
  return {
    crates: crates.map(createCrateState),
    enemies: enemies.map(createEnemyGroup),
    gates: createGateRun({ count: 1 }, pairs).shooting,
  };
}

/** `soldiers` with `weapon` shoot for one second in steps of 1/240 s, the army standing still at `ARMY_AT`. */
function shoot(weapon: WeaponId, soldiers: number, f: Battlefield, x = 0, seconds = 1): HitEvent[] {
  const armament = createArmament(weapon);
  const army = { count: soldiers, distance: ARMY_AT, x };
  const events: HitEvent[] = [];
  for (let i = 0; i < seconds * 240; i++) events.push(...stepShooting(armament, army, f, 1 / 240));
  return events;
}

const kills = (events: HitEvent[]) => events.reduce((sum, e) => sum + e.killed, 0);

/** A gate pair at `distance` with a shooting gate on the right. */
const shootingPair = (distance: number, value = -100, max = 100): GatePair => ({
  distance,
  left: { op: 'add', value: 1 },
  right: { op: 'shoot', value, max },
});

describe('the weapon table', () => {
  it('has all weapons of the GDD, each keyed by its id', () => {
    expect(WEAPON_IDS).toEqual(['pistol', 'mp', 'machineGun', 'rocket']);
    for (const id of WEAPON_IDS) {
      expect(WEAPONS[id].id).toBe(id);
      expect(WEAPONS[id].label).toMatch(/^[A-Z]+$/);
    }
    expect(isWeaponId('rocket')).toBe(true);
    expect(isWeaponId('bazooka')).toBe(false);
    expect(isWeaponId(undefined)).toBe(false);
  });

  it('keeps the GDD damage: 20 per rocket, 2 per shot of the machine gun', () => {
    expect(WEAPONS.rocket.damage).toBe(20);
    expect(WEAPONS.machineGun.damage).toBe(2);
  });
});

describe('rocket launcher: area damage', () => {
  it('a blast kills several enemies of the group it hits', () => {
    expect(blastEnemies(WEAPONS.rocket)).toBe(5);
    const f = field([], [{ z: 110, count: 100, speed: 0 }]);
    const events = shoot('rocket', 2, f);
    expect(events.reduce((sum, e) => sum + e.shots, 0)).toBe(2);
    expect(kills(events)).toBe(2 * 5);
  });

  it('the radius can be set: a wider blast takes more', () => {
    expect(blastEnemies({ ...WEAPONS.rocket, blastRadius: 2 })).toBeGreaterThan(4 * blastEnemies(WEAPONS.rocket) - 4);
    expect(blastEnemies({ ...WEAPONS.rocket, blastRadius: 0 })).toBe(0);
    expect(blastEnemies(WEAPONS.pistol)).toBe(0);
  });

  it('hits other targets within the radius as well, not those further away', () => {
    const f = field([crate(110.8, 100), crate(112, 100)], [{ z: 110, count: 100, speed: 0 }]);
    const events = shoot('rocket', 2, f);
    expect(f.crates[0]!.hp).toBe(100 - 2 * 20);
    expect(f.crates[1]!.hp).toBe(100);
    expect(events.map((e) => e.target.kind)).toEqual(['enemy', 'crate', 'enemy', 'crate']);
  });

  it('deals the most damage per second on a single target', () => {
    const f = field([crate(110, 1000)]);
    shoot('rocket', 10, f);
    expect(f.crates[0]!.hp).toBe(1000 - 10 * 20);
  });

  it('counts 1 per rocket on a shooting gate; blasts do not raise gates', () => {
    const gateOnly = field([], [], [shootingPair(110)]);
    shoot('rocket', 2, gateOnly, 1);
    expect(gateOnly.gates![0]!.gate.value).toBe(-100 + 2);

    const crateBefore = field([crate(109.5, 1000)], [], [shootingPair(110)]);
    shoot('rocket', 2, crateBefore, 1);
    expect(crateBefore.crates[0]!.hp).toBe(1000 - 2 * 20);
    expect(crateBefore.gates![0]!.gate.value).toBe(-100);
  });
});

describe('weapons against each other, per soldier (#171)', () => {
  /** Kills per second of one soldier in a standing group at medium distance. */
  const killRate = (weapon: WeaponId, hp = 1) => kills(shoot(weapon, 10, field([], [{ z: ARMY_AT + 20, count: 1000, speed: 0, hp }]), 0, 4)) / 40;

  it('the machine gun beats what the player starts with, the rocket launcher beats the machine gun', () => {
    for (const hp of [2, 20]) {
      expect(killRate('machineGun', hp)).toBeGreaterThan(1.5 * killRate('mp', hp));
      expect(killRate('mp', hp)).toBeGreaterThan(killRate('pistol', hp));
      expect(killRate('rocket', hp)).toBeGreaterThan(1.5 * killRate('machineGun', hp));
    }
  });

  it('the rocket launcher at stage 1 is at least as good against hordes as the machine gun at its last stage', () => {
    expect(killRate('rocket')).toBeGreaterThanOrEqual(3 * (1 + (STAGE_BONUS.fireRate / 100) * (MAX_STAGE - 1)));
  });
});

describe('weapons from crates and gates', () => {
  it('a weapon crate shot open by rockets raises the rocket launcher', () => {
    const armament = createArmament('rocket');
    const f = field([crate(105, 2, { kind: 'weapon' })]);
    for (let i = 0; i < 5; i++) stepShooting(armament, { count: 2, distance: ARMY_AT }, f, 1);
    expect(armament).toMatchObject({ weapon: 'rocket', stage: 2 });
  });

  it('a weapon gate keeps the army size, is never red and shows its weapon', () => {
    const gate = { op: 'weapon', weapon: 'rocket' } as const;
    expect(applyGate(37, gate)).toBe(37);
    expect(isGoodGate(gate)).toBe(true);
    expect(gateLabel(gate)).toBe('RAKETE');
    expect(gateLabel({ op: 'weapon', weapon: 'machineGun' })).toBe('MG');
  });
});
