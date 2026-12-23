import { CRATE_BOOSTS, type WeaponBoost, type WeaponId } from '../../../core/logic/weapons.ts';
import { describe, expect, it } from 'vitest';
import type { Crate } from '../../../core/logic/crates.ts';
import { ARCHER_RANGE, ARROW_FLIGHT, groupHalfLength, type EnemyGroupInit } from '../../../core/logic/enemies.ts';
import { OBSTACLE_DEFAULTS, obstacleRect, type Obstacle } from '../../../core/logic/obstacles.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { DEFAULT_BOSS, type BossConfig } from './boss.ts';
import type { GatePair } from '../../../core/logic/gate-pairs.ts';
import { addTank } from '../../../core/logic/tanks.ts';
import { STEER_RESPONSIVENESS, stepSteering, type SteeringState } from '../../../core/logic/steering.ts';
import { LOGIC_STEP, createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { finaleStart, trackLength, type Track } from './track.ts';

const DT = 1 / 60;
const CONFIG = { speed: 6, margin: 0, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };

function makeTrack(opts: { gatePair?: GatePair; crates?: Crate[]; enemies?: EnemyGroupInit[]; obstacles?: Obstacle[] } = {}): Track {
  return { width: 7, sections: [{ length: 60, ...opts }], finale: { length: 20 } };
}

function makeLevel(track: Track, army: number, bossHp = 100, weapon: 'pistol' | 'machineGun' = 'pistol', boss: Partial<BossConfig> = {}) {
  return createLevelRun(track, army, weapon, { ...DEFAULT_BOSS, hp: bossHp, ...boss }, CONFIG);
}

function runUntil(level: LevelRun, done: () => boolean, x = 0, maxFrames = 5000): number {
  let f = 0;
  while (!done() && f++ < maxFrames) stepLevel(level, DT, x);
  return f;
}

describe('LevelRun: one army size', () => {
  it('track run, gates and the level share one army object', () => {
    const level = makeLevel(makeTrack(), 7);
    expect(level.run.army).toBe(level.army);
    expect(level.gates.army).toBe(level.army);
    expect(level.army.count).toBe(7);
  });

  it('gates and crate content change that one count', () => {
    const track = makeTrack({
      gatePair: { distance: 5, left: { op: 'add', value: 10 }, right: { op: 'mul', value: 2 } },
      crates: [{ z: 25, x: 0, width: 1.6, hp: 5, content: { kind: 'soldiers', amount: 4 } }],
    });
    const level = makeLevel(track, 1, 1e6, 'pistol');
    runUntil(level, () => level.army.distance > 5, -1);
    expect(level.army.count).toBe(11);
    runUntil(level, () => level.field.crates[0]!.status !== 'standing', -1);
    expect(level.army.count).toBe(15);
  });
});

describe('LevelRun: events of a step', () => {
  it('reports gates through a reused array', () => {
    const track = makeTrack({ gatePair: { distance: 1, left: { op: 'add', value: 1 }, right: { op: 'add', value: 2 } } });
    const level = makeLevel(track, 1);
    const gateEvents = level.gateEvents;
    let seen = 0;
    for (let f = 0; f < 60; f++) {
      stepLevel(level, DT, 1);
      expect(level.gateEvents).toBe(gateEvents);
      seen += level.gateEvents.length;
    }
    expect(seen).toBe(1);
    expect(level.army.count).toBe(3);
  });

  it('reports a contact with the soldiers lost on both sides', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 20, count: 30, speed: 12 }] }), 5);
    let lost = -1;
    runUntil(level, () => {
      if (level.contacts.length > 0) lost = level.contacts[0]!.lost;
      return lost >= 0;
    });
    expect(lost).toBe(5);
    expect(level.army.count).toBe(0);
  });

  it('a group under fire closes ranks: its front row keeps coming at walking speed', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 30, count: 290, speed: 4 }] }), 60);
    const g = level.field.enemies[0]!;
    const front = () => g.z - groupHalfLength(g.count, CONFIG.spacing);
    const start = front();
    for (let f = 0; f < 60; f++) stepLevel(level, DT, 0);
    expect(g.count).toBeLessThan(240);
    expect(g.count).toBeGreaterThan(0);
    expect(start - front()).toBeCloseTo(4, 1);
  });

  it('a contact fight ends the same at any frame rate', () => {
    const left = [30, 60, 120, 144].map((hz) => {
      const level = makeLevel(makeTrack({ enemies: [{ z: 50, count: 1200, speed: 25 }] }), 500, 1e6, 'machineGun');
      for (let t = 0; t < 4; t += 1 / hz) stepLevel(level, 1 / hz, 0);
      return level.army.count;
    });
    expect(left[0]).toBeLessThan(500);
    expect(left[0]).toBeGreaterThan(0);
    expect(Math.max(...left) - Math.min(...left)).toBeLessThanOrEqual(500 * 0.02);
  });

  it('adds up the hits of one frame per target', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 20, count: 500, speed: 0 }] }), 240);
    stepLevel(level, 1 / 30, 0);
    expect(level.hits).toHaveLength(1);
    expect(level.hits[0]).toMatchObject({ shots: 8, killed: 8, damage: 8 });
  });

  it('reports a crate bounce with the soldiers lost', () => {
    const level = makeLevel(makeTrack({ crates: [{ z: 15, x: 0, width: 1.6, hp: 500, content: { kind: 'soldiers', amount: 1 } }] }), 30);
    let bounce = null as { index: number; lost: number } | null;
    runUntil(level, () => {
      bounce = level.bounces[0] ?? null;
      return bounce !== null;
    });
    expect(bounce?.index).toBe(0);
    expect(bounce!.lost).toBeGreaterThan(0);
    expect(level.army.count).toBe(Math.max(0, 30 - bounce!.lost));
  });

  it('enters the finale once: the army stops there and fights the boss', () => {
    const level = makeLevel(makeTrack(), 1, 1e6);
    let entered = 0;
    runUntil(level, () => {
      if (level.enteredFinale) entered++;
      return level.fight !== null;
    });
    const stop = level.army.distance;
    for (let f = 0; f < 120; f++) {
      stepLevel(level, DT, 0);
      if (level.enteredFinale) entered++;
    }
    expect(entered).toBe(1);
    expect(level.run.inFinale).toBe(true);
    expect(stop).toBeGreaterThanOrEqual(finaleStart(level.track));
    expect(stop).toBeLessThan(finaleStart(level.track) + 1);
    expect(level.army.distance).toBe(stop);
    expect(level.boss.z).toBe(trackLength(level.track));
  });

  it('reports the boss fight shots as hits on the boss and its strikes', () => {
    const level = makeLevel(makeTrack(), 50, 1e6, 'pistol', { strikeInterval: 1, strike: { kind: 'fixed', amount: 3 } });
    runUntil(level, () => level.fight !== null);
    const hpBefore = level.boss.hp;
    let hits = 0;
    let damage = 0;
    let killed = 0;
    for (let f = 0; f < 60 * 2.5; f++) {
      stepLevel(level, DT, 0);
      for (const h of level.hits) {
        expect(h.target.kind).toBe('boss');
        hits++;
        damage += h.damage;
      }
      for (const s of level.strikes) killed += s.killed;
    }
    expect(hits).toBeGreaterThan(0);
    expect(damage).toBe(hpBefore - level.boss.hp);
    expect(killed).toBe(6); // strikes at 1 s and 2 s
    expect(level.army.count).toBe(44);
  });
});

