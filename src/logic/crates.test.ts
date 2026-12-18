import { describe, expect, it } from 'vitest';
import {
  applyCrateContent,
  bounceLoss,
  contactCrate,
  crateLabel,
  crateRect,
  createCrateState,
  hitCrate,
  touchesCrate,
  type Crate,
  type CrateArmy,
  type CrateState,
} from './crates.ts';

const mgCrate = (hp = 150): Crate => ({
  z: 40,
  x: 0,
  width: 2,
  hp,
  content: { kind: 'weapon', weapon: 'machineGun' },
});
const bonusCrate = (hp = 150, amount = 10): Crate => ({
  z: 40,
  x: 0,
  width: 2,
  hp,
  content: { kind: 'soldiers', amount },
});
const army = (count: number): CrateArmy => ({ count, weapon: 'pistol' });

/** Fires `shots` hits of `damage` each, threading crate and army through. */
function shoot(state: CrateState, a: CrateArmy, shots: number, damage = 1) {
  let s = state;
  let ar = a;
  let bursts = 0;
  for (let i = 0; i < shots; i++) {
    const r = hitCrate(s, damage, ar);
    s = r.state;
    ar = r.army;
    if (r.burst) bursts++;
  }
  return { state: s, army: ar, bursts };
}

describe('createCrateState', () => {
  it('keeps position, HP and content', () => {
    const s = createCrateState(mgCrate());
    expect(s.hp).toBe(150);
    expect(s.status).toBe('standing');
    expect(s.crate.z).toBe(40);
    expect(s.crate.content).toEqual({ kind: 'weapon', weapon: 'machineGun' });
  });

  it('rejects non-positive or fractional HP', () => {
    expect(() => createCrateState(mgCrate(0))).toThrow(RangeError);
    expect(() => createCrateState(mgCrate(-5))).toThrow(RangeError);
    expect(() => createCrateState(mgCrate(1.5))).toThrow(RangeError);
  });

  it('rejects a negative soldier bonus', () => {
    expect(() => createCrateState(bonusCrate(150, -1))).toThrow(RangeError);
  });
});

describe('hitCrate', () => {
  it('each hit takes HP off', () => {
    const r = hitCrate(createCrateState(mgCrate()), 1, army(20));
    expect(r.state.hp).toBe(149);
    expect(r.state.status).toBe('standing');
    expect(r.burst).toBe(false);
    expect(r.army).toEqual(army(20));
  });

  it('accepts fractional damage (per-frame DPS share)', () => {
    const r = hitCrate(createCrateState(mgCrate()), 2.5, army(20));
    expect(r.state.hp).toBe(147.5);
    expect(crateLabel(r.state)).toBe('148');
  });

  it('150 HP crate bursts after exactly 150 pistol hits and hands out the machine gun', () => {
    const before = shoot(createCrateState(mgCrate()), army(20), 149);
    expect(before.state.status).toBe('standing');
    expect(before.army.weapon).toBe('pistol');

    const r = hitCrate(before.state, 1, before.army);
    expect(r.burst).toBe(true);
    expect(r.state.hp).toBe(0);
    expect(r.state.status).toBe('burst');
    expect(r.army).toEqual({ count: 20, weapon: 'machineGun' });
  });

  it('overkill clamps HP at 0', () => {
    const r = hitCrate(createCrateState(mgCrate(10)), 25, army(5));
    expect(r.state.hp).toBe(0);
    expect(r.burst).toBe(true);
  });

  it('soldier bonus crate adds +N on burst', () => {
    const r = shoot(createCrateState(bonusCrate(30, 15)), army(12), 30);
    expect(r.army.count).toBe(27);
    expect(r.state.status).toBe('burst');
  });

  it('content is applied only once, later hits do nothing', () => {
    const r = shoot(createCrateState(bonusCrate(10, 5)), army(10), 50);
    expect(r.bursts).toBe(1);
    expect(r.army.count).toBe(15);
  });

  it('zero damage changes nothing', () => {
    const s = createCrateState(mgCrate());
    expect(hitCrate(s, 0, army(1)).state).toBe(s);
  });

  it('rejects negative or non-finite damage', () => {
    const s = createCrateState(mgCrate());
    expect(() => hitCrate(s, -1, army(1))).toThrow(RangeError);
    expect(() => hitCrate(s, Number.NaN, army(1))).toThrow(RangeError);
    expect(() => hitCrate(s, Infinity, army(1))).toThrow(RangeError);
  });
});

