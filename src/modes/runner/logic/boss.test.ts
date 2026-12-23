import { describe, expect, it } from 'vitest';
import { createArmy } from '../../../core/logic/army.ts';
import {
  BOSS_LASTS,
  DEFAULT_BOSS,
  createBoss,
  createFinale,
  startFinale,
  stepFinale,
  strikeLosses,
  type BossConfig,
  type Finale,
  type FinaleEvent,
} from './boss.ts';
import { addTank } from '../../../core/logic/tanks.ts';
import { createTrackRun, finaleStart, trackLength, updateTrackRun, type Track } from './track.ts';
import { WEAPONS, createArmament, damagePerSecond, type WeaponId } from '../../../core/logic/weapons.ts';

const DT = 1 / 60;
const NO_STRIKE = { kind: 'fixed', amount: 0 } as const;

function finale(count: number, config: Partial<BossConfig>, weapon: WeaponId = 'pistol'): Finale {
  const boss = createBoss({ ...DEFAULT_BOSS, ...config }, 120);
  return createFinale(createArmy(count, 100), createArmament(weapon), boss);
}

/** Steps with a fixed dt until the fight ends (or `maxSeconds` pass); returns all events. */
function runToEnd(f: Finale, dt = DT, maxSeconds = 600): FinaleEvent[] {
  const events: FinaleEvent[] = [];
  for (let t = 0; t < maxSeconds && f.status === 'fighting'; t += dt) events.push(...stepFinale(f, dt));
  return events;
}

function ofType<T extends FinaleEvent['type']>(events: FinaleEvent[], type: T): Extract<FinaleEvent, { type: T }>[] {
  return events.filter((e): e is Extract<FinaleEvent, { type: T }> => e.type === type);
}

describe('boss config', () => {
  it('creates a boss with full HP', () => {
    const boss = createBoss(DEFAULT_BOSS, 50, 1);
    expect(boss).toMatchObject({ hp: 500, maxHp: 500, z: 50, x: 1, config: DEFAULT_BOSS });
  });

  it('rejects invalid values', () => {
    expect(() => createBoss({ ...DEFAULT_BOSS, hp: 0 }, 0)).toThrow(RangeError);
    expect(() => createBoss({ ...DEFAULT_BOSS, hp: Infinity }, 0)).toThrow(RangeError);
    expect(() => createBoss({ ...DEFAULT_BOSS, strikeInterval: 0 }, 0)).toThrow(RangeError);
    expect(() => createBoss({ ...DEFAULT_BOSS, strike: { kind: 'fraction', fraction: 1.5 } }, 0)).toThrow(RangeError);
    expect(() => createBoss({ ...DEFAULT_BOSS, strike: { kind: 'fixed', amount: -1 } }, 0)).toThrow(RangeError);
    expect(() => createBoss({ ...DEFAULT_BOSS, strike: { kind: 'fixed', amount: 1.5 } }, 0)).toThrow(RangeError);
  });
});

describe('strikeLosses', () => {
  it('kills a share of the army, rounded up, at least one', () => {
    const quarter = { kind: 'fraction', fraction: 0.25 } as const;
    expect(strikeLosses(quarter, 100)).toBe(25);
    expect(strikeLosses(quarter, 10)).toBe(3);
    expect(strikeLosses(quarter, 1)).toBe(1);
    expect(strikeLosses({ kind: 'fraction', fraction: 0.3 }, 10)).toBe(3);
    expect(strikeLosses({ kind: 'fraction', fraction: 0 }, 10)).toBe(0);
    expect(strikeLosses({ kind: 'fraction', fraction: 1 }, 10)).toBe(10);
  });

  it('kills at least `atLeast`, so weak strikes end the fight of a small army (#146)', () => {
    const weak = { kind: 'fraction', fraction: 0.1, atLeast: 50 } as const;
    expect(strikeLosses(weak, 1000)).toBe(100);
    expect(strikeLosses(weak, 300)).toBe(50);
    expect(strikeLosses(weak, 20)).toBe(20);
    expect(() => createBoss({ ...DEFAULT_BOSS, strike: { ...weak, atLeast: 0.5 } }, 0)).toThrow(RangeError);
  });

  it('kills a fixed number, never more than are left', () => {
    expect(strikeLosses({ kind: 'fixed', amount: 5 }, 20)).toBe(5);
    expect(strikeLosses({ kind: 'fixed', amount: 5 }, 3)).toBe(3);
    expect(strikeLosses({ kind: 'fixed', amount: 5 }, 0)).toBe(0);
  });
});