describe('LevelRun: outcome', () => {
  it('defeat as soon as a gate takes the army to 0, then nothing moves', () => {
    const track = makeTrack({ gatePair: { distance: 5, left: { op: 'sub', value: 50 }, right: { op: 'add', value: 1 } } });
    const level = makeLevel(track, 10);
    runUntil(level, () => level.outcome !== null, -1);
    expect(level.outcome).toBe('defeat');
    expect(level.army.count).toBe(0);
    const distance = level.army.distance;
    stepLevel(level, DT, -1);
    expect(level.army.distance).toBe(distance);
  });

  it('defeat when a contact fight takes the last soldier', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 20, count: 30, speed: 12 }] }), 5);
    runUntil(level, () => level.outcome !== null);
    expect(level.outcome).toBe('defeat');
  });

  it('victory once the boss is down, with the survivors', () => {
    const level = makeLevel(makeTrack(), 40, 200, 'machineGun');
    runUntil(level, () => level.outcome !== null);
    expect(level.outcome).toBe('victory');
    expect(level.boss.hp).toBe(0);
    expect(level.army.count).toBe(32); // he lasts 3 s and strikes once, at 2 s
  });

  it('defeat when the boss strikes the army down', () => {
    const level = makeLevel(makeTrack(), 3, 1e6, 'pistol', { strike: { kind: 'fraction', fraction: 0.5 } });
    runUntil(level, () => level.outcome !== null);
    expect(level.outcome).toBe('defeat');
    expect(level.army.count).toBe(0);
    expect(level.boss.hp).toBeGreaterThan(0);
  });

  it('the level stops changing once it is decided', () => {
    const level = makeLevel(makeTrack(), 40, 200, 'machineGun');
    runUntil(level, () => level.outcome !== null);
    stepLevel(level, DT, 0);
    expect(level.hits).toHaveLength(0);
    expect(level.strikes).toHaveLength(0);
    expect(level.outcome).toBe('victory');
  });
});

