/**
 * Plays one route of a level like a player and watches what the level checker
 * does not: how long nothing happens (GDD "Aufbau einer Strecke") and whether
 * someone who dodges every obstacle loses soldiers all the same (#135). For the
 * level generator and the balancing tests.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { glideX, isGliding, type GateRow, type GateWay, type GlidingGate } from '../../../core/logic/gate-pairs.ts';
import { STARTING_WEAPON } from '../../../core/logic/weapons.ts';
import { besideObstacles } from './level-check.ts';
import type { Level } from './level-format.ts';
import { createLevelRun, stepLevel, type LevelRun } from './level-run.ts';
import { RUNNER_CONFIG } from './runner-config.ts';

/** On a route that wins, never more seconds than this pass without anything the player notices. */
export const MAX_GAP_SECONDS = 3;

const FRAME = 1 / 60;
/** How far to the side of the middle the army runs. */
export const PLAY_LANE = 1.5;

/** The half of the bridge a gliding gate is on as the army gets there: −1 left, 1 right. */
export const glideSide = (row: GlidingGate): number => Math.sign(glideX(row, row.distance / RUNNER_CONFIG.speed));

/** The half of the bridge the army has to be on to take `way`: −1 left, 1 right. */
export function sideOf(row: GateRow, way: GateWay): number {
  if (isGliding(row)) return way === 'through' ? glideSide(row) : -glideSide(row);
  return way === 'left' ? -1 : 1;
}

/**
 * True if the last step brought something the player notices: a gate, a
 * target shot down, a fight, a volley that lands, a bounce, the finale, a boss strike or the end.
 * Shots at a target that still stands do not count.
 */
export function somethingHappened(level: LevelRun): boolean {
  return (
    level.gateEvents.some((e) => e.type === 'gate') ||
    level.hits.some((h) => h.destroyed) ||
    level.contacts.length + level.arrowHits.length + level.bounces.length + level.strikes.length > 0 ||
    level.enteredFinale ||
    level.outcome !== null
  );
}

export interface Replay {
  readonly outcome: LevelRun['outcome'];
  /** Soldiers left at the end. */
  readonly army: number;
  /** The most seconds in a row in which nothing happened. */
  readonly longestGap: number;
  /** Soldiers lost to obstacles, though the player dodges them. */
  readonly obstacleLosses: number;
}

/** Plays `route` to its end. */
export function replay(data: Level, route: readonly GateWay[]): Replay {
  const level = createLevelRun(data.track, data.startArmy, STARTING_WEAPON, data.boss, RUNNER_CONFIG);
  const sides = route.map((way, i) => sideOf(level.gatePairs[i]!, way));
  let gap = 0;
  let longestGap = 0;
  let obstacleLosses = 0;
  while (level.outcome === null && gap < 60) {
    const next = level.gatePairs.findIndex((p) => p.distance >= level.army.distance);
    const x = next < 0 ? 0 : sides[next]! * PLAY_LANE;
    stepLevel(level, FRAME, () => besideObstacles(level, x));
    gap += FRAME;
    longestGap = Math.max(longestGap, gap);
    for (const h of level.obstacleHits) obstacleLosses += h.lost;
    if (somethingHappened(level)) gap = 0;
  }
  return { outcome: level.outcome, army: level.army.count, longestGap, obstacleLosses };
}
