/**
 * The level checker (#38, GDD "Level-Design und Schwierigkeit"): plays every
 * gate route of a level without rendering and tells the best one, what is left
 * of the army and whether the level can be won at all.
 *
 * It does not estimate firepower from distances and speeds: it plays the real
 * game logic (`stepLevel`) with the game's own settings and steering inertia.
 * Who falls in a fight can hang on a single soldier (#117), so a simplified
 * calculation would reach other verdicts than the game. To be fast enough for
 * the generator (#39), routes share their way up to the gate where they part:
 * the state is copied there instead of playing each route from the start.
 *
 * The only assumptions are about the player:
 *
 * - They hold the army in the middle of the half of the bridge that belongs
 *   to the chosen gate, or as close to it as the army's width allows. Before
 *   the first decision the army runs in the centre; after the last gate it
 *   stays on its side.
 * - They change sides right after the previous gate, for the first gate right
 *   at the start. That is the earliest moment possible, so a shooting gate gets
 *   all the shots it can get. `switchLead` makes the player decide later: only
 *   that many seconds before the gate. A gate comes into range 3 s ahead, so
 *   below that a change of sides costs hits.
 * - They dodge obstacles (#31): half a second before one that stands in the way
 *   they steer just far enough aside, and back once the army is past it. In
 *   the last half second before a gate the gate comes first: if it cannot be
 *   reached on the free side, the army runs through the obstacle and pays.
 * - They do nothing cleverer: no dodging a crate on the way to a gate, no
 *   swapping sides to let shots pass a shooting gate.
 *
 * So "can be won" is certain, these inputs win the real game. "Cannot be won"
 * means that no plain route wins; a trickier one might.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { GatePair, GateSide } from '../../../core/logic/gate-pairs.ts';
import { formationFor } from '../../../core/logic/formation.ts';
import { STEER_RESPONSIVENESS, stepSteering, type SteeringState } from '../../../core/logic/steering.ts';
import { NO_BOOST, STARTING_WEAPON, type WeaponBoost, type WeaponId } from '../../../core/logic/weapons.ts';
import { FIGURE_RADIUS } from '../../../core/logic/obstacles.ts';
import type { Level } from './level-format.ts';
import { LOGIC_STEP, createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { DODGE_SECONDS, DODGE_SLACK, RUNNER_CONFIG } from './runner-config.ts';
import { lateralLimit, type Track } from './track.ts';

export interface CheckOptions {
  /** Soldiers at the start. Default: the level's own. */
  readonly startArmy?: number;
  /** Default: the pistol. */
  readonly startWeapon?: WeaponId;
  /** What upgrades add to every weapon (#36). Default: nothing. */
  readonly boost?: WeaponBoost;
  /**
   * The player changes sides this many seconds before a gate, but never
   * before the previous one. Default `Infinity`: right after the previous gate.
   */
  readonly switchLead?: number;
}

/**
 * How a route ended. Not every route is playable: `missed` means the army came
 * through the other gate, because `switchLead` was too short to get across or
 * the divider (`splitX`) is out of a wide army's reach; army and seconds are
 * those at that gate. `timeout`: still undecided after `MAX_SECONDS`.
 */
export type RouteOutcome = 'victory' | 'defeat' | 'missed' | 'timeout';

export interface RouteResult {
  /** The gate taken at each pair, in track order. */
  readonly sides: readonly GateSide[];
  readonly outcome: RouteOutcome;
  /** Soldiers left at the end. */
  readonly army: number;
  /** Seconds from the start to the end, boss fight included. */
  readonly seconds: number;
}

export interface LevelCheck {
  /** True if at least one route wins. */
  readonly beatable: boolean;
  /** The victory with the most soldiers left (the first of equals), or null if no route wins. */
  readonly best: RouteResult | null;
  /** Number of routes that win. */
  readonly wins: number;
  /** All 2^n routes, one per combination of sides. */
  readonly routes: readonly RouteResult[];
}

/** A route that takes longer than this counts as not won. */
export const MAX_SECONDS = 300;
/** Most logic steps played in one go. */
const MAX_CHUNK = 60;

/** A level being played; copied as a whole where routes part. */
interface Play {
  readonly level: LevelRun;
  readonly steering: SteeringState;
  /** Logic steps played until the level was decided. */
  steps: number;
}