describe('LevelRun: waiting groups (#110)', () => {
  const waiting = (count = 30): EnemyGroupInit => ({ z: 55, count, speed: 12, wake: 35 });

  it('stand still until the army is close enough, then charge', () => {
    const level = makeLevel(makeTrack({ enemies: [waiting()] }), 1, 1e6);
    const group = level.field.enemies[0]!;
    runUntil(level, () => level.army.distance > 19.8);
    expect(group.z).toBe(55);
    runUntil(level, () => level.army.distance > 21);
    expect(group.z).toBeLessThan(55);
  });

  it('set off at the same moment at any frame rate', () => {
    const at = (dt: number) => {
      const level = makeLevel(makeTrack({ enemies: [{ ...waiting(), wake: 34.987 }] }), 1, 1e6);
      for (let t = 0; t < 3.5 - dt / 2; t += dt) stepLevel(level, dt, 0);
      return level.field.enemies[0]!.z;
    };
    // The army is at 21 after 3.5 s; the group has walked since it was 34.987 away.
    const expected = 55 - 12 * ((21 - (55 - 34.987)) / 6);
    expect(at(1 / 20)).toBeCloseTo(expected, 6);
    expect(at(1 / 60)).toBeCloseTo(expected, 6);
    expect(at(1 / 144)).toBeCloseTo(expected, 6);
  });

  it('keep the whole horde on the bridge when they close in on an army at its edge', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 60, count: 400, speed: 1 }] }), 3, 1e6);
    const group = level.field.enemies[0]!;
    runUntil(level, () => level.contacts.length > 0, 3.4);
    expect(level.army.x).toBeCloseTo(3.4);
    expect(group.x).toBeGreaterThan(1);
    expect(group.x + 2.2).toBeLessThanOrEqual(3.5);
  });
});

