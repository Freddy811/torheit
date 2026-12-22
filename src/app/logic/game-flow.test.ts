import { describe, expect, it } from 'vitest';
import {
  RESULT_DELAY,
  START_ARMY,
  askReset,
  buyUpgrade,
  cancelReset,
  closeShop,
  createGameFlow,
  endLevel,
  enterFinale,
  finishStairs,
  gameDt,
  jumpToLevel,
  nextLevel,
  openShop,
  pause,
  resetProgress,
  resume,
  startLevel,
  toMenu,
  togglePause,
  updateFlow,
  type GameFlow,
  type Outcome,
} from './game-flow.ts';
import { hordeCut } from './defeat-help.ts';
import { memoryProgressStore, storageProgressStore } from './save.ts';
import { fakeStorage } from './storage-stub.ts';

const DT = 1 / 60;

/** Runs frames of settled screen until the result shows (or gives up). */
function settle(flow: GameFlow, seconds = RESULT_DELAY + 0.1): void {
  for (let t = 0; t < seconds && flow.phase !== 'result'; t += DT) {
    updateFlow(flow, DT, true);
    finishStairs(flow);
  }
}

describe('createGameFlow', () => {
  it('begins in the main menu at the first level with an army of 1', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(flow.phase).toBe('menu');
    expect(flow.hasProgress).toBe(false);
    expect(flow.level).toBe(0);
    expect(flow.startArmy).toBe(START_ARMY);
    expect(START_ARMY).toBe(1);
  });

  it('continues at the saved level', () => {
    const flow = createGameFlow(3, memoryProgressStore({ level: 2 }));
    expect(flow.level).toBe(2);
    expect(flow.hasProgress).toBe(true);
  });

  it('starts over when all levels are done, and ignores broken values', () => {
    expect(createGameFlow(3, memoryProgressStore({ level: 3 }))).toMatchObject({ level: 0, hasProgress: true });
    expect(createGameFlow(3, memoryProgressStore({ level: 7 })).level).toBe(0);
    expect(createGameFlow(3, memoryProgressStore({ level: -1 })).level).toBe(0);
    expect(createGameFlow(3, memoryProgressStore({ level: 1.5 })).level).toBe(0);
  });

  it('needs at least one level', () => {
    expect(() => createGameFlow(0, memoryProgressStore())).toThrow(RangeError);
  });
});

describe('jumpToLevel (?level=N)', () => {
  const winAt = (saved: number, level: number) => {
    const store = memoryProgressStore({ level: saved, coins: 100 });
    const flow = createGameFlow(20, store);
    jumpToLevel(flow, level);
    startLevel(flow);
    enterFinale(flow);
    endLevel(flow, 'victory', 10);
    return { flow, store };
  };

  it('keeps the saved level after a victory in an earlier one, and still pays', () => {
    const { flow, store } = winAt(18, 3);
    expect(store.saved.level).toBe(18);
    expect(store.saved.coins).toBeGreaterThan(100);
    settle(flow);
    nextLevel(flow);
    expect(flow.level).toBe(4);
    expect(createGameFlow(20, store).level).toBe(18);
  });

  it('keeps "all levels done"', () => {
    expect(winAt(20, 3).store.saved.level).toBe(20);
  });

  it('saves a victory further on', () => {
    expect(winAt(4, 18).store.saved.level).toBe(19);
  });

  it('stays within the levels', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    jumpToLevel(flow, 99);
    expect(flow.level).toBe(2);
  });
});

describe('start → run → finale', () => {
  it('starts the level with the start army', () => {
    const flow = createGameFlow(3, memoryProgressStore(), 5);
    expect(startLevel(flow)).toBe(true);
    expect(flow.phase).toBe('run');
    expect(flow.armyLeft).toBe(5);
  });

  it('enters the finale from the run only', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(enterFinale(flow)).toBe(false); // still in the menu
    startLevel(flow);
    expect(enterFinale(flow)).toBe(true);
    expect(flow.phase).toBe('finale');
    expect(enterFinale(flow)).toBe(false);
    expect(startLevel(flow)).toBe(false);
  });
});

