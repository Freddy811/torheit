/**
 * The game flow (GDD "Core Loop und Level-Ablauf"): one level from start to
 * result, then on to the next level or a restart. The game opens in the main
 * menu (#101); between levels the start screen takes its place.
 *
 *   menu ──startLevel──▶ run
 *   menu ──askReset──▶ confirmReset ──cancelReset / resetProgress──▶ menu
 *
 *   start ──startLevel──▶ run ──enterFinale──▶ finale
 *                          │                    │
 *                          └──── endLevel ──────┘   (outcome known in the logic)
 *                                   │ updateFlow: once the screen has caught up
 *                                   ├── victory ──▶ stairs ──finishStairs──┐
 *                                   └── defeat ──▶ result ◀────────────────┘
 *
 *   result ──nextLevel──▶ start (next level after a victory, same after a defeat)
 *   run / finale / stairs ◀──pause / resume──▶ paused ──toMenu──▶ menu
 *
 * Between `endLevel` and `stairs` or `result` the phase stays `run` or `finale`: the logic
 * already knows the outcome, but the player still sees the last shots land, a
 * contact fight play out or a "−N" rise. The caller reports each frame
 * whether the screen has settled; the next phase comes `RESULT_DELAY` seconds of
 * settled screen later.
 *
 * `stairs` is the bonus stairs after a victory (#33). The step reached, the
 * coin multiplier, is known from `endLevel` on; the phase is only there to show
 * the climb, and ends when the caller says so.
 *
 * Progress (the level to play next) goes through a small `ProgressStore`;
 * `storageProgressStore` puts it into localStorage (GDD "Technik": Speicherstand).
 *
 * Pure logic: no DOM, no Three.js. Transitions that do not apply in the
 * current phase are ignored and return false.
 */

export type Phase = 'menu' | 'confirmReset' | 'start' | 'run' | 'finale' | 'stairs' | 'paused' | 'result';
export type Outcome = 'victory' | 'defeat';

/** GDD: the army starts with the size from the upgrades, at first 1 soldier. */
export const START_ARMY = 1;

/** Seconds of settled screen between the end of a level and the bonus stairs (victory) or the result (defeat). */
export const RESULT_DELAY = 0.8;

/** Where the reached level is kept between visits. */
export interface ProgressStore {
  /**
   * The saved index of the level to play next, or null if there is none (or it
   * is unreadable). May lie past the last level: then all levels are done.
   */
  load(): number | null;
  save(level: number): void;
  /** Whether the one-time hint `id` was shown before (hint.ts). */
  hintSeen(id: string): boolean;
  saveHintSeen(id: string): void;
  /** Deletes everything that is saved, not only the level. */
  clear(): void;
}

export interface GameFlow {
  phase: Phase;
  /** Current level, 0-based. */
  level: number;
  readonly levelCount: number;
  /** Whether there is anything to continue or to reset. */
  hasProgress: boolean;
  /** Army size a level starts with (later from the upgrades). */
  startArmy: number;
  /** Set by `endLevel`; kept through the result. Null while the level is open. */
  outcome: Outcome | null;
  /** Soldiers left when the level ended. */
  armyLeft: number;
  /** Coin multiplier from the bonus stairs, set by a victory; 0 after a defeat and while the level is open. */
  multiplier: number;
  /** Seconds the ended level has been settled on screen. */
  settled: number;
  /** Phase to return to from `paused`. */
  resumePhase: 'run' | 'finale' | 'stairs';
  readonly store: ProgressStore;
}

/**
 * A flow in the main menu, at the saved level (or the first one). Someone who
 * has finished all levels starts over, until a later version has more: then
 * their saved level exists and they go on there.
 */