describe('LevelRun: fixed logic step (#113)', () => {
  const enemies: EnemyGroupInit[] = [{ z: 50, count: 200, speed: 12, x: 2 }];
  /** Frame lengths that fit no whole number of steps. */
  const uneven = [1 / 61, 1 / 250, 1 / 47, 1 / 300, 1 / 144, 1 / 1000];

  it('keeps what is left of a frame for the next one', () => {
    const level = makeLevel(makeTrack(), 1);
    stepLevel(level, LOGIC_STEP * 0.6, 0);
    expect(level.army.distance).toBe(0);
    stepLevel(level, LOGIC_STEP * 0.6, 0);
    expect(level.army.distance).toBeCloseTo(CONFIG.speed * LOGIC_STEP);
    expect(level.rest).toBeCloseTo(LOGIC_STEP * 0.2);
    expect(makeLevel(makeTrack(), 1).rest).toBe(0); // a new level starts without any
  });

  it('reports events once, also when the next frame has no step', () => {
    const track = makeTrack({ gatePair: { distance: 1, left: { op: 'add', value: 1 }, right: { op: 'add', value: 2 } } });
    const level = makeLevel(track, 1);
    let seen = 0;
    for (let f = 0; f < 1000; f++) {
      stepLevel(level, LOGIC_STEP * 0.3, 1);
      seen += level.gateEvents.length;
    }
    expect(seen).toBe(1);
  });

  it('steers with inertia along the same path at any frame rate', () => {
    const path = (frame: (f: number) => number) => {
      const level = makeLevel(makeTrack(), 1);
      const steering: SteeringState = { x: 0, targetX: 2 };
      const xs: number[] = [];
      for (let f = 0; xs.length < 60; f++) {
        stepLevel(level, frame(f), (dt) => {
          stepSteering(steering, dt, { halfWidth: 3, responsiveness: STEER_RESPONSIVENESS });
          xs.push(steering.x);
          return steering.x;
        });
      }
      return xs.slice(0, 60);
    };
    const even = path(() => 1 / 60);
    expect(even[59]).toBeGreaterThan(1.9);
    expect(path((f) => uneven[f % uneven.length]!)).toEqual(even);
    expect(path(() => 1 / 30)).toEqual(even);
  });

  it('shows everything moving evenly with the clock, one step behind it', () => {
    for (const frames of [[1 / 60], [1 / 240], [1 / 144], uneven]) {
      const level = makeLevel(makeTrack({ enemies }), 1, 1e6);
      const group = level.shown.enemies[0]!;
      let time = 0;
      for (let f = 0; time < 2; f++) {
        const dt = frames[f % frames.length]!;
        time += dt;
        stepLevel(level, dt, 0);
        const shownTime = Math.max(0, time - LOGIC_STEP);
        expect(level.shown.army.distance).toBeCloseTo(6 * shownTime, 4);
        expect(group.z - groupHalfLength(group.count, CONFIG.spacing)).toBeCloseTo(
          50 - groupHalfLength(200, CONFIG.spacing) - 12 * shownTime,
          4,
        );
      }
      expect(group.x).toBeLessThan(2); // closing in sideways, evenly as well
    }
  });

  it('a pause changes nothing, and the picture stands still once the level is decided', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 20, count: 30, speed: 12 }] }), 5);
    for (let f = 0; f < 20; f++) stepLevel(level, 1 / 61, 0);
    const paused = structuredClone({ shown: level.shown, army: level.army, rest: level.rest });
    stepLevel(level, 0, 0);
    expect({ shown: level.shown, army: level.army, rest: level.rest }).toEqual(paused);

    runUntil(level, () => level.outcome !== null);
    for (const dt of uneven) {
      stepLevel(level, LOGIC_STEP + dt, 3);
      expect(level.shown.army).toEqual(level.army);
    }
  });
});