describe('end of a level → result', () => {
  it('waits for the screen to settle before showing the result', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    enterFinale(flow);
    expect(endLevel(flow, 'victory', 42)).toBe(true);
    expect(flow.phase).toBe('finale');
    expect(flow.outcome).toBe('victory');
    expect(flow.armyLeft).toBe(42);

    // Effects still playing: no result, however long it takes.
    for (let i = 0; i < 300; i++) expect(updateFlow(flow, DT, false)).toBe(false);
    expect(flow.phase).toBe('finale');

    // Settled, but not yet for RESULT_DELAY.
    updateFlow(flow, RESULT_DELAY / 2, true);
    expect(flow.phase).toBe('finale');
    // A new effect resets the wait.
    updateFlow(flow, DT, false);
    expect(flow.settled).toBe(0);
    updateFlow(flow, RESULT_DELAY / 2, true);
    expect(flow.phase).toBe('finale');
    expect(updateFlow(flow, RESULT_DELAY / 2, true)).toBe(true);
    expect(flow.phase).toBe('stairs');
  });

  it('a defeat during the run goes to the result as well', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    expect(endLevel(flow, 'defeat', 0)).toBe(true);
    settle(flow);
    expect(flow.phase).toBe('result');
    expect(flow.outcome).toBe('defeat');
    expect(flow.armyLeft).toBe(0);
  });

  it('ends a level only once and only while it runs', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(endLevel(flow, 'victory', 1)).toBe(false); // still in the menu
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    expect(endLevel(flow, 'victory', 10)).toBe(false);
    expect(flow.outcome).toBe('defeat');
    expect(enterFinale(flow)).toBe(false); // the level is decided
  });

  it('does nothing in updateFlow while the level is open', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    expect(updateFlow(flow, 10, true)).toBe(false);
    expect(flow.phase).toBe('run');
  });
});

describe('bonus stairs (#33)', () => {
  const won = (multiplier?: number): GameFlow => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    enterFinale(flow);
    endLevel(flow, 'victory', 42, multiplier);
    return flow;
  };
  const onStairs = (): GameFlow => {
    const flow = won(4);
    updateFlow(flow, RESULT_DELAY, true);
    return flow;
  };

  it('come between the finale and the result, for as long as the caller needs', () => {
    const flow = won(4);
    expect(finishStairs(flow)).toBe(false); // the last effects are still playing
    updateFlow(flow, RESULT_DELAY, true);
    expect(flow.phase).toBe('stairs');
    expect(updateFlow(flow, 10, true)).toBe(false);
    expect(flow.phase).toBe('stairs');
    expect(finishStairs(flow)).toBe(true);
    expect(flow.phase).toBe('result');
    expect(finishStairs(flow)).toBe(false);
  });

  it('give the multiplier, from the victory until the level is left', () => {
    const flow = won(4);
    expect(flow.multiplier).toBe(4);
    settle(flow);
    expect(flow).toMatchObject({ phase: 'result', multiplier: 4, armyLeft: 42 });
    nextLevel(flow);
    expect(flow.multiplier).toBe(0);
    expect(won().multiplier).toBe(1); // a mode without a rule
  });

  it('are skipped after a defeat, which multiplies nothing', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'defeat', 0, 3);
    expect(flow.multiplier).toBe(0);
    updateFlow(flow, RESULT_DELAY, true);
    expect(flow.phase).toBe('result');
  });

  it('can be paused and left for the menu, which offers the next level', () => {
    const flow = onStairs();
    expect(pause(flow)).toBe(true);
    expect(finishStairs(flow)).toBe(false);
    resume(flow);
    expect(flow.phase).toBe('stairs');
    pause(flow);
    toMenu(flow);
    expect(flow).toMatchObject({ phase: 'menu', level: 1, multiplier: 0 });
  });
});

