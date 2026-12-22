import { describe, expect, it } from 'vitest';
import { gateOf, gatePlaces, type GateSide } from '../../../core/logic/gate-pairs.ts';
import { WEAPON_IDS, type WeaponId } from '../../../core/logic/weapons.ts';
import { checkLevel } from './level-check.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { WEAPONS_LEVEL } from './weapons-level.ts';

const DT = 1 / 60;

/** Plays a route; returns every weapon the army carried, in order, and the level. */
function play(route: readonly GateSide[]) {
  const level = createLevelRun(WEAPONS_LEVEL.track, WEAPONS_LEVEL.startArmy, 'pistol', WEAPONS_LEVEL.boss, RUNNER_CONFIG);
  const weapons: WeaponId[] = [level.armament.weapon];
  for (let t = 0; t < 120 && level.outcome === null; t += DT) {
    const side = route[level.gates.usedPairs.size] ?? 'left';
    stepLevel(level, DT, side === 'left' ? -1.2 : 1.2);
    if (weapons.at(-1) !== level.armament.weapon) weapons.push(level.armament.weapon);
  }
  return { level, weapons };
}

describe('the test level for weapons', () => {
  it('every route wins', () => {
    const check = checkLevel(WEAPONS_LEVEL);
    expect(check.wins).toBe(check.routes.length);
  });

  it('every weapon can be had, from a weapon gate and from a crate', () => {
    const fromGates = new Set<string>();
    const fromCrates = new Set<string>();
    for (const { gatePair, crates } of WEAPONS_LEVEL.track.sections) {
      for (const gate of gatePair ? gatePlaces(gatePair).map((place) => gateOf(gatePair, place)) : []) if (gate.op === 'weapon') fromGates.add(gate.weapon);
      for (const { content } of crates ?? []) if (content.kind === 'weapon') fromCrates.add(content.weapon);
    }
    for (const weapon of WEAPON_IDS.filter((w) => w !== 'pistol')) {
      expect(fromGates, weapon).toContain(weapon);
    }
    for (const weapon of ['shotgun', 'rocket', 'laser']) expect(fromCrates, weapon).toContain(weapon);
  });

  it('has a way without a weapon beside every weapon gate', () => {
    for (const { gatePair } of WEAPONS_LEVEL.track.sections) {
      const ops = gatePair ? gatePlaces(gatePair).map((place) => gateOf(gatePair, place).op) : [];
      expect(ops.filter((op) => op === 'weapon').length).toBeLessThanOrEqual(1);
    }
  });

  it('weapons that are no better give fire rate: shotgun gate, laser crate and rocket crate', () => {
    expect(play(['left', 'left', 'left', 'left', 'left']).level.armament.boost.fireRate).toBe(30);
    expect(play(['right', 'right', 'right', 'right', 'right']).level.armament.boost.fireRate).toBe(10);
  });

  it('the weapons change as planned on the way', () => {
    expect(play(['left', 'left', 'left', 'left', 'left']).weapons).toEqual(['pistol', 'shotgun', 'laser', 'rocket']);
    expect(play(['right', 'left', 'right', 'right', 'right']).weapons).toEqual(['pistol', 'shotgun', 'laser', 'machineGun', 'laser']);
  });
});
