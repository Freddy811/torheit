import { describe, expect, it } from 'vitest';
import {
  RESULT_DELAY,
  START_ARMY,
  createGameFlow,
  endLevel,
  enterFinale,
  gameDt,
  memoryProgressStore,
  nextLevel,
  pause,
  resume,
  startLevel,
  storageProgressStore,
  togglePause,
  updateFlow,
  type GameFlow,
  type KeyValueStorage,
} from './game-flow.ts';

const DT = 1 / 60;

/** Runs frames of settled screen until the result shows (or gives up). */
function settle(flow: GameFlow, seconds = RESULT_DELAY + 0.1): void {
  for (let t = 0; t < seconds && flow.phase !== 'result'; t += DT) updateFlow(flow, DT, true);
}

function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('createGameFlow', () => {
  it('begins in the start phase of the first level with an army of 1', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(flow.phase).toBe('start');
    expect(flow.level).toBe(0);
    expect(flow.startArmy).toBe(START_ARMY);
    expect(START_ARMY).toBe(1);
  });

  it('continues at the saved level', () => {
    expect(createGameFlow(3, memoryProgressStore(2)).level).toBe(2);
  });

  it('clamps a saved level beyond the last one and ignores broken values', () => {
    expect(createGameFlow(3, memoryProgressStore(7)).level).toBe(2);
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
    expect(enterFinale(flow)).toBe(false); // still at the start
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
    expect(flow.phase).toBe('result');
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
    expect(endLevel(flow, 'victory', 1)).toBe(false); // start phase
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
    expect(store.saved).toBe(0);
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
    expect(reloaded.phase).toBe('start');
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

  it('cannot pause at the start or on the result, nor resume without a pause', () => {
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

  it('does nothing on the start and result screens', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(togglePause(flow)).toBe(false);
    expect(flow.phase).toBe('start');
    startLevel(flow);
    endLevel(flow, 'defeat', 0);
    settle(flow);
    expect(togglePause(flow)).toBe(false);
    expect(flow.phase).toBe('result');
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
    };
    expect(storageProgressStore(blocked).load()).toBeNull();
    expect(() => storageProgressStore(blocked).save(1)).not.toThrow();
    expect(storageProgressStore(null).load()).toBeNull();
    expect(() => storageProgressStore(null).save(1)).not.toThrow();
  });
});