describe('coins (#35)', () => {
  const win = (flow: GameFlow, multiplier = 1): void => {
    startLevel(flow);
    enterFinale(flow);
    endLevel(flow, 'victory', 5, multiplier);
  };

  it('are paid and saved together with the next level as soon as the level is won', () => {
    const store = memoryProgressStore({ level: 1, coins: 100 });
    const flow = createGameFlow(3, store);
    expect(flow.coins).toBe(100);
    win(flow, 3);
    expect(flow).toMatchObject({ phase: 'finale', coinsWon: 180, coins: 280 }); // level 2: 60 × 3
    expect(store.saved).toMatchObject({ level: 2, coins: 280 });
  });

  it('are paid once per run, however the level is left', () => {
    const store = memoryProgressStore();
    const flow = createGameFlow(3, store);
    win(flow, 2);
    expect(endLevel(flow, 'victory', 5, 2)).toBe(false);
    pause(flow);
    toMenu(flow);
    expect(flow).toMatchObject({ coins: 100, coinsWon: 0 });
    win(flow, 1);
    settle(flow);
    expect(flow).toMatchObject({ phase: 'result', coins: 160, coinsWon: 60 });
    nextLevel(flow);
    expect(flow).toMatchObject({ coins: 160, coinsWon: 0 });
    expect(store.saved.coins).toBe(160);
  });

  it('are not paid for a defeat, and none are lost', () => {
    const store = memoryProgressStore({ level: 1, coins: 70 });
    const flow = createGameFlow(3, store);
    startLevel(flow);
    endLevel(flow, 'defeat', 0, 5);
    settle(flow);
    expect(flow).toMatchObject({ coins: 70, coinsWon: 0 });
    expect(store.saved).toMatchObject({ level: 1, coins: 70 });
  });

  it('grow with the coin bonus', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    flow.coinBonus = 30;
    win(flow, 2);
    expect(flow.coinsWon).toBe(130);
  });

  it('survive a reload on the stairs', () => {
    const storage = fakeStorage();
    const flow = createGameFlow(3, storageProgressStore(storage));
    win(flow, 4);
    updateFlow(flow, RESULT_DELAY, true);
    expect(flow.phase).toBe('stairs');
    expect(createGameFlow(3, storageProgressStore(storage))).toMatchObject({ phase: 'menu', level: 1, coins: 200 });
  });

  it('can be reset even if the level next to them is broken', () => {
    expect(createGameFlow(3, memoryProgressStore({ coins: 5 })).hasProgress).toBe(true);
    expect(createGameFlow(3, memoryProgressStore({ upgrades: { damage: 1 } })).hasProgress).toBe(true);
  });
});

describe('result → next level or restart', () => {
  it('after a victory goes on to the next level and saves it', () => {
    const store = memoryProgressStore();
    const flow = createGameFlow(3, store);
    startLevel(flow);
    enterFinale(flow);
    endLevel(flow, 'victory', 3);
    expect(store.saved.level).toBe(1); // saved as soon as it is won
    settle(flow);
    expect(nextLevel(flow)).toBe(true);
    expect(flow.phase).toBe('start');
    expect(flow.level).toBe(1);
    expect(flow.outcome).toBeNull();
  });

  it('after a defeat restarts the same level and saves nothing', () => {
    const store = memoryProgressStore({ level: 1 });
    const flow = createGameFlow(3, store);
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    settle(flow);
    nextLevel(flow);
    expect(flow.phase).toBe('start');
    expect(flow.level).toBe(1);
    expect(store.saved.level).toBe(1);
  });

  it('after the last level starts over at the first', () => {
    const store = memoryProgressStore({ level: 2 });
    const flow = createGameFlow(3, store);
    startLevel(flow);
    endLevel(flow, 'victory', 1);
    settle(flow);
    nextLevel(flow);
    expect(flow.level).toBe(0);
    // Saved is that all are done: a version with more levels goes on with the first new one.
    expect(store.saved.level).toBe(3);
    expect(createGameFlow(3, store).level).toBe(0);
    expect(createGameFlow(5, store).level).toBe(3);
  });

  it('a new level starts again with the start army', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'victory', 500);
    settle(flow);
    nextLevel(flow);
    startLevel(flow);
    expect(flow.armyLeft).toBe(START_ARMY);
    expect(flow.settled).toBe(0);
  });

  it('nextLevel only works on the result', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(nextLevel(flow)).toBe(false);
    startLevel(flow);
    endLevel(flow, 'victory', 1);
    expect(nextLevel(flow)).toBe(false); // still settling
  });

  it('a reload continues at the reached level', () => {
    const storage = fakeStorage();
    const first = createGameFlow(3, storageProgressStore(storage));
    startLevel(first);
    endLevel(first, 'victory', 9);
    const reloaded = createGameFlow(3, storageProgressStore(storage));
    expect(reloaded.level).toBe(1);
    expect(reloaded.phase).toBe('menu');
  });
});

