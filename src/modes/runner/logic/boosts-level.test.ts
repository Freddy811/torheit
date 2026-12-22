import { describe, expect, it } from 'vitest';
import { BOOST_KINDS, CRATE_BOOSTS } from '../../../core/logic/weapons.ts';
import { BOOSTS_LEVEL } from './boosts-level.ts';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { RUNNER_CONFIG } from './runner-config.ts';

describe('the test level for upgrades from crates', () => {
  it('every route wins', () => {
    const check = checkLevel(BOOSTS_LEVEL);
    expect(check.routes.filter((r) => r.outcome !== 'victory')).toEqual([]);
  });

  it.each([-1.2, 1.2])('gives every upgrade twice, and they outlast the change of weapons (x = %d)', (x) => {
    const level = createLevelRun(BOOSTS_LEVEL.track, BOOSTS_LEVEL.startArmy, 'pistol', BOOSTS_LEVEL.boss, RUNNER_CONFIG);
    while (level.outcome === null) stepLevel(level, 1 / 60, x);
    expect(level.armament).toMatchObject({ weapon: x < 0 ? 'shotgun' : 'pistol', stage: 2 });
    for (const kind of BOOST_KINDS) expect(level.armament.boost[kind], kind).toBe(2 * CRATE_BOOSTS[kind]);
    expect(level.army.vehicles).toHaveLength(1);
  });

  it('is not one of the levels, and none before 21 has such a crate (#146)', () => {
    expect(LEVELS).not.toContain(BOOSTS_LEVEL);
    const contents = LEVELS.slice(0, 20).flatMap((l) => l.track.sections.flatMap((s) => (s.crates ?? []).map((c) => c.content.kind)));
    expect(contents).not.toContain('boost');
  });
});
