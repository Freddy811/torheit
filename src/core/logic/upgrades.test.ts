import { describe, expect, it } from 'vitest';
import { UPGRADES, UPGRADE_IDS, buyStep, canBuy, upgradeEffects, upgradePrice, upgradeStep } from './upgrades.ts';
import { NO_BOOST, STARTING_WEAPON } from './weapons.ts';

describe('the upgrade table', () => {
  it('has the five upgrades of the GDD with their maximum', () => {
    expect(UPGRADE_IDS.map((id) => [id, UPGRADES[id].maxStep])).toEqual([
      ['startArmy', 20],
      ['fireRate', 20],
      ['damage', 10],
      ['coinBonus', 10],
      ['startWeapon', 4],
    ]);
  });

  it('starts at the decided prices', () => {
    expect(UPGRADE_IDS.map((id) => upgradePrice({}, id))).toEqual([1000, 1000, 300, 300, 2000]);
  });
});

describe('upgradePrice', () => {
  it('grows by 30 % per step, rounded to 10', () => {
    expect([0, 1, 2, 3, 4].map((n) => upgradePrice({ startArmy: n }, 'startArmy'))).toEqual([1000, 1300, 1690, 2200, 2860]);
    expect([0, 1, 2, 3, 4].map((n) => upgradePrice({ damage: n }, 'damage'))).toEqual([300, 390, 510, 660, 860]);
  });

  it('doubles per step for the start weapon (#154)', () => {
    expect([0, 1, 2, 3].map((n) => upgradePrice({ startWeapon: n }, 'startWeapon'))).toEqual([2000, 4000, 8000, 16000]);
  });

  it('is null at the maximum', () => {
    for (const id of UPGRADE_IDS) {
      const { maxStep } = UPGRADES[id];
      expect(upgradePrice({ [id]: maxStep - 1 }, id)).toBeGreaterThan(0);
      expect(upgradePrice({ [id]: maxStep }, id)).toBeNull();
    }
  });
});

describe('buyStep', () => {
  it('takes the price and adds one step', () => {
    expect(buyStep(1000, { damage: 2 }, 'startArmy')).toEqual({ coins: 0, upgrades: { damage: 2, startArmy: 1 } });
    expect(buyStep(500, { damage: 1 }, 'damage')).toEqual({ coins: 110, upgrades: { damage: 2 } });
  });

  it('needs enough coins', () => {
    expect(canBuy(299, {}, 'damage')).toBe(false);
    expect(buyStep(299, {}, 'damage')).toBeNull();
    expect(canBuy(300, {}, 'damage')).toBe(true);
  });

  it('stops at the maximum', () => {
    expect(canBuy(1e9, { startWeapon: 4 }, 'startWeapon')).toBe(false);
    expect(buyStep(1e9, { startWeapon: 4 }, 'startWeapon')).toBeNull();
    expect(buyStep(1e9, { startWeapon: 99 }, 'startWeapon')).toBeNull();
  });

  it('leaves the given steps alone and keeps unknown ids', () => {
    const steps = { skins: 3 };
    expect(buyStep(300, steps, 'coinBonus')!.upgrades).toEqual({ skins: 3, coinBonus: 1 });
    expect(steps).toEqual({ skins: 3 });
  });
});

describe('upgradeEffects', () => {
  it('does nothing without upgrades', () => {
    expect(upgradeEffects({})).toEqual({ extraSoldiers: 0, startWeapon: STARTING_WEAPON, boost: NO_BOOST, coinBonus: 0 });
  });

  it('adds up the steps', () => {
    expect(upgradeEffects({ startArmy: 3, fireRate: 2, damage: 4, coinBonus: 5, startWeapon: 1 })).toEqual({
      extraSoldiers: 3,
      startWeapon: 'shotgun',
      boost: { damage: 40, fireRate: 10, range: 0 },
      coinBonus: 50,
    });
    expect([2, 3, 4].map((startWeapon) => upgradeEffects({ startWeapon }).startWeapon)).toEqual(['machineGun', 'rocket', 'laser']);
  });

  it('ignores unknown ids and counts a step above the maximum as the maximum', () => {
    expect(upgradeEffects({ skins: 3 })).toEqual(upgradeEffects({}));
    const most = { startArmy: 20, fireRate: 20, damage: 10, coinBonus: 10, startWeapon: 4 };
    expect(upgradeEffects({ startArmy: 1e9, fireRate: 21, damage: 11, coinBonus: 500, startWeapon: 5 })).toEqual(upgradeEffects(most));
    expect(upgradeStep({ damage: -1 }, 'damage')).toBe(0);
    expect(upgradeStep({ damage: NaN }, 'damage')).toBe(0);
  });
});
