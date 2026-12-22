import { describe, expect, it } from 'vitest';
import { levelCoins } from '../../core/logic/coins.ts';
import {
  askReset,
  backToLevels,
  chooseLevel,
  closeLevels,
  closeShop,
  createGameFlow,
  endLevel,
  finishStairs,
  helpPercent,
  nextLevel,
  openLevels,
  openShop,
  pause,
  resetProgress,
  startLevel,
  toMenu,
  turnLevelPage,
  updateFlow,
  type GameFlow,
} from './game-flow.ts';
import { LEVELS_PER_PAGE, furthestLevel, levelSelectContent, tileLabel } from './level-select.ts';
import { menuContent } from './main-menu.ts';
import { paidMultiplier } from './paid-multiplier.ts';
import { defeatQuip, resultContent } from './result-screen.ts';
import { memoryProgressStore, storageProgressStore, type Progress } from './save.ts';
import { shopContent } from './shop.ts';
import { fakeStorage } from './storage-stub.ts';

const starsUpTo = (levels: number, stars = 1) => Object.fromEntries(Array.from({ length: levels }, (_, i) => [i, stars]));

/** Level 19 is next, all before have one star, level 4 has been paid ×3. */
const SAVED: Partial<Progress> = { level: 18, coins: 1000, upgrades: { damage: 2 }, stars: starsUpTo(18), multipliers: { 3: 3 } };

function setup(saved: Partial<Progress> = SAVED, levelCount = 20) {
  const store = memoryProgressStore(saved);
  const flow = createGameFlow(levelCount, store);
  return { store, flow };
}

function play(flow: GameFlow, level: number): void {
  expect(openLevels(flow)).toBe(true);
  expect(chooseLevel(flow, level)).toBe(true);
  expect(startLevel(flow)).toBe(true);
}

function toResult(flow: GameFlow): void {
  updateFlow(flow, 1, true);
  finishStairs(flow);
  expect(flow.phase).toBe('result');
}

const states = (flow: GameFlow) => levelSelectContent(flow)!.tiles.map((t) => t.state[0]).join('');

describe('levelSelectContent', () => {
  it('shows every level with its stars, the current one and the locked ones', () => {
    const { flow } = setup({ level: 2, stars: { 0: 3, 1: 1 } }, 5);
    expect(levelSelectContent(flow)).toBeNull();
    openLevels(flow);
    expect(levelSelectContent(flow)).toMatchObject({ title: 'Level', stars: '★ 4 / 15', paged: false });
    expect(states(flow)).toBe('oocll');
    expect(levelSelectContent(flow)!.tiles.map((t) => t.stars)).toEqual([3, 1, 0, 0, 0]);
  });

  it('has everything open once all levels are done', () => {
    const { flow } = setup({ level: 20, stars: starsUpTo(20) });
    openLevels(flow);
    expect(states(flow)).toBe('c' + 'o'.repeat(19));
  });

  it('opens a level that a new version brings, even in a second round', () => {
    expect(furthestLevel(4, starsUpTo(20), 30)).toBe(20);
    expect(furthestLevel(4, starsUpTo(20), 20)).toBe(19);
  });

  it('turns pages with more levels than fit, and opens at the current one', () => {
    const { flow } = setup({ level: 36, stars: starsUpTo(36) }, 45);
    openLevels(flow);
    expect(levelSelectContent(flow)).toMatchObject({ title: 'Level 31–45', paged: true, back: true, forward: false });
    expect(states(flow)).toBe('oooooocllllllll');
    expect(turnLevelPage(flow, 1)).toBe(false);
    expect(turnLevelPage(flow, -1)).toBe(true);
    expect(levelSelectContent(flow)).toMatchObject({ title: 'Level 1–30', back: false, forward: true });
    expect(levelSelectContent(flow)!.tiles).toHaveLength(LEVELS_PER_PAGE);
    expect(turnLevelPage(flow, -1)).toBe(false);
  });

  it('needs no pages for exactly one full page', () => {
    const { flow } = setup(SAVED, LEVELS_PER_PAGE);
    openLevels(flow);
    expect(levelSelectContent(flow)).toMatchObject({ title: 'Level', paged: false, back: false, forward: false });
  });

  it('has labels for screen readers', () => {
    expect(tileLabel({ level: 0, stars: 2, state: 'open' })).toBe('Level 1, 2 von 3 Sternen');
    expect(tileLabel({ level: 1, stars: 0, state: 'current' })).toBe('Level 2, neu');
    expect(tileLabel({ level: 2, stars: 0, state: 'locked' })).toBe('Level 3, gesperrt');
  });
});