describe('pause', () => {
  it('pauses the run and returns to it', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    expect(pause(flow)).toBe(true);
    expect(flow.phase).toBe('paused');
    expect(pause(flow)).toBe(false);
    expect(resume(flow)).toBe(true);
    expect(flow.phase).toBe('run');
  });

  it('pauses the finale and returns to the finale', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    enterFinale(flow);
    pause(flow);
    resume(flow);
    expect(flow.phase).toBe('finale');
  });

  it('holds the result back while paused', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    pause(flow);
    expect(updateFlow(flow, 10, true)).toBe(false);
    expect(flow.phase).toBe('paused');
    resume(flow);
    settle(flow);
    expect(flow.phase).toBe('result');
  });

  it('cannot pause in the menu or on the result, nor resume without a pause', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(pause(flow)).toBe(false);
    expect(resume(flow)).toBe(false);
    startLevel(flow);
    endLevel(flow, 'victory', 1);
    settle(flow);
    expect(pause(flow)).toBe(false);
    expect(flow.phase).toBe('result');
  });
});

describe('togglePause', () => {
  it('pauses a run and resumes it again', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    enterFinale(flow);
    expect(togglePause(flow)).toBe(true);
    expect(flow.phase).toBe('paused');
    expect(togglePause(flow)).toBe(true);
    expect(flow.phase).toBe('finale');
  });

  it('does nothing in the menu and on the result screen', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(togglePause(flow)).toBe(false);
    expect(flow.phase).toBe('menu');
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    settle(flow);
    expect(togglePause(flow)).toBe(false);
    expect(flow.phase).toBe('result');
  });
});

describe('main menu', () => {
  it('starts the level directly, without the start screen', () => {
    const flow = createGameFlow(3, memoryProgressStore({ level: 1 }));
    expect(startLevel(flow)).toBe(true);
    expect(flow.phase).toBe('run');
    expect(flow.level).toBe(1);
  });

  it('is not reached from a running level, but from its pause, and gives up the run', () => {
    const store = memoryProgressStore({ level: 1 });
    const flow = createGameFlow(3, store);
    expect(toMenu(flow)).toBe(false);
    startLevel(flow);
    expect(toMenu(flow)).toBe(false);
    enterFinale(flow);
    pause(flow);
    expect(toMenu(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(1);
    expect(store.saved.level).toBe(1);
    startLevel(flow);
    expect(flow.phase).toBe('run'); // from the top, not back in the finale
  });

  it('offers the next level when the run was already won', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'victory', 5);
    pause(flow);
    toMenu(flow);
    expect(flow.level).toBe(1);
    expect(flow.outcome).toBeNull();
    expect(flow.hasProgress).toBe(true);
  });

  it('stays at the level when the run was already lost', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    pause(flow);
    toMenu(flow);
    expect(flow.level).toBe(0);
    expect(flow.outcome).toBeNull();
    expect(flow.hasProgress).toBe(false);
  });

  it('is not on the way from a result to the next run', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    for (const outcome of ['defeat', 'victory'] as const) {
      startLevel(flow);
      endLevel(flow, outcome, 1);
      settle(flow);
      nextLevel(flow);
      expect(flow.phase).toBe('start');
    }
  });
});