/** Plays every gate route of `level` (2^gate pairs) and returns all results with the best one. */
export function checkLevel(level: Level, options: CheckOptions = {}): LevelCheck {
  const { startArmy = level.startArmy, startWeapon = STARTING_WEAPON, boost = NO_BOOST, switchLead = Infinity } = options;
  if (!(switchLead >= 0)) throw new RangeError(`switchLead must be non-negative, got ${switchLead}`);

  const run = createLevelRun(level.track, startArmy, startWeapon, level.boss, RUNNER_CONFIG, boost);
  const pairs = run.gatePairs;
  const routes: RouteResult[] = [];

  /** Ends the routes that start with `sides`: what would have come after a lost level makes no difference. */
  const finish = (play: Play, sides: readonly GateSide[], outcome: RouteOutcome): void => {
    if (sides.length < pairs.length) {
      for (const side of ['left', 'right'] as const) finish(play, [...sides, side], outcome);
      return;
    }
    routes.push({ sides, outcome, army: play.level.army.count, seconds: play.steps * LOGIC_STEP });
  };

  /** Plays on from right behind the last gate in `sides`, where the army is held at `x`. */
  const explore = (play: Play, sides: readonly GateSide[], x: number): void => {
    const pair = pairs[sides.length];
    if (!pair) {
      playUntil(play, Infinity, x);
      finish(play, sides, play.level.outcome ?? 'timeout');
      return;
    }
    const early = playUntil(play, pair.distance - switchLead * RUNNER_CONFIG.speed, x);
    if (play.level.outcome) return finish(play, sides, play.level.outcome);

    for (const side of ['left', 'right'] as const) {
      const next = side === 'left' ? structuredClone(play) : play;
      const lane = laneX(level.track, pair, side);
      const taken = playUntil(next, pair.distance, lane, { pair, side }) ?? early;
      const route = [...sides, side];
      if (taken !== undefined && taken !== side) finish(next, route, 'missed');
      else if (next.level.outcome) finish(next, route, next.level.outcome);
      else explore(next, route, lane);
    }
  };

  explore({ level: run, steering: { x: 0, targetX: 0 }, steps: 0 }, [], 0);

  let best: RouteResult | null = null;
  let wins = 0;
  for (const route of routes) {
    if (route.outcome !== 'victory') continue;
    wins++;
    if (!best || route.army > best.army) best = route;
  }
  return { beatable: best !== null, best, wins, routes };
}

/**
 * Plays until the army is at or past `distance`, the level is decided or the
 * time is up, with the army steered to `x`, around obstacles, and through the
 * gate `goal` if there is one. Returns the side on which it went
 * through a gate on the way, if any.
 */
function playUntil(play: Play, distance: number, x: number, goal?: Goal): GateSide | undefined {
  const { level, steering } = play;
  const { army } = level;
  let taken: GateSide | undefined;
  const steer = (dt: number): number => {
    play.steps++;
    steering.targetX = aim(level, x, goal);
    stepSteering(steering, dt, { halfWidth: reachX(level), responsiveness: STEER_RESPONSIVENESS });
    return steering.x;
  };
  while (level.outcome === null && army.distance < distance && play.steps * LOGIC_STEP < MAX_SECONDS) {
    // Never more than the last step beyond `distance`: that is where the side changes.
    const left = Math.ceil((distance - army.distance) / (RUNNER_CONFIG.speed * LOGIC_STEP));
    stepLevel(level, Math.max(1, Math.min(MAX_CHUNK, left)) * LOGIC_STEP, steer);
    for (const e of level.gateEvents) if (e.type === 'gate') taken = e.side;
  }
  return taken;
}

/** The gate the player wants to go through next. */
interface Goal {
  readonly pair: GatePair;
  readonly side: GateSide;
}

/** Where the player steers who wants to be at `x`: there, or beside the obstacles in the way. */
function aim(level: LevelRun, x: number, goal?: Goal): number {
  if (level.obstacles.length === 0) return x;
  const beside = dodge(level, x);
  if (beside === x || !goal) return beside;
  const { pair, side } = goal;
  if (pair.distance - level.army.distance > RUNNER_CONFIG.speed * DODGE_SECONDS) return beside;
  const past = beside - (pair.splitX ?? 0);
  return (side === 'left' ? -past : past) > DODGE_SLACK ? beside : x;
}

/** The place nearest to `x` at which no obstacle near the army touches it, or `x` if there is none. */
function dodge(level: LevelRun, x: number): number {
  const { army } = level;
  const formation = formationFor(RUNNER_CONFIG.spacing, RUNNER_CONFIG.maxHalfWidth);
  const front = army.distance + formation.halfLength(army.count) + FIGURE_RADIUS + RUNNER_CONFIG.speed * DODGE_SECONDS;
  let left = Infinity;
  let right = -Infinity;
  let places = army.count;
  for (const state of level.obstacles) {
    if (state.status === 'passed') continue;
    const rect = state.reach;
    if (front < rect.distance - rect.depth / 2) continue;
    left = Math.min(left, rect.x - rect.width / 2);
    right = Math.max(right, rect.x + rect.width / 2);
    places = Math.max(places, state.places);
  }
  const room = formation.halfWidth(places) + FIGURE_RADIUS + DODGE_SLACK;
  if (x <= left - room || x >= right + room) return x;
  const reach = reachX(level);
  const ways = [left - room, right + room].filter((way) => Math.abs(way) <= reach);
  if (ways.length === 0) return x;
  return ways.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
}

/** How far the player can steer the army centre to each side, as in runner.ts. */
function reachX({ army, track }: LevelRun): number {
  const { margin, spacing, maxHalfWidth } = RUNNER_CONFIG;
  return lateralLimit(track, margin + formationFor(spacing, maxHalfWidth).halfWidth(army.count));
}

/** The middle of the part of the bridge that belongs to one gate of a pair. */
function laneX(track: Track, pair: GatePair, side: GateSide): number {
  const edge = side === 'left' ? -track.width / 2 : track.width / 2;
  return ((pair.splitX ?? 0) + edge) / 2;
}