describe('stepFinale: damage', () => {
  it('deals soldiers × damage × fire rate per second', () => {
    const f = finale(10, { hp: 1000, strike: NO_STRIKE });
    for (let i = 0; i < 600; i++) stepFinale(f, DT);
    expect(f.boss.hp).toBeCloseTo(1000 - 10 * damagePerSecond(10, WEAPONS.pistol), 6);
    expect(f.elapsed).toBeCloseTo(10, 9);
  });

  it('uses the current weapon', () => {
    const f = finale(10, { hp: 1000, strike: NO_STRIKE }, 'machineGun');
    stepFinale(f, 1);
    expect(f.boss.hp).toBe(1000 - 60);
  });

  it('reports the shots as hit events on the boss', () => {
    const f = finale(3, { hp: 100, strike: NO_STRIKE });
    const events = stepFinale(f, 1);
    expect(events).toEqual([
      {
        type: 'hit',
        bossHp: 97,
        hit: { target: { kind: 'boss' }, z: 120, x: 0, shots: 3, damage: 3, killed: 0, destroyed: false },
      },
    ]);
  });

  it('carries fractions of a shot between steps', () => {
    const f = finale(1, { hp: 100, strike: NO_STRIKE });
    expect(stepFinale(f, 0.5)).toEqual([]);
    expect(ofType(stepFinale(f, 0.5), 'hit')[0]!.hit.shots).toBe(1);
  });

  it('does not depend on the frame rate', () => {
    const a = finale(37, { hp: 225 });
    const b = finale(37, { hp: 225 });
    runToEnd(a, 1 / 30);
    runToEnd(b, 1 / 144);
    expect(a.result).toMatchObject({ type: 'victory', survivors: 14 });
    expect(b.result).toMatchObject({ type: 'victory', survivors: 14 });
  });

  it('stops the army where it stands', () => {
    const f = finale(10, { hp: 1000 });
    stepFinale(f, 1.5);
    expect(f.army.distance).toBe(100);
  });
});

describe('stepFinale: strikes', () => {
  it('strikes every interval, first one interval after the start', () => {
    const f = finale(100, { hp: 1e6, strikeInterval: 2, strike: { kind: 'fixed', amount: 10 } });
    expect(ofType(stepFinale(f, 1.99), 'strike')).toEqual([]);
    expect(ofType(stepFinale(f, 0.01), 'strike')).toEqual([{ type: 'strike', killed: 10, remaining: 90 }]);
    expect(ofType(stepFinale(f, 2), 'strike')).toEqual([{ type: 'strike', killed: 10, remaining: 80 }]);
    expect(f.army.count).toBe(80);
  });

  it('splits a long step at each strike', () => {
    const f = finale(100, { hp: 1e6, strikeInterval: 1, strike: { kind: 'fraction', fraction: 0.5 } });
    const events = stepFinale(f, 2.5);
    expect(events.map((e) => e.type)).toEqual(['hit', 'strike', 'hit', 'strike', 'hit']);
    // 1 s at 100 soldiers, 1 s at 50, 0.5 s at 25 (pistol: 1 shot/s).
    expect(f.boss.hp).toBe(1e6 - 100 - 50 - 12);
    expect(f.army.count).toBe(25);
  });
});