describe('reset progress', () => {
  it('asks first, then deletes everything saved and goes back to level 1', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":2,"coins":500,"upgrades":{"damage":2}}', other: 'x' });
    const flow = createGameFlow(3, storageProgressStore(storage, 'k'));
    expect(resetProgress(flow)).toBe(false); // not without asking
    expect(askReset(flow)).toBe(true);
    expect(flow.phase).toBe('confirmReset');
    expect(resetProgress(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(0);
    expect(flow.hasProgress).toBe(false);
    expect(storage.data).toEqual({ other: 'x' });
    expect(flow.coins).toBe(0);
    expect(flow.stars).toEqual({});
    expect(createGameFlow(3, storageProgressStore(storage, 'k'))).toMatchObject({ level: 0, coins: 0, stars: {}, hasProgress: false });
  });

  it('keeps everything when cancelled', () => {
    const store = memoryProgressStore({ level: 2 });
    const flow = createGameFlow(3, store);
    expect(cancelReset(flow)).toBe(false);
    askReset(flow);
    expect(cancelReset(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(2);
    expect(store.saved.level).toBe(2);
  });

  it('does not start a level while asking', () => {
    const flow = createGameFlow(3, memoryProgressStore({ level: 2 }));
    askReset(flow);
    expect(startLevel(flow)).toBe(false);
    expect(togglePause(flow)).toBe(false);
  });

  it('is only offered in the menu and with progress', () => {
    expect(askReset(createGameFlow(3, memoryProgressStore()))).toBe(false);
    const flow = createGameFlow(3, memoryProgressStore({ level: 1 }));
    startLevel(flow);
    expect(askReset(flow)).toBe(false);
  });
});

describe('gameDt', () => {
  it('stands still while paused, whatever real time passes', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    pause(flow);
    expect(gameDt(flow, DT, 1 / 20)).toBe(0);
    expect(gameDt(flow, 600, 1 / 20)).toBe(0); // ten minutes in a hidden tab
  });

  it('resumes with an ordinary frame step, capped at maxDt', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    pause(flow);
    resume(flow);
    expect(gameDt(flow, DT, 1 / 20)).toBe(DT);
    expect(gameDt(flow, 2, 1 / 20)).toBe(1 / 20);
  });

  it('never goes backwards or turns non-finite', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    startLevel(flow);
    expect(gameDt(flow, -0.01, 1 / 20)).toBe(0);
    expect(gameDt(flow, Number.NaN, 1 / 20)).toBe(0);
  });
});

describe('shop (#37)', () => {
  function atResult(outcome: 'victory' | 'defeat', level = 0): GameFlow {
    const flow = createGameFlow(3, memoryProgressStore({ level, coins: 1000 }));
    startLevel(flow);
    endLevel(flow, outcome, outcome === 'victory' ? 5 : 0);
    settle(flow);
    return flow;
  }

  it('leads from a victory to the next level, like the way without it', () => {
    const flow = atResult('victory', 1);
    expect(openShop(flow)).toBe(true);
    expect(flow).toMatchObject({ phase: 'shop', level: 1, shopFrom: 'result' });
    expect(nextLevel(flow)).toBe(false);
    expect(closeShop(flow)).toBe(true);
    const direct = atResult('victory', 1);
    nextLevel(direct);
    expect({ ...flow, store: null, shopFrom: null }).toEqual({ ...direct, store: null, shopFrom: null });
    expect(flow).toMatchObject({ phase: 'start', level: 2 });
  });

  it('leads from a defeat to the same level again', () => {
    const flow = atResult('defeat', 1);
    openShop(flow);
    closeShop(flow);
    expect(flow).toMatchObject({ phase: 'start', level: 1, outcome: null });
  });

  it('leads from the menu back to the menu, at the same level', () => {
    const flow = createGameFlow(3, memoryProgressStore({ level: 2 }));
    expect(openShop(flow)).toBe(true);
    expect(closeShop(flow)).toBe(true);
    expect(flow).toMatchObject({ phase: 'menu', level: 2 });
  });

  it('and the result lead to the menu, at the level that comes next', () => {
    for (const viaShop of [false, true]) {
      for (const [outcome, level] of [['victory', 2], ['defeat', 1]] as const) {
        const flow = atResult(outcome, 1);
        if (viaShop) openShop(flow);
        expect(toMenu(flow)).toBe(true);
        expect(flow).toMatchObject({ phase: 'menu', level, outcome: null });
      }
    }
  });

  it('keeps what was bought on the way to the menu', () => {
    const flow = atResult('defeat');
    openShop(flow);
    expect(buyUpgrade(flow, 'damage')).toBe(true);
    toMenu(flow);
    expect(flow.upgrades).toEqual({ damage: 1 });
    expect(flow.store.load().upgrades).toEqual({ damage: 1 });
  });

  it('is closed in the menu without progress and during a level', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(openShop(flow)).toBe(false);
    startLevel(flow);
    expect(openShop(flow)).toBe(false);
    pause(flow);
    expect(openShop(flow)).toBe(false);
    expect(closeShop(flow)).toBe(false);
    expect(flow.phase).toBe('paused');
  });

  it('cannot start or pause a level', () => {
    const flow = atResult('victory');
    openShop(flow);
    expect(startLevel(flow)).toBe(false);
    expect(togglePause(flow)).toBe(false);
    expect(flow.phase).toBe('shop');
  });
});

