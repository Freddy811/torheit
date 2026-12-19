/**
 * The runner's settings for `createLevelRun`: one place for the game
 * (runner.ts), the level checker (level-check.ts) and the balancing tests, so
 * they all play by the same rules.
 */

import { FORMATION_SPACING } from '../../../core/logic/formation.ts';
import type { LevelRunConfig } from './level-run.ts';
import { RUN_SPEED } from './level-plan.ts';

export const RUNNER_CONFIG: LevelRunConfig = {
  speed: RUN_SPEED, // track units per second
  margin: 0.25, // keeps the outer figures' bodies on the bridge
  spacing: FORMATION_SPACING,
  maxHalfWidth: 2.2, // the drawn army's width (ARMY_MAX_HALF_WIDTH, army-view.ts); checked by level-check.test.ts
  enemyHoming: 2.5,
};
