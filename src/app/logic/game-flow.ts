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
 *   result ──openShop──▶ shop ──closeShop──▶ start (the same as with nextLevel)
 *   menu ──openShop──▶ shop ──closeShop──▶ menu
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
 * Upgrades (#36) are bought with `buyUpgrade` in the shop (#37). Every way out
 * of it goes through `closeShop`, after which the caller builds the level anew,
 * so they count from the next level start on.
 *
 * Defeats are counted per level until it is won (#40): from the third on the
 * hordes get smaller there (defeat-help.ts). Leaving for the menu is no defeat.
 *
 * A victory also gives 1 to 3 stars (#49); the best result of each level is kept (stars.ts).
 *
 * Progress (the level to play next, the coins, the upgrades, the defeats, the stars) goes through a small
 * `ProgressStore` (save.ts), which puts it into localStorage.
 *
 * Pure logic: no DOM, no Three.js. Transitions that do not apply in the
 * current phase are ignored and return false.
 */

import { levelCoins } from '../../core/logic/coins.ts';
import { buyStep, upgradeEffects, type UpgradeId, type UpgradeSteps } from '../../core/logic/upgrades.ts';
import { addDefeat, clearDefeats, type DefeatCounts } from './defeat-help.ts';
import type { ProgressStore } from './save.ts';
import { addStars, type StarCounts } from './stars.ts';

export type Phase = 'menu' | 'confirmReset' | 'start' | 'run' | 'finale' | 'stairs' | 'paused' | 'result' | 'shop';
export type Outcome = 'victory' | 'defeat';

/** GDD: the army starts with the size from the upgrades, at first 1 soldier. */
export const START_ARMY = 1;

/** Seconds of settled screen between the end of a level and the bonus stairs (victory) or the result (defeat). */
export const RESULT_DELAY = 0.8;

export interface GameFlow {
  phase: Phase;
  /** Current level, 0-based. */
  level: number;
  readonly levelCount: number;
  /** Set by `jumpToLevel`: victories no longer lower the saved level. */
  jumped: boolean;
  /** Whether there is anything to continue or to reset. */
  hasProgress: boolean;
  /** Army size a level starts with, upgrades included; the caller sets it with every level it builds. */
  startArmy: number;
  /** Set by `endLevel`; kept through the result. Null while the level is open. */
  outcome: Outcome | null;
  /** Soldiers left when the level ended. */
  armyLeft: number;
  /** Coin multiplier from the bonus stairs, set by a victory; 0 after a defeat and while the level is open. */
  multiplier: number;
  /** All coins in hand, those won in this level included. */
  coins: number;
  /** Coins won in this level; set by a victory, 0 after a defeat and while the level is open. */
  coinsWon: number;
  /** Steps bought per upgrade, as saved; read them with upgrades.ts. */
  upgrades: UpgradeSteps;
  /** Coin bonus in percent, from the upgrades. */
  coinBonus: number;
  /** Defeats per level since its last victory, this one included. */
  defeats: DefeatCounts;
  /** Best stars per level, this one included. */
  stars: StarCounts;
  /** Stars won in this level; set by a victory, 0 after a defeat and while the level is open. */
  starsWon: number;
  /** Seconds the ended level has been settled on screen. */
  settled: number;
  /** Phase to return to from `paused`. */
  resumePhase: 'run' | 'finale' | 'stairs';
  /** Where the shop was opened. */
  shopFrom: 'menu' | 'result';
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
  const next = saved.level;
  const level = next !== null && Number.isInteger(next) && next >= 0 && next < levelCount ? next : 0;
  return {
    phase: 'menu',
    level,
    levelCount,
    jumped: false,
    hasProgress: next !== null || saved.coins > 0 || Object.keys(saved.upgrades).length > 0,
    startArmy,
    outcome: null,
    armyLeft: 0,
    multiplier: 0,
    coins: saved.coins,
    coinsWon: 0,
    upgrades: saved.upgrades,
    coinBonus: upgradeEffects(saved.upgrades).coinBonus,
    defeats: saved.defeats,
    stars: saved.stars,
    starsWon: 0,
    settled: 0,
    resumePhase: 'run',
    shopFrom: 'menu',
    store,
  };
}

/**
 * Opens `level` instead of the saved one (`?level=N`). Trying out an early
 * level must not cost the progress: from here on a victory only saves its next
 * level if that is further than what is saved.
 */
export function jumpToLevel(flow: GameFlow, level: number): void {
  flow.level = Math.min(Math.max(0, level), flow.levelCount - 1);
  flow.jumped = true;
}

/** menu / start → run: the army begins to run. */
export function startLevel(flow: GameFlow): boolean {
  if (flow.phase !== 'menu' && flow.phase !== 'start') return false;
  flow.phase = 'run';
  flow.outcome = null;
  flow.armyLeft = flow.startArmy;
  flow.multiplier = 0;
  flow.coinsWon = 0;
  flow.starsWon = 0;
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
 * until the screen has caught up (`updateFlow`). A victory pays its coins and
 * stars and saves them with the next level right away, so that a reload or leaving for
 * the menu during the last effects or on the stairs keeps them all. A defeat is counted
 * and saved right away, too.
 * `multiplier`: the step of the bonus stairs `armyLeft` is enough for, `stars`:
 * what the victory is worth (1 to 3); the mode knows both rules.
 */
export function endLevel(flow: GameFlow, outcome: Outcome, armyLeft: number, multiplier = 1, stars = 1): boolean {
  if ((flow.phase !== 'run' && flow.phase !== 'finale') || flow.outcome !== null) return false;
  flow.outcome = outcome;
  flow.armyLeft = Math.max(0, armyLeft);
  flow.multiplier = outcome === 'victory' ? multiplier : 0;
  flow.settled = 0;
  if (outcome === 'victory') {
    flow.coinsWon = levelCoins(flow.level, flow.multiplier, flow.coinBonus);
    flow.coins += flow.coinsWon;
    flow.starsWon = stars;
    flow.stars = addStars(flow.stars, flow.level, stars);
    flow.defeats = clearDefeats(flow.defeats, flow.level);
    const next = flow.level + 1; // past the last level: all done (createGameFlow)
    const level = flow.jumped ? Math.max(next, flow.store.load().level ?? 0) : next;
    flow.store.save({ level, coins: flow.coins, defeats: flow.defeats, stars: flow.stars });
    flow.hasProgress = true;
  } else {
    flow.defeats = addDefeat(flow.defeats, flow.level);
    flow.store.save({ defeats: flow.defeats });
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

/** confirmReset → menu: deletes the whole saved progress, coins, upgrades, defeats and stars too, back to the first level. */
export function resetProgress(flow: GameFlow): boolean {
  if (flow.phase !== 'confirmReset') return false;
  flow.store.clear();
  flow.hasProgress = false;
  flow.level = 0;
  flow.coins = 0;
  flow.upgrades = {};
  flow.coinBonus = 0;
  flow.defeats = {};
  flow.stars = {};
  flow.phase = 'menu';
  return true;
}

/** menu / result → shop. The menu has it only with progress: before that there is nothing to spend. */
export function openShop(flow: GameFlow): boolean {
  if (flow.phase !== 'result' && !(flow.phase === 'menu' && flow.hasProgress)) return false;
  flow.shopFrom = flow.phase;
  flow.phase = 'shop';
  return true;
}

/**
 * shop → menu if it was opened there, else → start, on to the same level as
 * without the shop. Either way the caller has to build the level (anew), or
 * what was bought would only count one level later.
 */
export function closeShop(flow: GameFlow): boolean {
  if (flow.phase !== 'shop') return false;
  if (flow.shopFrom === 'menu') flow.phase = 'menu';
  else leaveLevel(flow, 'start');
  return true;
}

/**
 * Buys the next step of an upgrade and saves it together with the coins left.
 * Only in the shop. False, and nothing changed, if there are too few coins or
 * no step left.
 */
export function buyUpgrade(flow: GameFlow, id: UpgradeId): boolean {
  if (flow.phase !== 'shop') return false;
  const bought = buyStep(flow.coins, flow.upgrades, id);
  if (!bought) return false;
  flow.coins = bought.coins;
  flow.upgrades = bought.upgrades;
  flow.coinBonus = upgradeEffects(bought.upgrades).coinBonus;
  flow.store.save(bought);
  flow.hasProgress = true;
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

/** The level to play after the current one: the next after a victory, else the same. */
export function levelAfter(flow: Pick<GameFlow, 'outcome' | 'level' | 'levelCount'>): number {
  return flow.outcome === 'victory' ? (flow.level + 1) % flow.levelCount : flow.level;
}

function leaveLevel(flow: GameFlow, phase: 'start' | 'menu'): void {
  flow.level = levelAfter(flow);
  flow.phase = phase;
  flow.outcome = null;
  flow.multiplier = 0;
  flow.coinsWon = 0;
  flow.starsWon = 0;
  flow.settled = 0;
}