describe('LevelRun: shooting gates (#23)', () => {
  const gatePair: GatePair = {
    distance: 45,
    left: { op: 'add', value: 1 },
    right: { op: 'shoot', value: -30, max: 400 },
  };
  const play = (frame: (f: number) => number, x: (distance: number) => number, pair = gatePair) => {
    const track = makeTrack({ gatePair: pair, enemies: [{ z: 70, count: 5000, speed: 0 }] });
    const level = makeLevel(track, 20, 1e6);
    let gateHits = 0;
    let passed = 0;
    for (let f = 0; level.army.distance < 46; f++) {
      stepLevel(level, frame(f), () => x(level.army.distance));
      for (const h of level.hits) if (h.target.kind === 'gate') gateHits += h.shots;
      passed += level.gateEvents.length;
    }
    expect(passed).toBe(1);
    return { count: level.army.count, gateHits, value: level.gates.shooting[0]!.gate.value };
  };

  it('every hit on the way counts, the value at the gate line is applied', () => {
    const { count, gateHits, value } = play(() => DT, () => 1);
    // 20 pistols over 30 units at 6 units/s: about 100 shots.
    expect(gateHits).toBeGreaterThan(95);
    expect(gateHits).toBeLessThanOrEqual(100);
    expect(value).toBe(-30 + gateHits);
    expect(count).toBe(20 + value);
  });

  it('does not rise past its maximum', () => {
    const pair: GatePair = { ...gatePair, right: { op: 'shoot', value: -30, max: 25 } };
    expect(play(() => DT, () => 1, pair)).toEqual({ count: 45, gateHits: 55, value: 25 });
  });

  it('stays as it is while the army runs on the other side', () => {
    expect(play(() => DT, () => -1)).toEqual({ count: 21, gateHits: 0, value: -30 });
  });

  it('takes the same hits at any frame rate, also when the army changes sides', () => {
    const uneven = [1 / 61, 1 / 250, 1 / 47, 1 / 300, 1 / 144, 1 / 1000];
    const x = (distance: number) => (distance > 25 && distance < 31.3 ? -1 : 1);
    const expected = play(() => DT, x);
    expect(expected.gateHits).toBeGreaterThan(50);
    expect(expected.gateHits).toBeLessThan(95);
    for (const frame of [() => 1 / 20, () => 1 / 30, () => 1 / 120, () => 1 / 144, (f: number) => uneven[f % uneven.length]!]) {
      expect(play(frame, x)).toEqual(expected);
    }
  });
});

describe('LevelRun: obstacles (#31)', () => {
  const obstacles: Obstacle[] = [
    { kind: 'saw', z: 20, x: 1.5, phase: 0.2, ...OBSTACLE_DEFAULTS.saw },
    { kind: 'hammer', z: 30, x: 1.5, phase: 0.4, ...OBSTACLE_DEFAULTS.hammer },
    { kind: 'roller', z: 40, x: 1.5, phase: 0, ...OBSTACLE_DEFAULTS.roller },
  ];
  const play = (frame: (f: number) => number) => {
    const level = makeLevel(makeTrack({ obstacles }), 200, 1e6);
    const lost = [0, 0, 0];
    for (let f = 0; level.army.distance < 55; f++) {
      stepLevel(level, frame(f), 0);
      expect(new Set(level.obstacleHits.map((e) => e.index)).size).toBe(level.obstacleHits.length);
      for (const e of level.obstacleHits) lost[e.index]! += e.lost;
    }
    expect(level.army.count).toBe(200 - lost[0]! - lost[1]! - lost[2]!);
    return lost;
  };

  it('take the same soldiers at any frame rate and report them once per frame', () => {
    const uneven = [1 / 61, 1 / 250, 1 / 47, 1 / 300, 1 / 144, 1 / 1000];
    const expected = play(() => DT);
    expect(expected.every((n) => n > 0)).toBe(true);
    for (const frame of [() => 1 / 20, () => 1 / 30, () => 1 / 120, () => 1 / 144, (f: number) => uneven[f % uneven.length]!]) {
      expect(play(frame)).toEqual(expected);
    }
  });

  it('are shown where the logic had them, one step behind the clock', () => {
    const level = makeLevel(makeTrack({ obstacles }), 1, 1e6);
    let time = 0;
    for (const dt of [1 / 60, 1 / 144, 1 / 500, 1 / 47]) {
      time += dt;
      stepLevel(level, dt, 0);
      expect(level.shown.time).toBeCloseTo(Math.max(0, time - LOGIC_STEP), 9);
    }
    const before = obstacleRect(obstacles[0]!, level.shown.time);
    stepLevel(level, 0, 0);
    expect(obstacleRect(obstacles[0]!, level.shown.time)).toEqual(before);
  });

  it('cost the level if nobody is left', () => {
    const wall: Obstacle = { kind: 'abyss', z: 20, x: 0, phase: 0, ...OBSTACLE_DEFAULTS.abyss, width: 7 };
    const lost = makeLevel(makeTrack({ obstacles: [wall] }), 20, 1e6);
    runUntil(lost, () => lost.outcome !== null);
    expect(lost.outcome).toBe('defeat');
  });

  it('let shots pass to the next target', () => {
    const target = { enemies: [{ z: 30, count: 500, speed: 0 }] };
    const shots = [makeTrack(target), makeTrack({ ...target, obstacles })].map((track) => {
      const level = makeLevel(track, 20, 1e6);
      runUntil(level, () => level.army.distance > 10);
      return level.field.enemies[0]!.count;
    });
    expect(shots[0]).toBeLessThan(500);
    expect(shots[1]).toBe(shots[0]);
  });
});

