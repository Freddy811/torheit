import { describe, expect, it } from 'vitest';
import { applyCrateContent, createCrateState, hitCrate, type Crate } from './crates.ts';
import { createEnemyGroup, type EnemyGroupInit } from './enemies.ts';
import { createGateRun, type GatePair } from './gate-pairs.ts';
import { applyGate, gateLabel, isGoodGate } from './gates.ts';
import {
  WEAPONS,
  WEAPON_IDS,
  blastEnemies,
  createArmament,
  damagePerSecond,
  groupLine,
  hitRate,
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
  it('has all five weapons of the GDD, each keyed by its id', () => {
    expect(WEAPON_IDS).toEqual(['pistol', 'machineGun', 'shotgun', 'rocket', 'laser']);
    for (const id of WEAPON_IDS) {
      expect(WEAPONS[id].id).toBe(id);
      expect(WEAPONS[id].label).toMatch(/^[A-Z]+$/);
    }
    expect(isWeaponId('laser')).toBe(true);
    expect(isWeaponId('bazooka')).toBe(false);
    expect(isWeaponId(undefined)).toBe(false);
  });

  it('keeps the GDD damage: 3 per pellet with 5 pellets, 20 per rocket, 2 per beam', () => {
    expect(WEAPONS.shotgun).toMatchObject({ damage: 3, pellets: 5 });
    expect(WEAPONS.rocket.damage).toBe(20);
    expect(WEAPONS.laser.damage).toBe(2);
  });
});

describe('shotgun: spread', () => {
  it('up close every pellet hits an enemy of its own', () => {
    const f = field([], [{ z: 105, count: 50, speed: 0 }]);
    expect(kills(shoot('shotgun', 1, f))).toBe(5);
    expect(f.enemies[0]!.count).toBe(45);
  });

  it('further away the pellets spread and fewer hit', () => {
    expect(hitRate(WEAPONS.shotgun, 8)).toBe(5);
    expect(hitRate(WEAPONS.shotgun, 16)).toBe(5 / 4);
    const f = field([], [{ z: 116, count: 50, speed: 0 }]);
    expect(kills(shoot('shotgun', 4, f))).toBe(5);
  });

  it('has a short range', () => {
    expect(WEAPONS.shotgun.range).toBeLessThan(WEAPONS.pistol.range);
    const f = field([], [{ z: ARMY_AT + WEAPONS.shotgun.range + 1, count: 50, speed: 0 }]);
    expect(shoot('shotgun', 10, f)).toEqual([]);
  });

  it('deals 3 per pellet: 15 per volley on a crate up close', () => {
    const f = field([crate(106, 100)]);
    shoot('shotgun', 2, f);
    expect(f.crates[0]!.hp).toBe(100 - 2 * 15);
  });

  it('raises a shooting gate by 1 for every pellet that hits', () => {
    const f = field([], [], [shootingPair(106)]);
    const events = shoot('shotgun', 3, f, 1);
    expect(events.reduce((sum, e) => sum + e.shots, 0)).toBe(15);
    expect(f.gates![0]!.gate.value).toBe(-100 + 15);
  });
});

describe('rocket launcher: area damage', () => {
  it('a blast kills several enemies of the group it hits', () => {
    expect(blastEnemies(WEAPONS.rocket)).toBe(5);
    const f = field([], [{ z: 110, count: 100, speed: 0 }]);
    const events = shoot('rocket', 5, f); // 5 × 0.4 = 2 rockets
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
    const events = shoot('rocket', 5, f);
    expect(f.crates[0]!.hp).toBe(100 - 2 * 20);
    expect(f.crates[1]!.hp).toBe(100);
    expect(events.map((e) => e.target.kind)).toEqual(['enemy', 'crate', 'enemy', 'crate']);
  });

  it('deals the most damage per second on a single target', () => {
    const f = field([crate(110, 1000)]);
    shoot('rocket', 10, f);
    expect(f.crates[0]!.hp).toBe(1000 - 4 * 20);
  });

  it('counts 1 per rocket on a shooting gate; blasts do not raise gates', () => {
    const gateOnly = field([], [], [shootingPair(110)]);
    shoot('rocket', 5, gateOnly, 1);
    expect(gateOnly.gates![0]!.gate.value).toBe(-100 + 2);

    const crateBefore = field([crate(109.5, 1000)], [], [shootingPair(110)]);
    shoot('rocket', 5, crateBefore, 1);
    expect(crateBefore.crates[0]!.hp).toBe(1000 - 2 * 20);
    expect(crateBefore.gates![0]!.gate.value).toBe(-100);
  });
});

