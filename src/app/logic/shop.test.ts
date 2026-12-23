import { describe, expect, it } from 'vitest';
import { UPGRADES, UPGRADE_IDS, type UpgradeId, type UpgradeSteps } from '../../core/logic/upgrades.ts';
import {
  buyUpgrade,
  createGameFlow,
  endLevel,
  finishStairs,
  openShop,
  startLevel,
  updateFlow,
  type GameFlow,
  type Outcome,
} from './game-flow.ts';
import { memoryProgressStore } from './save.ts';
import { shopContent, type ShopRow } from './shop.ts';

/** The shop, opened from the main menu. */
function shop(coins: number, upgrades: UpgradeSteps = {}): GameFlow {
  const flow = createGameFlow(20, memoryProgressStore({ level: 3, coins, upgrades }));
  openShop(flow);
  return flow;
}

const row = (flow: GameFlow, id: UpgradeId): ShopRow => shopContent(flow)!.rows.find((r) => r.id === id)!;

describe('shopContent', () => {
  it('is null outside the shop', () => {
    expect(shopContent(createGameFlow(3, memoryProgressStore({ coins: 5 })))).toBeNull();
  });

  it('lists all upgrades in their order', () => {
    expect(shopContent(shop(0))!.rows.map((r) => r.id)).toEqual(UPGRADE_IDS);
  });

  it('says what an upgrade does now and next, and what it costs', () => {
    const flow = shop(5000, { startArmy: 1, fireRate: 2, damage: 3 });
    expect(row(flow, 'startArmy')).toMatchObject({
      name: 'Startarmee',
      step: 'Stufe 1 von 10',
      now: '+1',
      next: '+2 Soldaten',
      price: '1.300',
      state: 'affordable',
      missing: null,
    });
    expect(row(flow, 'fireRate')).toMatchObject({ now: '+10 %', next: '+15 %' });
    expect(row(flow, 'damage')).toMatchObject({ now: '+30 %', next: '+40 %' });
    expect(row(flow, 'coinBonus')).toMatchObject({ now: '+0 %', next: '+10 %', step: 'Stufe 0 von 10' });
    expect(row(flow, 'mp')).toMatchObject({ name: 'Aufrüstung', step: 'Einmalig', now: 'Pistole', next: 'MP', price: '2.000' });
  });

  it('is honest about damage and the submachine gun', () => {
    const flow = shop(0);
    expect(row(flow, 'damage').note).toMatch(/Kisten und Bosse, ab Stufe 3 auch gegen Schilde/);
    expect(row(flow, 'mp').note).toMatch(/bis du eine andere Waffe nimmst/);
  });

  it('tells how many coins are missing', () => {
    expect(row(shop(299), 'damage')).toMatchObject({ state: 'tooExpensive', price: '300', missing: 'Es fehlen 1' });
    expect(row(shop(300), 'damage')).toMatchObject({ state: 'affordable', missing: null });
  });

  it('has no price and no next step at the maximum, however many coins there are', () => {
    const all = Object.fromEntries(UPGRADE_IDS.map((id) => [id, UPGRADES[id].maxStep]));
    for (const r of shopContent(shop(1e9, all))!.rows) {
      expect(r).toMatchObject({ state: 'max', price: null, next: null, missing: null });
    }
    expect(row(shop(0, all), 'mp').now).toBe('MP');
    expect(row(shop(0, all), 'startArmy').now).toBe('+10 Soldaten');
    expect(row(shop(0, all), 'fireRate')).toMatchObject({ step: 'Stufe 10 von 10', now: '+50 %' });
  });

  it('follows a purchase at once', () => {
    const flow = shop(700);
    buyUpgrade(flow, 'damage');
    expect(shopContent(flow)!.coins).toBe('400');
    expect(row(flow, 'damage')).toMatchObject({ step: 'Stufe 1 von 10', now: '+10 %', price: '390' });
    buyUpgrade(flow, 'damage');
    expect(row(flow, 'coinBonus')).toMatchObject({ state: 'tooExpensive', missing: 'Es fehlen 290' });
  });
});

describe('the button out of the shop', () => {
  function after(outcome: Outcome, level: number): string {
    const flow = createGameFlow(20, memoryProgressStore({ level }));
    startLevel(flow);
    endLevel(flow, outcome, 1);
    updateFlow(flow, 1, true);
    finishStairs(flow);
    openShop(flow);
    return shopContent(flow)!.leave;
  }

  it('names where it leads', () => {
    expect(shopContent(shop(0))!.leave).toBe('Zurück');
    expect(shopContent(shop(0))!.menu).toBe(false); // that button leads there
    expect(after('victory', 3)).toBe('Weiter: Level 5');
    expect(after('victory', 19)).toBe('Weiter: Level 1');
    expect(after('defeat', 3)).toBe('Nochmal: Level 4');
  });
});