describe('LevelRun: weapon gates (#26)', () => {
  const track = makeTrack({
    gatePair: { distance: 10, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'weapon', weapon: 'machineGun' } },
    crates: [{ z: 40, x: 0, width: 1.6, hp: 10_000, content: { kind: 'soldiers', amount: 1 } }],
  });

  it('switch the weapon on the chosen side and keep the army size', () => {
    for (const [x, weapon] of [[-1, 'rocket'], [1, 'machineGun']] as const) {
      const level = makeLevel(track, 12);
      runUntil(level, () => level.army.distance > 10, x);
      expect(level.armament.weapon).toBe(weapon);
      expect(level.army.count).toBe(12);
      expect(level.gateEvents.some((e) => e.type === 'gate' && e.gate.op === 'weapon')).toBe(true);
    }
  });

  it('the new weapon shoots from then on', () => {
    const level = makeLevel(track, 10);
    runUntil(level, () => level.army.distance > 30, 1);
    // Machine gun from the gate on: 30 shots of 2 per second.
    const before = level.field.crates[0]!.hp;
    runUntil(level, () => level.army.distance > 36, 1);
    expect(before - level.field.crates[0]!.hp).toBe(2 * 30 * 1);
  });
});

describe('LevelRun: upgrades (#36)', () => {
  const crate = (z: number, content: Crate['content'], hp = 5): Crate => ({ z, x: 0, width: 1.6, hp, content });
  const seconds = (level: LevelRun, done: () => boolean) => {
    runUntil(level, done);
    return level.steps * LOGIC_STEP;
  };

  it('shoot faster and hit harder, on the track as in the boss fight', () => {
    const boss = { strike: { kind: 'fixed', amount: 0 } } as const;
    const fightTime = (boost?: WeaponBoost) => {
      const config = { ...DEFAULT_BOSS, hp: 600, ...boss };
      const level = createLevelRun(makeTrack(), 10, 'pistol', config, CONFIG, boost);
      runUntil(level, () => level.outcome !== null);
      return level.fight!.elapsed;
    };
    expect(fightTime()).toBeCloseTo(60, 1);
    expect(fightTime({ damage: 50, fireRate: 0, range: 0 })).toBeCloseTo(40, 1);
    expect(fightTime({ damage: 0, fireRate: 50, range: 0 })).toBeCloseTo(40, 1);
    expect(fightTime({ damage: 50, fireRate: 50, range: 0 })).toBeCloseTo(26.7, 1);

    const crateTime = (damage: number) => {
      const track = makeTrack({ crates: [crate(40, { kind: 'soldiers', amount: 1 }, 30)] });
      const level = createLevelRun(track, 10, 'pistol', DEFAULT_BOSS, CONFIG, { damage, fireRate: 0, range: 0 });
      return seconds(level, () => level.field.crates[0]!.status !== 'standing');
    };
    expect(crateTime(0) - crateTime(50)).toBeCloseTo(1, 1); // 3 s of shooting become 2 s
  });

  it('a weapon crate and a gate with the own weapon raise it, another gate starts at stage 1; the boost stays (#164)', () => {
    const boost = { damage: 20, fireRate: 5, range: 0 };
    const crates = [crate(20, { kind: 'weapon' })];
    const fromCrate = createLevelRun(makeTrack({ crates }), 10, 'rocket', DEFAULT_BOSS, CONFIG, boost);
    runUntil(fromCrate, () => fromCrate.field.crates[0]!.status !== 'standing');
    expect(fromCrate.armament).toMatchObject({ weapon: 'rocket', stage: 2, boost });

    const throughGate = (own: WeaponId) => {
      const mg = { op: 'weapon', weapon: 'machineGun' } as const;
      const level = createLevelRun(makeTrack({ gatePair: { distance: 5, left: mg, right: mg } }), 10, own, DEFAULT_BOSS, CONFIG, boost);
      runUntil(level, () => level.army.distance > 5);
      return level;
    };
    expect(throughGate('rocket').armament).toMatchObject({ weapon: 'machineGun', stage: 1, boost });
    const own = throughGate('machineGun');
    expect(own.armament).toMatchObject({ weapon: 'machineGun', stage: 2, boost });
    expect(own.gateEvents).toMatchObject([{ type: 'gate', stage: 2 }]);
  });
});