describe('buyUpgrade', () => {
  it('pays, counts at once and is saved together with the coins', () => {
    const storage = fakeStorage();
    storageProgressStore(storage).save({ level: 2, coins: 1000, upgrades: { skins: 1 } });
    const flow = createGameFlow(3, storageProgressStore(storage));
    openShop(flow);
    expect(buyUpgrade(flow, 'coinBonus')).toBe(true);
    expect(flow).toMatchObject({ coins: 700, coinBonus: 10, upgrades: { skins: 1, coinBonus: 1 } });
    expect(createGameFlow(3, storageProgressStore(storage))).toMatchObject({
      level: 2,
      coins: 700,
      coinBonus: 10,
      upgrades: { skins: 1, coinBonus: 1 },
    });
  });

  it('saves with a single call', () => {
    const store = memoryProgressStore({ coins: 1000 });
    const flow = createGameFlow(3, store);
    openShop(flow);
    const saves: unknown[] = [];
    store.save = (part) => saves.push(part);
    buyUpgrade(flow, 'startArmy');
    expect(saves).toEqual([{ coins: 0, upgrades: { startArmy: 1 } }]);
  });

  it('changes nothing with too few coins or at the maximum', () => {
    const store = memoryProgressStore({ coins: 1900, upgrades: { damage: 10 } });
    const flow = createGameFlow(3, store);
    openShop(flow);
    const before = store.saved;
    expect(buyUpgrade(flow, 'startWeapon')).toBe(false);
    expect(buyUpgrade(flow, 'damage')).toBe(false);
    expect(flow.coins).toBe(1900);
    expect(store.saved).toBe(before);
  });

  it('works in the shop only', () => {
    const flow = createGameFlow(3, memoryProgressStore({ coins: 1e6 }));
    const tryBuy = () => buyUpgrade(flow, 'damage');
    expect(tryBuy()).toBe(false); // menu
    startLevel(flow);
    expect(tryBuy()).toBe(false);
    pause(flow);
    expect(tryBuy()).toBe(false);
    resume(flow);
    endLevel(flow, 'victory', 5);
    expect(tryBuy()).toBe(false);
    updateFlow(flow, RESULT_DELAY, true);
    expect(flow.phase).toBe('stairs');
    expect(tryBuy()).toBe(false);
    finishStairs(flow);
    expect(tryBuy()).toBe(false); // result
    openShop(flow);
    expect(tryBuy()).toBe(true);
    closeShop(flow);
    expect(tryBuy()).toBe(false); // start
  });

  it('raises the coins of the next victory and keeps them through it', () => {
    const store = memoryProgressStore({ coins: 300 });
    const flow = createGameFlow(3, store);
    openShop(flow);
    buyUpgrade(flow, 'coinBonus');
    closeShop(flow);
    startLevel(flow);
    endLevel(flow, 'victory', 5, 2);
    expect(flow.coinsWon).toBe(110);
    expect(store.saved).toMatchObject({ coins: 110, upgrades: { coinBonus: 1 } });
  });

  it('is undone by a reset', () => {
    const store = memoryProgressStore({ coins: 300 });
    const flow = createGameFlow(3, store);
    openShop(flow);
    buyUpgrade(flow, 'coinBonus');
    closeShop(flow);
    askReset(flow);
    resetProgress(flow);
    expect(flow).toMatchObject({ coins: 0, coinBonus: 0, upgrades: {} });
    expect(store.saved.upgrades).toEqual({});
  });

  it('counts a saved step above the maximum as the maximum', () => {
    expect(createGameFlow(3, memoryProgressStore({ upgrades: { coinBonus: 99 } })).coinBonus).toBe(100);
  });
});