describe('applyCrateContent', () => {
  it('weapon content switches the weapon, keeps the count', () => {
    expect(applyCrateContent(army(7), { kind: 'weapon', weapon: 'machineGun' })).toEqual({
      count: 7,
      weapon: 'machineGun',
    });
  });

  it('soldier content adds soldiers, keeps the weapon', () => {
    expect(applyCrateContent(army(7), { kind: 'soldiers', amount: 8 })).toEqual({
      count: 15,
      weapon: 'pistol',
    });
  });
});

describe('contactCrate – bounce', () => {
  it('150 HP crate reached with 47 HP left: army loses 4', () => {
    const shot = shoot(createCrateState(mgCrate()), army(30), 103);
    expect(shot.state.hp).toBe(47);

    const r = contactCrate(shot.state, shot.army);
    expect(r.lost).toBe(4);
    expect(r.army).toEqual({ count: 26, weapon: 'pistol' });
    expect(r.state.status).toBe('bounced');
    expect(r.defeated).toBe(false);
  });

  it('150 HP crate destroyed: contact costs nothing', () => {
    const shot = shoot(createCrateState(mgCrate()), army(30), 150);
    const r = contactCrate(shot.state, shot.army);
    expect(r.lost).toBe(0);
    expect(r.army).toEqual({ count: 30, weapon: 'machineGun' });
    expect(r.state.status).toBe('burst');
  });

  it('untouched 150 HP crate costs 15', () => {
    const r = contactCrate(createCrateState(mgCrate()), army(20));
    expect(r.lost).toBe(15);
    expect(r.army.count).toBe(5);
  });

  it('rounds down like the ÷ gate', () => {
    expect(bounceLoss(9)).toBe(0);
    expect(bounceLoss(10)).toBe(1);
    expect(bounceLoss(19)).toBe(1);
    expect(bounceLoss(47)).toBe(4);
    expect(bounceLoss(47.5)).toBe(4);
    expect(bounceLoss(150)).toBe(15);
  });

  it('less than 10 HP left: bounce is free but crate is still gone', () => {
    const shot = shoot(createCrateState(mgCrate(15)), army(3), 7);
    const r = contactCrate(shot.state, shot.army);
    expect(r.lost).toBe(0);
    expect(r.state.status).toBe('bounced');
    expect(r.army.weapon).toBe('pistol');
  });

  it('crate is gone after bouncing: no second loss, no more hits', () => {
    const first = contactCrate(createCrateState(mgCrate()), army(40));
    const second = contactCrate(first.state, first.army);
    expect(second.lost).toBe(0);
    expect(second.army.count).toBe(25);

    const hit = hitCrate(first.state, 200, first.army);
    expect(hit.burst).toBe(false);
    expect(hit.army.weapon).toBe('pistol');
  });

  it('bounce down to exactly 0 → defeat', () => {
    const r = contactCrate(createCrateState(mgCrate()), army(15));
    expect(r.army.count).toBe(0);
    expect(r.defeated).toBe(true);
  });

  it('loss never goes below 0 → defeat', () => {
    const r = contactCrate(createCrateState(mgCrate()), army(4));
    expect(r.lost).toBe(4);
    expect(r.army.count).toBe(0);
    expect(r.defeated).toBe(true);
  });

  it('one soldier left after the bounce is not a defeat', () => {
    const r = contactCrate(createCrateState(mgCrate()), army(16));
    expect(r.army.count).toBe(1);
    expect(r.defeated).toBe(false);
  });
});

describe('crate collision', () => {
  it('the army touches a standing crate in its lane', () => {
    const state = createCrateState(mgCrate()); // x 0, z 40, width 2
    expect(touchesCrate(state, { x: 0, distance: 38.5 }, 1)).toBe(true);
    expect(touchesCrate(state, { x: 0, distance: 38 }, 1)).toBe(false);
    expect(touchesCrate(state, { x: 2, distance: 40 }, 1)).toBe(false);
    expect(crateRect(state.crate)).toEqual({ x: 0, distance: 40, width: 2, depth: 2 });
  });

  it('a crate that is gone is not touched', () => {
    const army: CrateArmy = { count: 10, weapon: 'pistol' };
    const gone = contactCrate(createCrateState(mgCrate()), army).state;
    expect(touchesCrate(gone, { x: 0, distance: 40 }, 1)).toBe(false);
  });
});