describe('LevelRun: tanks (#29, #171)', () => {
  const tankCrate: Crate = { z: 15, x: 0, width: 1.6, hp: 5, content: { kind: 'tank' } };

  it('join from a crate, are no soldiers, and neither a gate nor a fight takes them', () => {
    const track = makeTrack({ crates: [tankCrate], enemies: [{ z: 45, count: 300, speed: 0 }], gatePair: { distance: 20, left: { op: 'div', value: 2 }, right: { op: 'div', value: 2 } } });
    const level = makeLevel(track, 200, 1e6);
    runUntil(level, () => level.army.tanks.length > 0);
    expect(level.army.count).toBe(200);
    runUntil(level, () => level.contacts.length > 0);
    expect(level.army.count).toBeLessThan(100);
    expect(level.army.tanks).toHaveLength(1);
  });

  it('make a clear difference beside few soldiers and beside thousands', () => {
    // A horde that overruns the soldiers alone.
    for (const [soldiers, enemies] of [[50, 260], [8000, 37_000]] as const) {
      const lost = [0, 1].map((tanks) => {
        const level = makeLevel(makeTrack({ enemies: [{ z: 45, count: enemies, speed: 0 }] }), soldiers, 1e6);
        for (let n = 0; n < tanks; n++) addTank(level.army.tanks);
        runUntil(level, () => level.army.distance > 50);
        return soldiers - level.army.count;
      });
      expect(lost[0]).toBe(soldiers);
      expect(lost[1]).toBeLessThan(0.5 * soldiers);
    }
  });

  it('gives the same result at any frame rate', () => {
    const track = makeTrack({ crates: [tankCrate], enemies: [{ z: 40, count: 90, speed: 3 }, { z: 58, count: 60, speed: 3 }] });
    const results = [1 / 30, 1 / 60, 1 / 144].map((dt) => {
      const level = makeLevel(track, 40, 400);
      for (let i = 0; i < 20000 && level.outcome === null; i++) stepLevel(level, dt, 0);
      return { outcome: level.outcome, count: level.army.count, tanks: level.army.tanks };
    });
    expect(results[0]!.outcome).toBe('victory');
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it('tells the shells of a tank from the shots of the soldiers', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 32, count: 900, speed: 0 }] }), 50, 1e6);
    addTank(level.army.tanks);
    const by = new Set<string | undefined>();
    runUntil(level, () => {
      for (const h of level.hits) by.add(h.by);
      return level.army.distance > 16;
    });
    expect(by).toEqual(new Set([undefined, 'tank']));
  });
});