describe('defeats per level (#40)', () => {
  const lose = (flow: GameFlow): void => {
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
  };

  it('are counted and saved at once, and survive a reload', () => {
    const storage = fakeStorage();
    for (let i = 1; i <= 3; i++) {
      const flow = createGameFlow(5, storageProgressStore(storage));
      lose(flow);
      expect(endLevel(flow, 'defeat', 0)).toBe(false); // counts only once
      expect(flow.defeats).toEqual({ 0: i });
    }
    const flow = createGameFlow(5, storageProgressStore(storage));
    expect(hordeCut(flow.defeats, flow.level)).toBe(5);
    expect(flow.hasProgress).toBe(false); // still nothing won
  });

  it('go on counting through "Nochmal" and the shop', () => {
    const flow = createGameFlow(5, memoryProgressStore({ level: 2 }));
    lose(flow);
    settle(flow);
    nextLevel(flow);
    lose(flow);
    settle(flow);
    openShop(flow);
    closeShop(flow);
    lose(flow);
    expect(flow.defeats).toEqual({ 2: 3 });
  });

  it('are forgotten for a level once it is won', () => {
    const store = memoryProgressStore({ level: 2, defeats: { 2: 6, 4: 1 } });
    const flow = createGameFlow(5, store);
    startLevel(flow);
    endLevel(flow, 'victory', 10, 5);
    expect(flow.defeats).toEqual({ 4: 1 });
    expect(store.saved.defeats).toEqual({ 4: 1 });
    expect(flow.coinsWon).toBe(350); // full coins with help
  });

  it('do not count leaving for the menu', () => {
    const store = memoryProgressStore({ level: 2 });
    const flow = createGameFlow(5, store);
    startLevel(flow);
    pause(flow);
    toMenu(flow);
    expect(flow.defeats).toEqual({});
    expect(store.saved.defeats).toEqual({});
  });

  it('are deleted with the progress', () => {
    const store = memoryProgressStore({ level: 2, defeats: { 2: 4 } });
    const flow = createGameFlow(5, store);
    askReset(flow);
    resetProgress(flow);
    expect(flow.defeats).toEqual({});
    expect(store.saved.defeats).toEqual({});
  });
});

describe('stars per level (#49)', () => {
  const play = (flow: GameFlow, outcome: Outcome, stars?: number) => {
    startLevel(flow);
    endLevel(flow, outcome, 10, 1, stars);
  };

  it('are saved as soon as the level is won', () => {
    const store = memoryProgressStore({ level: 2, stars: { 0: 3, 1: 1 } });
    const flow = createGameFlow(3, store);
    play(flow, 'victory', 2);
    expect(flow.starsWon).toBe(2);
    expect(store.saved).toMatchObject({ level: 3, stars: { 0: 3, 1: 1, 2: 2 } });
    settle(flow);
    nextLevel(flow);
    expect(flow.starsWon).toBe(0);
  });

  it('are none for a defeat, which leaves the best as it was', () => {
    const store = memoryProgressStore({ level: 1, stars: { 0: 1, 1: 2 } });
    const flow = createGameFlow(3, store);
    play(flow, 'defeat');
    expect(flow.starsWon).toBe(0);
    expect(store.saved.stars).toEqual({ 0: 1, 1: 2 });
  });

  it.each([[1, 2], [3, 3]])('rise but never fall in a level opened by link: %i stars after 2 keep %i', (won, best) => {
    const store = memoryProgressStore({ level: 18, stars: { 3: 2 } });
    const flow = createGameFlow(20, store);
    jumpToLevel(flow, 3);
    play(flow, 'victory', won);
    expect(flow.starsWon).toBe(won);
    expect(store.saved).toMatchObject({ level: 18, stars: { 3: best } });
  });

  it('survive starting over after the last level', () => {
    const store = memoryProgressStore({ level: 3, stars: { 0: 3, 1: 2, 2: 1 } });
    const flow = createGameFlow(3, store);
    play(flow, 'victory', 1);
    expect(store.saved).toMatchObject({ level: 1, stars: { 0: 3, 1: 2, 2: 1 } });
  });
});
