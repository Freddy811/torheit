import { describe, expect, it } from 'vitest';
import { isGliding, type GateSide } from '../../../core/logic/gate-pairs.ts';
import { WEAPON_IDS, carriedLabel } from '../../../core/logic/weapons.ts';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { trackGatePairs } from './track.ts';
import { WEAPONS_LEVEL } from './weapons-level.ts';

const DT = 1 / 60;

/** Plays a route; returns every weapon and stage the army carried, in order. */
function play(route: readonly GateSide[]): string[] {
  const level = createLevelRun(WEAPONS_LEVEL.track, WEAPONS_LEVEL.startArmy, 'pistol', WEAPONS_LEVEL.boss, RUNNER_CONFIG);
  const carried = [carriedLabel(level.armament)];
  for (let t = 0; t < 120 && level.outcome === null; t += DT) {
    const side = route[level.gates.usedPairs.size] ?? 'left';
    stepLevel(level, DT, side === 'left' ? -1.2 : 1.2);
    if (carried.at(-1) !== carriedLabel(level.armament)) carried.push(carriedLabel(level.armament));
  }
  return carried;
}

describe('the test level for weapons', () => {
  it('every route wins', () => {
    const check = checkLevel(WEAPONS_LEVEL);
    expect(check.wins).toBe(check.routes.length);
  });

  it('has every weapon that gates offer, always next to soldiers', () => {
    const offered = new Set<string>();
    for (const pair of trackGatePairs(WEAPONS_LEVEL.track)) {
      if (isGliding(pair)) continue;
      const weapons = [pair.left, pair.right].flatMap((g) => (g.op === 'weapon' ? [g.weapon] : []));
      expect(weapons.length).toBeLessThan(2);
      for (const weapon of weapons) offered.add(weapon);
    }
    expect(offered).toEqual(new Set(WEAPON_IDS.filter((w) => w !== 'pistol' && w !== 'mp')));
  });

  it('shows stages that rise and a change that starts at stage 1', () => {
    expect(play(['left', 'left', 'right', 'left', 'right'])).toEqual(['PISTOLE', 'MG', 'MG 2', 'MG 3', 'RAKETE', 'RAKETE 2', 'RAKETE 3']);
    expect(play(['right', 'left', 'left', 'right', 'right'])).toEqual(['PISTOLE', 'PISTOLE 2', 'PISTOLE 3', 'RAKETE']);
  });
});