export function createGameFlow(levelCount: number, store: ProgressStore, startArmy = START_ARMY): GameFlow {
  if (!Number.isInteger(levelCount) || levelCount < 1) {
    throw new RangeError(`level count must be a positive integer, got ${levelCount}`);
  }
  const saved = store.load();
  const level = saved !== null && Number.isInteger(saved) && saved >= 0 && saved < levelCount ? saved : 0;
  return {
    phase: 'menu',
    level,
    levelCount,
    hasProgress: saved !== null,
    startArmy,
    outcome: null,
    armyLeft: 0,
    multiplier: 0,
    settled: 0,
    resumePhase: 'run',
    store,
  };
}

/** menu / start → run: the army begins to run. */
export function startLevel(flow: GameFlow): boolean {
  if (flow.phase !== 'menu' && flow.phase !== 'start') return false;
  flow.phase = 'run';
  flow.outcome = null;
  flow.armyLeft = flow.startArmy;
  flow.multiplier = 0;
  flow.settled = 0;
  return true;
}

/** run → finale: the army reached the finale zone. */
export function enterFinale(flow: GameFlow): boolean {
  if (flow.phase !== 'run' || flow.outcome !== null) return false;
  flow.phase = 'finale';
  return true;
}

/**
 * The logic decided the level (boss down, or army at 0). The phase stays
 * until the screen has caught up (`updateFlow`). A victory saves the next
 * level right away, so a reload during the last effects keeps it.
 * `multiplier`: the step of the bonus stairs `armyLeft` is enough for; the mode
 * knows the rule.
 */
export function endLevel(flow: GameFlow, outcome: Outcome, armyLeft: number, multiplier = 1): boolean {
  if ((flow.phase !== 'run' && flow.phase !== 'finale') || flow.outcome !== null) return false;
  flow.outcome = outcome;
  flow.armyLeft = Math.max(0, armyLeft);
  flow.multiplier = outcome === 'victory' ? multiplier : 0;
  flow.settled = 0;
  if (outcome === 'victory') {
    flow.store.save(flow.level + 1); // past the last level: all done (createGameFlow)
    flow.hasProgress = true;
  }
  return true;
}

/**
 * Call every frame while not paused. `screenSettled` says whether the last
 * effects have played out; once they have for `RESULT_DELAY` seconds, an
 * ended level moves on: to the bonus stairs after a victory, to the result
 * after a defeat. Returns true on that transition.
 */
export function updateFlow(flow: GameFlow, dt: number, screenSettled: boolean): boolean {
  if ((flow.phase !== 'run' && flow.phase !== 'finale') || flow.outcome === null) return false;
  flow.settled = screenSettled ? flow.settled + Math.max(0, dt) : 0;
  if (flow.settled < RESULT_DELAY) return false;
  flow.phase = flow.outcome === 'victory' ? 'stairs' : 'result';
  return true;
}

/** stairs → result: the army stands on its step. */
export function finishStairs(flow: GameFlow): boolean {
  if (flow.phase !== 'stairs') return false;
  flow.phase = 'result';
  return true;
}

/** run / finale / stairs → paused. */
export function pause(flow: GameFlow): boolean {
  if (flow.phase !== 'run' && flow.phase !== 'finale' && flow.phase !== 'stairs') return false;
  flow.resumePhase = flow.phase;
  flow.phase = 'paused';
  return true;
}

/** paused → the phase it was paused in. */
export function resume(flow: GameFlow): boolean {
  if (flow.phase !== 'paused') return false;
  flow.phase = flow.resumePhase;
  return true;
}

/** Esc / P: pause a run, finale or stairs, resume a pause. False when neither applies. */
export function togglePause(flow: GameFlow): boolean {
  return pause(flow) || resume(flow);
}

/**
 * paused → menu: gives up the run, the level has to be built anew. If it was
 * already won (paused during the last effects or on the stairs), the menu offers the next one,
 * which is what has been saved.
 */
export function toMenu(flow: GameFlow): boolean {
  if (flow.phase !== 'paused') return false;
  leaveLevel(flow, 'menu');
  return true;
}

/** menu → confirmReset: ask before deleting the progress, if there is any. */
export function askReset(flow: GameFlow): boolean {
  if (flow.phase !== 'menu' || !flow.hasProgress) return false;
  flow.phase = 'confirmReset';
  return true;
}

