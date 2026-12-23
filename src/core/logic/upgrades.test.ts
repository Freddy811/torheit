import { describe, expect, it } from 'vitest';
import { UPGRADES, UPGRADE_IDS, buyStep, canBuy, exchangeStartWeapon, refundExtraSteps, upgradeEffects, upgradePrice, upgradeStep } from './upgrades.ts';
import { NO_BOOST, STARTING_WEAPON } from './weapons.ts';

describe('the upgrade table', () => {
  it('has the five upgrades of the GDD with their maximum', () => {
    expect(UPGRADE_IDS.map((id) => [id, UPGRADES[id].maxStep])).toEqual([
      ['startArmy', 10],
      ['fireRate', 10],
      ['damage', 10],
      ['coinBonus', 10],
      ['mp', 1],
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
    expect(canBuy(1e9, { mp: 1 }, 'mp')).toBe(false);
    expect(buyStep(1e9, { mp: 1 }, 'mp')).toBeNull();
    expect(buyStep(1e9, { mp: 99 }, 'mp')).toBeNull();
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
    expect(upgradeEffects({ startArmy: 3, fireRate: 2, damage: 4, coinBonus: 5, mp: 1 })).toEqual({
      extraSoldiers: 3,
      startWeapon: 'mp',
      boost: { damage: 40, fireRate: 10, range: 0 },
      coinBonus: 50,
    });
  });

  it('ignores unknown ids and counts a step above the maximum as the maximum', () => {
    expect(upgradeEffects({ skins: 3 })).toEqual(upgradeEffects({}));
    const most = { startArmy: 10, fireRate: 10, damage: 10, coinBonus: 10, mp: 1 };
    expect(upgradeEffects({ startArmy: 1e9, fireRate: 11, damage: 11, coinBonus: 500, mp: 5 })).toEqual(upgradeEffects(most));
    expect(upgradeStep({ damage: -1 }, 'damage')).toBe(0);
    expect(upgradeStep({ damage: NaN }, 'damage')).toBe(0);
  });
});

describe('exchangeStartWeapon (#164)', () => {
  it('gives the submachine gun and the rest of what was paid', () => {
    const coins = [1, 2, 3, 4].map((startWeapon) => exchangeStartWeapon(100, { startWeapon }).coins);
    expect(coins).toEqual([100, 4100, 12100, 28100]);
    expect(exchangeStartWeapon(5, { damage: 3, startWeapon: 2, skins: 1 })).toEqual({ coins: 4005, upgrades: { damage: 3, skins: 1, mp: 1 } });
  });

  it('happens once', () => {
    const once = exchangeStartWeapon(0, { startWeapon: 4 });
    expect(exchangeStartWeapon(once.coins, once.upgrades)).toEqual(once);
  });

  it('leaves everyone else alone', () => {
    expect(exchangeStartWeapon(7, { damage: 1 })).toEqual({ coins: 7, upgrades: { damage: 1 } });
    expect(exchangeStartWeapon(7, { startWeapon: 0 })).toEqual({ coins: 7, upgrades: {} });
  });

  it('counts a step above the old maximum as the maximum, and pays in full for one bought on top of the submachine gun', () => {
    expect(exchangeStartWeapon(0, { startWeapon: 99 })).toEqual({ coins: 28000, upgrades: { mp: 1 } });
    expect(exchangeStartWeapon(0, { startWeapon: 1, mp: 1 })).toEqual({ coins: 2000, upgrades: { mp: 1 } });
  });
});

describe('refundExtraSteps (#183)', () => {
  it('pays back exactly what the steps above 10 cost', () => {
    expect(refundExtraSteps(5, { startArmy: 11 })).toEqual({ coins: 5 + 13790, upgrades: { startArmy: 10 } });
    expect(refundExtraSteps(0, { fireRate: 12, damage: 3 })).toEqual({ coins: 13790 + 17920, upgrades: { fireRate: 10, damage: 3 } });
    // All 20 steps cost 630,170 coins, the first ten 42,620.
    expect(refundExtraSteps(0, { startArmy: 20, fireRate: 20 })).toEqual({ coins: 2 * (630170 - 42620), upgrades: { startArmy: 10, fireRate: 10 } });
  });

  it('happens once', () => {
    const once = refundExtraSteps(0, { startArmy: 15, fireRate: 11 });
    expect(refundExtraSteps(once.coins, once.upgrades)).toEqual(once);
  });

  it('leaves everything else alone and never pays for more than the 20 steps there were', () => {
    const steps = { startArmy: 10, fireRate: 4, damage: 99, skins: 30 };
    expect(refundExtraSteps(7, steps)).toEqual({ coins: 7, upgrades: steps });
    expect(refundExtraSteps(0, { startArmy: 1e9 })).toEqual(refundExtraSteps(0, { startArmy: 20 }));
  });
});