describe('choosing a level', () => {
  it('is there with progress only, and leads back to the menu', () => {
    expect(openLevels(setup({}).flow)).toBe(false);
    const { flow } = setup();
    openLevels(flow);
    expect(closeLevels(flow)).toBe(true);
    expect(flow).toMatchObject({ phase: 'menu', level: 18 });
  });

  it('refuses locked levels', () => {
    const { flow } = setup();
    openLevels(flow);
    for (const level of [19, 20, -1]) expect(chooseLevel(flow, level)).toBe(false);
    expect(flow).toMatchObject({ phase: 'levels', level: 18 });
  });

  it('plays the current level as the big button does', () => {
    const { flow, store } = setup();
    play(flow, 18);
    endLevel(flow, 'victory', 10, 5, 3);
    expect(flow.coinsWon).toBe(levelCoins(18, 5));
    expect(store.saved.level).toBe(19);
    toResult(flow);
    expect(resultContent(flow)!.action).toBe('Weiter');
    nextLevel(flow);
    expect(flow).toMatchObject({ phase: 'start', level: 19 });
  });

  it('goes on from a new level chosen in a second round', () => {
    const { flow, store } = setup({ level: 4, stars: starsUpTo(20) }, 30);
    play(flow, 20);
    endLevel(flow, 'victory', 10, 2, 1);
    expect(flow.coinsWon).toBe(levelCoins(20, 2));
    expect(store.saved.level).toBe(21);
  });
});

