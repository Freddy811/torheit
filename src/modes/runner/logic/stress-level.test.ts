import { describe, expect, it } from 'vitest';
import { GROUP_MAX_FIGURES, groupFigures } from '../../../core/logic/enemies.ts';
import { MAX_FIGURES } from '../../../core/logic/formation.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { LEVELS, RUN_SPEED } from './levels.ts';
import { STRESS_LEVEL } from './stress-level.ts';
import { trackEnemies } from './track.ts';

const DT = 1 / 60;
const CONFIG = { speed: RUN_SPEED, margin: 0.25, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };
/** Groups further ahead of the army than this are not drawn (enemies-view.ts). */
const VIEW_AHEAD = 100;

describe('the stress scene', () => {
  it('keeps the full load for a minute', () => {
    const level = createLevelRun(STRESS_LEVEL.track, STRESS_LEVEL.startArmy, 'machineGun', STRESS_LEVEL.boss, CONFIG);
    const starts = trackEnemies(STRESS_LEVEL.track).map((g) => g.count);
    let seconds = 0;
    let idle = 0;
    let figures = 0;
    let smallest = Infinity;
    let frames = 0;
    while (!level.enteredFinale && seconds < 120) {
      stepLevel(level, DT, 0);
      seconds += DT;
      expect(level.contacts.length + level.bounces.length).toBe(0);
      smallest = Math.min(smallest, level.army.count);
      if (seconds < 3) continue; // the meter's warm-up
      frames++;
      if (level.hits.length === 0) idle++;
      level.field.enemies.forEach((g, i) => {
        if (g.count > 0 && g.z - level.army.distance <= VIEW_AHEAD) figures += groupFigures(g.count, starts[i]!);
      });
    }
    expect(seconds).toBeGreaterThan(55);
    expect(seconds).toBeLessThan(65);
    expect(smallest).toBeGreaterThanOrEqual(MAX_FIGURES);
    expect(idle / frames).toBeLessThan(0.15); // hardly a pause in the shooting
    expect(figures / frames).toBeGreaterThan(3 * GROUP_MAX_FIGURES);
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(STRESS_LEVEL);
  });
});