describe('stepFinale: victory and defeat', () => {
  it('reports victory with the rest army when boss HP reaches 0', () => {
    // 20 soldiers × 1 shot/s = 40 damage by the strike at 2 s, 15 soldiers finish the last 20 HP.
    const f = finale(20, { hp: 60, strikeInterval: 2, strike: { kind: 'fixed', amount: 5 } });
    const events = runToEnd(f, 0.5);
    const victory = ofType(events, 'victory');
    expect(victory).toHaveLength(1);
    expect(victory[0]).toMatchObject({ survivors: 15, startCount: 20 });
    expect(f.status).toBe('victory');
    expect(f.result).toBe(victory[0]);
    expect(f.boss.hp).toBe(0);
    expect(ofType(events, 'hit').at(-1)!.hit.destroyed).toBe(true);
  });

  it('reports defeat when the army reaches 0', () => {
    const f = finale(10, { hp: 10_000, strikeInterval: 1, strike: { kind: 'fraction', fraction: 0.5 } });
    const events = runToEnd(f);
    const defeat = ofType(events, 'defeat');
    expect(defeat).toHaveLength(1);
    expect(defeat[0]!.bossHp).toBeGreaterThan(0);
    expect(f.status).toBe('defeat');
    expect(f.army.count).toBe(0);
  });

  it('reports the end once, then does nothing', () => {
    const f = finale(1, { hp: 1, strike: NO_STRIKE });
    expect(ofType(stepFinale(f, BOSS_LASTS), 'victory')).toHaveLength(1);
    const hp = f.boss.hp;
    expect(stepFinale(f, 1)).toEqual([]);
    expect(f.boss.hp).toBe(hp);
    expect(f.elapsed).toBe(BOSS_LASTS);
  });

  it('ends at once for an army of 0, even with dt = 0', () => {
    const f = finale(0, { hp: 100 });
    expect(stepFinale(f, 0)).toEqual([{ type: 'defeat', bossHp: 100, elapsed: 0 }]);
  });

  it('rejects a negative dt', () => {
    expect(() => stepFinale(finale(1, {}), -0.1)).toThrow(RangeError);
  });
});

describe('stepFinale: close cases', () => {
  it('the boss falls at the very moment it would strike: victory, no strike', () => {
    // 10 soldiers × 1 shot/s = 10 dps; 40 HP last exactly 4 s = the strike interval.
    const f = finale(10, { hp: 40, strikeInterval: 4, strike: { kind: 'fraction', fraction: 1 } });
    const events = stepFinale(f, 4);
    expect(ofType(events, 'strike')).toEqual([]);
    expect(f.result).toMatchObject({ type: 'victory', survivors: 10 });
  });

  it('one HP more and the strike wipes the army out first: defeat', () => {
    const f = finale(10, { hp: 41, strikeInterval: 4, strike: { kind: 'fraction', fraction: 1 } });
    const events = runToEnd(f);
    expect(ofType(events, 'strike')).toEqual([{ type: 'strike', killed: 10, remaining: 0 }]);
    expect(f.result).toMatchObject({ type: 'defeat', bossHp: 1 });
    expect(f.result!.elapsed).toBeCloseTo(4, 9);
  });

  // 2 soldiers, each strike kills 1 every 2 s: 4 shots until the first strike, 2 until the second.
  it('the last soldier fires the last shot just before the last strike: victory with 1 survivor', () => {
    const f = finale(2, { hp: 6, strikeInterval: 2, strike: { kind: 'fixed', amount: 1 } });
    const events = runToEnd(f);
    expect(ofType(events, 'strike')).toEqual([{ type: 'strike', killed: 1, remaining: 1 }]);
    expect(f.result).toMatchObject({ type: 'victory', survivors: 1 });
    expect(f.result!.elapsed).toBeCloseTo(4, 9);
  });

  it('the boss keeps 1 HP when the last soldier falls: defeat', () => {
    const f = finale(2, { hp: 7, strikeInterval: 2, strike: { kind: 'fixed', amount: 1 } });
    runToEnd(f);
    expect(f.result).toMatchObject({ type: 'defeat', bossHp: 1 });
    expect(f.result!.elapsed).toBeCloseTo(4, 9);
  });

  it('overkill does not go below 0 HP', () => {
    const f = finale(100, { hp: 3, strike: NO_STRIKE });
    const events = stepFinale(f, BOSS_LASTS);
    const hits = ofType(events, 'hit').map((e) => e.hit);
    expect(hits.at(-1)).toMatchObject({ shots: 1, damage: 1, destroyed: true });
    expect(hits.reduce((sum, h) => sum + h.damage, 0)).toBe(3);
    expect(f.boss.hp).toBe(0);
  });
});

