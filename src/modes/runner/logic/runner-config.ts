/**
 * The runner's settings for `createLevelRun`: one place for the game
 * (runner.ts), the level checker (level-check.ts) and the balancing tests, so
 * they all play by the same rules.
 */

import { FORMATION_SPACING } from '../../../core/logic/formation.ts';
import type { LevelRunConfig } from './level-run.ts';

/** Forward speed of the army in track units per second. */
export const RUN_SPEED = 10;

export const RUNNER_CONFIG: LevelRunConfig = {
  speed: RUN_SPEED,
  margin: 0.25, // keeps the outer figures' bodies on the bridge
  spacing: FORMATION_SPACING,
  maxHalfWidth: 2.2, // the drawn army's width (ARMY_MAX_HALF_WIDTH, army-view.ts); checked by level-check.test.ts
  enemyHoming: 2.5,
};

/** Seconds a player needs to change sides before an obstacle or a gate, for level data and the level checker. */
export const DODGE_SECONDS = 0.5;
/** Kept free between an obstacle and the army passing it: the army only glides towards its place. */
export const DODGE_SLACK = 0.1;