describe('LevelRun: archers (#45)', () => {
  /** Runs past a group of archers at the game's speed; all the arrows took, volley by volley. */
  function pass(army: number, weapon: WeaponId = 'machineGun', boost?: WeaponBoost, enemies: EnemyGroupInit[] = [{ z: 55, count: Math.ceil(army / 10), speed: 0, type: 'archer' }]) {
    const level = createLevelRun(makeTrack({ enemies }), army, weapon, { ...DEFAULT_BOSS, hp: 1e6 }, RUNNER_CONFIG, boost);
    const took: number[] = [];
    let firstShotAt = -1;
    let shotStep = 0;
    while (!level.enteredFinale && level.outcome === null) {
      stepLevel(level, LOGIC_STEP, 0);
      if (level.volleys.length > 0 && firstShotAt < 0) {
        firstShotAt = enemies[0]!.z - level.army.distance;
        shotStep = level.steps;
      }
      for (const { lost } of level.arrowHits) {
        if (took.length === 0) expect((level.steps - shotStep) * LOGIC_STEP).toBeCloseTo(ARROW_FLIGHT, 2);
        took.push(lost);
      }
    }
    return { level, took, firstShotAt };
  }

  const ARMIES = [20, 100, 1000, 5000];
  const ANY_WEAPON = ['pistol', 'mp', 'machineGun', 'rocket'] as const;

  it('shoot one volley the moment the army is in range, at the same share of any army with any weapon (#182)', () => {
    for (const army of ARMIES) {
      for (const weapon of ANY_WEAPON) {
        const { took, firstShotAt } = pass(army, weapon);
        expect(took, `${army} ${weapon}`).toEqual([Math.round(0.04 * army)]);
        // Give or take the way they step up as the first of them fall in that very step.
        expect(Math.abs(firstShotAt - ARCHER_RANGE), `${army} ${weapon}`).toBeLessThan(1);
      }
    }
  });

  it('do not get to shoot at an army with a crate of range (#182)', () => {
    for (const army of ARMIES) {
      for (const weapon of ANY_WEAPON) {
        const { took } = pass(army, weapon, { damage: 0, fireRate: 0, range: CRATE_BOOSTS.range });
        expect(took, `${army} ${weapon}`).toEqual([]);
      }
    }
  });

  it('shoot longer from behind shields', () => {
    const wall = { z: 50, count: 100, speed: 0, hp: 100 };
    const behind = { z: 55, count: 100, speed: 0, type: 'archer' } as const;
    expect(pass(1000, 'machineGun', undefined, [wall, behind]).took.length).toBeGreaterThan(1);
  });

  it('never take the last soldier or a tank', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 55, count: 500, speed: 0, type: 'archer' }] }), 3);
    addTank(level.army.tanks);
    runUntil(level, () => level.contacts.length > 0);
    expect(level.army.tanks).toHaveLength(1);
    expect(level.contacts[0]!.lost).toBe(1); // arrows took the others, the fight the last one
  });

  it('leave the army alone in the boss fight', () => {
    const level = makeLevel(makeTrack({ enemies: [{ z: 75, count: 50, speed: 0, type: 'archer' }] }), 100, 1e6, 'pistol', { strikeInterval: 100 });
    runUntil(level, () => level.fight !== null);
    for (let f = 0; f < 60; f++) stepLevel(level, DT, 0); // what was in the air lands
    const { count } = level.army;
    for (let f = 0; f < 300; f++) stepLevel(level, DT, 0);
    expect(level.army.count).toBe(count);
  });
});