/** confirmReset → menu, nothing deleted. */
export function cancelReset(flow: GameFlow): boolean {
  if (flow.phase !== 'confirmReset') return false;
  flow.phase = 'menu';
  return true;
}

/** confirmReset → menu: deletes the whole saved progress, back to the first level. */
export function resetProgress(flow: GameFlow): boolean {
  if (flow.phase !== 'confirmReset') return false;
  flow.store.clear();
  flow.hasProgress = false;
  flow.level = 0;
  flow.phase = 'menu';
  return true;
}

/**
 * The game clock's step for a frame of `rawDt` real seconds: 0 while paused
 * (the logic stands still), else at most `maxDt`. The caller keeps measuring
 * real time through the pause, so the first frame after it is an ordinary
 * one and nothing jumps, not even after a long time in a hidden tab.
 */
export function gameDt(flow: GameFlow, rawDt: number, maxDt: number): number {
  if (flow.phase === 'paused' || !(rawDt > 0)) return 0;
  return Math.min(rawDt, maxDt);
}

/**
 * result → start: after a victory the next level (after the last one the
 * first again, until there are more levels), after a defeat the same one.
 */
export function nextLevel(flow: GameFlow): boolean {
  if (flow.phase !== 'result') return false;
  leaveLevel(flow, 'start');
  return true;
}

function leaveLevel(flow: GameFlow, phase: 'start' | 'menu'): void {
  if (flow.outcome === 'victory') flow.level = (flow.level + 1) % flow.levelCount;
  flow.phase = phase;
  flow.outcome = null;
  flow.multiplier = 0;
  flow.settled = 0;
}

/** The part of the Web Storage API the progress store needs. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const PROGRESS_KEY = 'torheit.progress';

/**
 * The game had 10 levels at first and saved level 0 after the last one (#39).
 * Nothing else ever saved a 0, so it means "all 10 done": go on with the 11th.
 */
const LEVELS_BEFORE_39 = 10;

/**
 * Keeps the progress as JSON (`{"level": 2, "hints": ["shootingGate"]}`, each
 * part only once there is something to keep) under `key`, so coins and upgrades
 * can join it later. Saving one part leaves the others alone. Never throws: without storage (private mode,
 * blocked cookies) or with an unreadable value it behaves as "no progress".
 */
export function storageProgressStore(storage: KeyValueStorage | null, key = PROGRESS_KEY): ProgressStore {
  const read = (): { level?: unknown; hints?: unknown } => {
    try {
      const saved: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
      return typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved : {};
    } catch {
      return {};
    }
  };
  const write = (part: { level: number } | { hints: string[] }): void => {
    try {
      storage?.setItem(key, JSON.stringify({ ...read(), ...part }));
    } catch {
      // Storage full or blocked: the game goes on, only the progress is not kept.
    }
  };
  const hints = (): string[] => {
    const saved = read().hints;
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  };
  return {
    load() {
      const { level } = read();
      if (level === 0) return LEVELS_BEFORE_39;
      return typeof level === 'number' && Number.isInteger(level) && level > 0 ? level : null;
    },
    save(level) {
      write({ level });
    },
    hintSeen(id) {
      return hints().includes(id);
    },
    saveHintSeen(id) {
      const seen = hints();
      if (!seen.includes(id)) write({ hints: [...seen, id] });
    },
    clear() {
      try {
        storage?.removeItem(key);
      } catch {
        // Blocked storage: there is nothing saved to delete either.
      }
    },
  };
}

/** In-memory store, for tests and as a fallback. */
export function memoryProgressStore(level: number | null = null): ProgressStore & { saved: number | null } {
  const hints = new Set<string>();
  return {
    saved: level,
    load() {
      return this.saved;
    },
    save(next) {
      this.saved = next;
    },
    hintSeen(id) {
      return hints.has(id);
    },
    saveHintSeen(id) {
      hints.add(id);
    },
    clear() {
      this.saved = null;
      hints.clear();
    },
  };
}
