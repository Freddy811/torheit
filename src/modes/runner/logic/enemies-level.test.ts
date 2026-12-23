import { describe, expect, it } from 'vitest';
import { ENEMIES_LEVEL } from './enemies-level.ts';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { trackEnemies } from './track.ts';

const groups = trackEnemies(ENEMIES_LEVEL.track);

/** Plays with the army always at `x`: what every group took, as a share of the army, by arrows and on contact. */
function play(x: number, frame = 1 / 60) {
  const level = createLevelRun(ENEMIES_LEVEL.track, ENEMIES_LEVEL.startArmy, 'pistol', ENEMIES_LEVEL.boss, RUNNER_CONFIG);
  const losses = groups.map(() => ({ arrows: 0, volleys: 0, contact: 0, before: 0 }));
  while (level.outcome === null) {
    stepLevel(level, frame, x);
    for (const { index, lost } of level.arrowHits) {
      losses[index]!.before ||= level.army.count + lost;
      losses[index]!.arrows += lost;
      losses[index]!.volleys++;
    }
    for (const { index, lost } of level.contacts) {
      losses[index]!.before ||= level.army.count + lost;
      losses[index]!.contact += lost;
    }
  }
  return { losses, army: level.army.count };
}

describe('the test level for runners and archers', () => {
  it.each(['pistol', 'mp', 'machineGun', 'rocket'] as const)('every route wins with the %s', (startWeapon) => {
    const check = checkLevel(ENEMIES_LEVEL, { startWeapon });
    expect(check.routes.filter((r) => r.outcome !== 'victory')).toEqual([]);
  });

  it('shows runners, archers and a mixed group, first to a small army and then to a big one', () => {
    const plain = undefined;
    const once = ['runner', 'archer', plain, 'archer', 'runner'];
    expect(groups.map((g) => g.type)).toEqual([...once, ...once]);
  });

  it.each([-1.2, 1.2])('lets both types be felt by the small and the big army, but takes no more than a third (x = %d)', (x) => {
    const { losses } = play(x);
    for (const i of [0, 5, 9]) expect(losses[i]!.contact, `runners ${i}`).toBeGreaterThan(0.05 * losses[i]!.before);
    for (const i of [1, 3, 6, 8]) expect(losses[i]!.arrows, `archers ${i}`).toBeGreaterThan(0.03 * losses[i]!.before);
    // One volley as the army comes in range (#182), more from behind shields that hold.
    for (const i of [1, 6]) expect(losses[i]!.volleys, `archers ${i}`).toBe(1);
    expect(losses[3]!.volleys).toBeGreaterThan(1);
    for (const { arrows, contact, before } of losses) expect(arrows + contact).toBeLessThanOrEqual(before / 3);
  });

  it('plays the same at any frame rate', () => {
    expect(play(1.2, 1 / 30)).toEqual(play(1.2, 1 / 144));
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(ENEMIES_LEVEL);
  });
});