describe('laser: piercing', () => {
  it('goes through several enemies of a long horde', () => {
    expect(groupLine(1)).toBe(1);
    expect(groupLine(300)).toBeGreaterThan(WEAPONS.laser.pierce);
    const f = field([], [{ z: 120, count: 300, speed: 0 }]);
    expect(kills(shoot('laser', 1, f))).toBe(WEAPONS.laser.pierce);
  });

  it('kills fewer in a short group and goes on to the target behind it', () => {
    const f = field([crate(108, 10)], [{ z: 105, count: 1, speed: 0 }]);
    const events = shoot('laser', 1, f);
    expect(f.enemies[0]!.count).toBe(0);
    expect(f.crates[0]!.hp).toBe(10 - 2);
    expect(events.map((e) => e.target.kind)).toEqual(['enemy', 'crate']);
  });

  it('raises a shooting gate by 1 per beam and hits what is behind it', () => {
    const f = field([crate(115, 10)], [], [shootingPair(110)]);
    shoot('laser', 3, f, 1);
    expect(f.gates![0]!.gate.value).toBe(-100 + 3);
    expect(f.crates[0]!.hp).toBe(10 - 3 * 2);
  });

  it('stops after its pierce: targets further back stay untouched', () => {
    const crates = [crate(104, 50), crate(105, 50), crate(106, 50), crate(107, 50), crate(108, 50)];
    const f = field(crates);
    shoot('laser', 1, f);
    expect(f.crates.map((c) => c.hp)).toEqual([48, 48, 48, 48, 50]);
  });

  it('deals only 2 damage per second on a single target', () => {
    expect(damagePerSecond(1, WEAPONS.laser)).toBe(2);
  });
});

describe('each weapon leads in its own field (per soldier)', () => {
  /** Kills per second of one soldier in a standing group of `count` at `distance`. */
  const killRate = (weapon: WeaponId, count: number, distance: number) =>
    kills(shoot(weapon, 10, field([], [{ z: ARMY_AT + distance, count, speed: 0 }]))) / 10;
  const others = (id: WeaponId) => WEAPON_IDS.filter((other) => other !== id);

  it('shotgun: groups that are near', () => {
    for (const other of others('shotgun')) expect(killRate('shotgun', 40, 6), other).toBeGreaterThan(killRate(other, 40, 6));
  });

  it('laser: long hordes further away', () => {
    for (const other of others('laser')) expect(killRate('laser', 300, 20), other).toBeGreaterThan(killRate(other, 300, 20));
  });

  it('rocket launcher: crates and the boss', () => {
    // The army stops 20 before the boss; crates are shot at from the whole range.
    for (const other of others('rocket')) {
      expect(damagePerSecond(1, WEAPONS.rocket, 20), other).toBeGreaterThan(damagePerSecond(1, WEAPONS[other], 20));
      expect(damagePerSecond(1, WEAPONS.rocket, 15), other).toBeGreaterThan(damagePerSecond(1, WEAPONS[other], 15));
    }
  });

  it('machine gun: shooting gates', () => {
    const gateHits = (weapon: WeaponId) => {
      const f = field([], [], [shootingPair(120, -1000, 1000)]);
      shoot(weapon, 10, f, 1);
      return f.gates![0]!.gate.value + 1000;
    };
    for (const other of others('machineGun')) expect(gateHits('machineGun'), other).toBeGreaterThan(gateHits(other));
  });
});

describe('weapons from crates and gates', () => {
  it('a crate can hold any weapon and switches to it when it bursts', () => {
    for (const weapon of WEAPON_IDS) {
      expect(applyCrateContent({ count: 5, weapon: 'pistol' }, { kind: 'weapon', weapon }).weapon).toBe(weapon);
      const state = createCrateState(crate(110, 3, { kind: 'weapon', weapon }));
      expect(hitCrate(state, 3, { count: 5, weapon: 'pistol' }).army.weapon).toBe(weapon);
    }
  });

  it('a rocket crate shot open by the laser switches the army to the rocket launcher', () => {
    const armament = createArmament('laser');
    const f = field([crate(105, 2, { kind: 'weapon', weapon: 'rocket' })]);
    stepShooting(armament, { count: 1, distance: ARMY_AT }, f, 1);
    expect(armament.weapon).toBe('rocket');
  });

  it('a weapon gate keeps the army size, is never red and shows its weapon', () => {
    const gate = { op: 'weapon', weapon: 'shotgun' } as const;
    expect(applyGate(37, gate)).toBe(37);
    expect(isGoodGate(gate)).toBe(true);
    expect(gateLabel(gate)).toBe('SCHROT');
    expect(gateLabel({ op: 'weapon', weapon: 'machineGun' })).toBe('MG');
  });
});