describe('a replay', () => {
  it('pays the difference to the best multiplier so far and keeps the saved level', () => {
    const { flow, store } = setup();
    play(flow, 3);
    endLevel(flow, 'victory', 10, 5, 3);
    expect(flow.coinsWon).toBe(levelCoins(3, 5) - levelCoins(3, 3));
    expect(store.saved).toMatchObject({ level: 18, coins: 1000 + flow.coinsWon, upgrades: { damage: 2 } });
    expect(store.saved.stars).toEqual({ ...starsUpTo(18), 3: 3 });
    expect(store.saved.multipliers).toEqual({ 3: 5 });
    toResult(flow);
    expect(resultContent(flow)).toMatchObject({ coins: '+160', coinsLine: 'Treppe ×5 statt ×3 · Gesamt 1.160', action: 'Zur Auswahl' });
  });

  it.each([1, 3])('pays nothing for ×%i after ×3 and lowers nothing', (multiplier) => {
    const { flow, store } = setup({ ...SAVED, stars: starsUpTo(18, 2) });
    play(flow, 3);
    endLevel(flow, 'victory', 10, multiplier, 1);
    expect(store.saved).toMatchObject({ level: 18, coins: 1000, stars: starsUpTo(18, 2), multipliers: { 3: 3 } });
    toResult(flow);
    expect(resultContent(flow)).toMatchObject({ coins: '+0', coinsLine: `Treppe ×${multiplier} · bis ×3 schon ausgezahlt` });
  });

  it('counts the coin bonus for the difference', () => {
    const { flow } = setup({ ...SAVED, upgrades: { coinBonus: 3 } });
    play(flow, 3);
    endLevel(flow, 'victory', 10, 4);
    expect(flow.coinsWon).toBe(levelCoins(3, 1, 30));
  });

  it('pays no step twice', () => {
    const { flow, store } = setup();
    for (const multiplier of [4, 5, 5]) {
      play(flow, 3);
      endLevel(flow, 'victory', 10, multiplier);
      toResult(flow);
      nextLevel(flow);
      closeLevels(flow);
    }
    expect(store.saved.coins).toBe(1000 + levelCoins(3, 5) - levelCoins(3, 3));
  });

  it('leads back to the selection after a victory, with or without the shop', () => {
    const { flow } = setup({ level: 36, stars: starsUpTo(36) }, 45);
    play(flow, 3);
    endLevel(flow, 'victory', 10);
    toResult(flow);
    nextLevel(flow);
    expect(flow).toMatchObject({ phase: 'levels', level: 36, resumeLevel: null, levelPage: 0 });
    closeLevels(flow);
    play(flow, 3);
    endLevel(flow, 'victory', 10);
    toResult(flow);
    openShop(flow);
    expect(shopContent(flow)!.leave).toBe('Zur Auswahl');
    closeShop(flow);
    expect(flow).toMatchObject({ phase: 'levels', level: 36 });
  });

  it('is repeated after a defeat, or left for the selection', () => {
    const { flow } = setup();
    play(flow, 3);
    endLevel(flow, 'defeat', 0);
    toResult(flow);
    expect(resultContent(flow)).toMatchObject({ action: 'Nochmal', levels: true });
    openShop(flow);
    expect(shopContent(flow)!.leave).toBe('Nochmal: Level 4');
    closeShop(flow);
    expect(flow).toMatchObject({ phase: 'start', level: 3, resumeLevel: 18 });
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    toResult(flow);
    expect(backToLevels(flow)).toBe(true);
    expect(flow).toMatchObject({ phase: 'levels', level: 18, resumeLevel: null });
  });

  it('left through the pause leads to the menu with the current level', () => {
    const { flow, store } = setup();
    play(flow, 3);
    pause(flow);
    toMenu(flow);
    expect(menuContent(flow)!.play).toBe('Weiter: Level 19');
    expect(store.saved).toMatchObject(SAVED);
  });

  it('left from the result or the shop leads to the menu with the current level', () => {
    for (const outcome of ['victory', 'defeat'] as const) {
      for (const viaShop of [false, true]) {
        const { flow, store } = setup();
        play(flow, 3);
        endLevel(flow, outcome, 10);
        toResult(flow);
        if (viaShop) openShop(flow);
        toMenu(flow);
        expect(flow.resumeLevel).toBeNull();
        expect(menuContent(flow)!.play).toBe('Weiter: Level 19');
        expect(store.saved.level).toBe(SAVED.level);
      }
    }
  });

  it('counts no defeats and gets no help, not even from defeats counted before', () => {
    const defeats = { 3: 5, 18: 3 };
    const { flow, store } = setup({ ...SAVED, defeats });
    expect(helpPercent(flow)).toBe(5);
    play(flow, 3);
    expect(helpPercent(flow)).toBe(0);
    endLevel(flow, 'defeat', 0);
    expect(store.saved.defeats).toEqual(defeats);
    toResult(flow);
    expect(resultContent(flow)!.quip).toBe(defeatQuip(3));
    backToLevels(flow);
    expect(helpPercent(flow)).toBe(5);
  });
});

describe('outside a replay', () => {
  it('there is no way to the selection from the result', () => {
    const { flow } = setup();
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    toResult(flow);
    expect(resultContent(flow)!.levels).toBe(false);
    expect(backToLevels(flow)).toBe(false);
  });

  it('a second round pays in full and keeps the best multiplier', () => {
    const { flow, store } = setup({ level: 20, stars: starsUpTo(20), multipliers: { 0: 5 } });
    startLevel(flow);
    endLevel(flow, 'victory', 10, 2);
    expect(flow.coinsWon).toBe(levelCoins(0, 2));
    expect(store.saved.multipliers).toEqual({ 0: 5 });
  });
});

describe('paidMultiplier', () => {
  it('goes by the stars in a save from before there were multipliers', () => {
    const stars = { 0: 1, 1: 2, 2: 3 };
    expect([0, 1, 2, 3].map((level) => paidMultiplier({}, stars, level))).toEqual([1, 4, 5, 0]);
    expect(paidMultiplier({ 0: 3 }, stars, 0)).toBe(3);
  });

  it('is kept over a reload and deleted with the progress', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":2,"coins":0,"stars":{"0":1,"1":2}}' });
    const flow = createGameFlow(3, storageProgressStore(storage, 'k'));
    play(flow, 0);
    endLevel(flow, 'victory', 10, 3);
    expect(createGameFlow(3, storageProgressStore(storage, 'k')).multipliers).toEqual({ 0: 3 });
    pause(flow);
    toMenu(flow);
    askReset(flow);
    resetProgress(flow);
    expect(flow.multipliers).toEqual({});
  });
});
