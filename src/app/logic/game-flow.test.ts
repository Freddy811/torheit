import { describe, expect, it } from 'vitest';
import {
  RESULT_DELAY,
  START_ARMY,
  askReset,
  cancelReset,
  createGameFlow,
  endLevel,
  enterFinale,
  finishStairs,
  gameDt,
  memoryProgressStore,
  nextLevel,
  pause,
  resetProgress,
  resume,
  startLevel,
  storageProgressStore,
  toMenu,
  togglePause,
  updateFlow,
  type GameFlow,
  type KeyValueStorage,
} from './game-flow.ts';

const DT = 1 / 60;

/** Runs frames of settled screen until the result shows (or gives up). */
function settle(flow: GameFlow, seconds = RESULT_DELAY + 0.1): void {
  for (let t = 0; t < seconds && flow.phase !== 'result'; t += DT) {
    updateFlow(flow, DT, true);
    finishStairs(flow);
  }
}

function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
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
    const flow = createGameFlow(3, memoryProgressStore(2));
    expect(flow.level).toBe(2);
    expect(flow.hasProgress).toBe(true);
  });

  it('starts over when all levels are done, and ignores broken values', () => {
    expect(createGameFlow(3, memoryProgressStore(3))).toMatchObject({ level: 0, hasProgress: true });
    expect(createGameFlow(3, memoryProgressStore(7)).level).toBe(0);
    expect(createGameFlow(3, memoryProgressStore(-1)).level).toBe(0);
    expect(createGameFlow(3, memoryProgressStore(1.5)).level).toBe(0);
  });

  it('needs at least one level', () => {
    expect(() => createGameFlow(0, memoryProgressStore())).toThrow(RangeError);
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

describe('result → next level or restart', () => {
  it('after a victory goes on to the next level and saves it', () => {
    const store = memoryProgressStore();
    const flow = createGameFlow(3, store);
    startLevel(flow);
    enterFinale(flow);
    endLevel(flow, 'victory', 3);
    expect(store.saved).toBe(1); // saved as soon as it is won
    settle(flow);
    expect(nextLevel(flow)).toBe(true);
    expect(flow.phase).toBe('start');
    expect(flow.level).toBe(1);
    expect(flow.outcome).toBeNull();
  });

  it('after a defeat restarts the same level and saves nothing', () => {
    const store = memoryProgressStore(1);
    const flow = createGameFlow(3, store);
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    settle(flow);
    nextLevel(flow);
    expect(flow.phase).toBe('start');
    expect(flow.level).toBe(1);
    expect(store.saved).toBe(1);
  });

  it('after the last level starts over at the first', () => {
    const store = memoryProgressStore(2);
    const flow = createGameFlow(3, store);
    startLevel(flow);
    endLevel(flow, 'victory', 1);
    settle(flow);
    nextLevel(flow);
    expect(flow.level).toBe(0);
    // Saved is that all are done: a version with more levels goes on with the first new one.
    expect(store.saved).toBe(3);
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
    const flow = createGameFlow(3, memoryProgressStore(1));
    expect(startLevel(flow)).toBe(true);
    expect(flow.phase).toBe('run');
    expect(flow.level).toBe(1);
  });

  it('is reached from the pause only and gives up the run', () => {
    const store = memoryProgressStore(1);
    const flow = createGameFlow(3, store);
    expect(toMenu(flow)).toBe(false);
    startLevel(flow);
    expect(toMenu(flow)).toBe(false);
    enterFinale(flow);
    pause(flow);
    expect(toMenu(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(1);
    expect(store.saved).toBe(1);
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
    const storage = fakeStorage({ k: '{"level":2,"coins":500}', other: 'x' });
    const flow = createGameFlow(3, storageProgressStore(storage, 'k'));
    expect(resetProgress(flow)).toBe(false); // not without asking
    expect(askReset(flow)).toBe(true);
    expect(flow.phase).toBe('confirmReset');
    expect(resetProgress(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(0);
    expect(flow.hasProgress).toBe(false);
    expect(storage.data).toEqual({ other: 'x' });
    expect(createGameFlow(3, storageProgressStore(storage, 'k')).level).toBe(0);
  });

  it('keeps everything when cancelled', () => {
    const store = memoryProgressStore(2);
    const flow = createGameFlow(3, store);
    expect(cancelReset(flow)).toBe(false);
    askReset(flow);
    expect(cancelReset(flow)).toBe(true);
    expect(flow.phase).toBe('menu');
    expect(flow.level).toBe(2);
    expect(store.saved).toBe(2);
  });

  it('does not start a level while asking', () => {
    const flow = createGameFlow(3, memoryProgressStore(2));
    askReset(flow);
    expect(startLevel(flow)).toBe(false);
    expect(togglePause(flow)).toBe(false);
  });

  it('is only offered in the menu and with progress', () => {
    expect(askReset(createGameFlow(3, memoryProgressStore()))).toBe(false);
    const flow = createGameFlow(3, memoryProgressStore(1));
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

describe('storageProgressStore', () => {
  it('saves and loads the level as JSON', () => {
    const storage = fakeStorage();
    const store = storageProgressStore(storage, 'k');
    expect(store.load()).toBeNull();
    store.save(4);
    expect(storage.data['k']).toBe('{"level":4}');
    expect(store.load()).toBe(4);
  });

  it('takes someone who finished the first 10 levels, when there were no more, to level 11', () => {
    const store = storageProgressStore(fakeStorage({ k: '{"level":0}' }), 'k');
    expect(createGameFlow(20, store).level).toBe(10);
  });

  it('remembers hints next to the level, in either order, until everything is cleared', () => {
    const storage = fakeStorage({ k: '{"level":10}' }); // saved before there were hints
    const store = storageProgressStore(storage, 'k');
    expect(store.hintSeen('a')).toBe(false);
    store.saveHintSeen('a');
    store.saveHintSeen('a');
    expect(store.load()).toBe(10);
    store.save(11);
    expect(storage.data['k']).toBe('{"level":11,"hints":["a"]}');
    expect([store.hintSeen('a'), store.hintSeen('b')]).toEqual([true, false]);
    store.clear();
    expect(store.hintSeen('a')).toBe(false);
  });

  it('keeps a hint without any progress, and is not confused by broken hints', () => {
    const storage = fakeStorage();
    storageProgressStore(storage, 'k').saveHintSeen('a');
    expect(storageProgressStore(storage, 'k').load()).toBeNull();
    expect(storageProgressStore(fakeStorage({ k: '{"level":3,"hints":"a"}' }), 'k').hintSeen('a')).toBe(false);
  });

  it('treats broken or foreign values as no progress', () => {
    for (const raw of ['nope', '{"level":"2"}', '{"level":-3}', 'null', '{}']) {
      expect(storageProgressStore(fakeStorage({ k: raw }), 'k').load()).toBeNull();
    }
  });

  it('never throws when the storage is missing or blocked', () => {
    const blocked: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(storageProgressStore(blocked).load()).toBeNull();
    expect(() => storageProgressStore(blocked).save(1)).not.toThrow();
    expect(storageProgressStore(null).load()).toBeNull();
    expect(() => storageProgressStore(null).save(1)).not.toThrow();
    expect(storageProgressStore(blocked).hintSeen('a')).toBe(false);
    expect(() => storageProgressStore(blocked).saveHintSeen('a')).not.toThrow();
    expect(() => storageProgressStore(blocked).clear()).not.toThrow();
    expect(() => storageProgressStore(null).clear()).not.toThrow();
  });
});