describe('a boss who is hit too hard (#175)', () => {
  it.each([500, 20_000, 1_000_000])('lasts 3 seconds and strikes, whether %i soldiers come', (count) => {
    const f = finale(count, { hp: 1000, strikeInterval: 1.4, strike: { kind: 'fraction', fraction: 0.1 } });
    const events = runToEnd(f);
    expect(f.result!.type).toBe('victory');
    expect(f.result!.elapsed).toBeCloseTo(BOSS_LASTS, 1);
    expect(ofType(events, 'strike')).toHaveLength(2);
  });

  it('loses his HP evenly, and the hits add up to them', () => {
    const f = finale(20_000, { hp: 1000, strike: NO_STRIKE });
    addTank(f.army.tanks);
    const events = runToEnd(f, DT, BOSS_LASTS / 2);
    expect(f.boss.hp / 1000).toBeCloseTo(0.5, 1);
    events.push(...runToEnd(f));
    const hits = ofType(events, 'hit');
    expect(hits.reduce((sum, { hit }) => sum + hit.damage, 0)).toBeCloseTo(1000, 6);
    expect(hits.filter(({ hit }) => hit.destroyed)).toHaveLength(1);
  });

  it('falls no later than without the rule if the fight takes longer anyway', () => {
    // The shells do 100 damage at once, far more than he may lose in that moment: that only counts later.
    const f = finale(400, { hp: 1980, strike: NO_STRIKE });
    addTank(f.army.tanks);
    f.army.tanks[0]!.loaded = 1;
    runToEnd(f);
    expect(f.result!.elapsed).toBeCloseTo(3.95, 1);
  });
});

describe('startFinale on a track run', () => {
  const track: Track = { width: 10, sections: [{ length: 30 }, { length: 30 }], finale: { length: 15 } };

  it('halts the run at the finale zone and places the boss at its end', () => {
    const run = createTrackRun(track, createArmy(12), { speed: 10 });
    let events = updateTrackRun(run, 6.5);
    expect(events.map((e) => e.type)).toContain('finale');
    const f = startFinale(run, createArmament(), { ...DEFAULT_BOSS, hp: 25 });
    expect(f.boss.z).toBe(trackLength(track));
    expect(f.army).toBe(run.army);
    const at = run.army.distance;
    expect(at).toBeGreaterThanOrEqual(finaleStart(track));

    events = updateTrackRun(run, 10);
    expect(events).toEqual([]);
    expect(run.army.distance).toBe(at);
    expect(run.finished).toBe(false);

    runToEnd(f);
    expect(f.result).toMatchObject({ type: 'victory', survivors: 9, startCount: 12 });
  });
});

describe('tanks in the boss fight (#29, #171)', () => {
  const withTanks = (count: number, tanks: number, config: Partial<BossConfig>) => {
    const f = finale(count, config);
    for (let n = 0; n < tanks; n++) addTank(f.army.tanks);
    return f;
  };

  it('do as much damage as a quarter of the soldiers each', () => {
    const f = withTanks(80, 2, { hp: 1e6, strike: NO_STRIKE });
    runToEnd(f, DT, 10);
    expect(1e6 - f.boss.hp).toBeCloseTo(10 * (80 + 2 * 20), -2);
  });

  it('are not hit by strikes, but nobody wins without a soldier', () => {
    const f = withTanks(24, 1, { hp: 1e6, strikeInterval: 1, strike: { kind: 'fixed', amount: 12 } });
    stepFinale(f, 1);
    expect([f.army.count, f.army.tanks.length]).toEqual([12, 1]);
    expect(ofType(runToEnd(f), 'defeat')).toHaveLength(1);
  });
});
