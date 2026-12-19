import { describe, expect, it } from 'vitest';
import type { GateSide } from '../../../core/logic/gate-pairs.ts';
import type { ShootingGate } from '../../../core/logic/gates.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import { GATES_LEVEL } from './gates-level.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { LEVELS, RUN_SPEED } from './levels.ts';

const DT = 1 / 60;
const CONFIG = { speed: RUN_SPEED, margin: 0.25, spacing: 0.55, maxHalfWidth: 2.2, enemyHoming: 2.5 };
const SIDES: readonly GateSide[] = ['left', 'right'];

/** Plays a route; per gate: how it was passed, the weapon and which targets the shots went to on the way there. */
function play(route: readonly GateSide[]) {
  const level = createLevelRun(GATES_LEVEL.track, GATES_LEVEL.startArmy, 'pistol', GATES_LEVEL.boss, CONFIG);
  const passed: { gate: ShootingGate; weapon: WeaponId; targets: string[] }[] = [];
  let targets: string[] = [];
  for (let t = 0; t < 120 && level.outcome === null; t += DT) {
    const side = route[level.gates.usedPairs.size] ?? 'left';
    stepLevel(level, DT, side === 'left' ? -1.2 : 1.2);
    for (const h of level.hits) if (targets.at(-1) !== h.target.kind) targets.push(h.target.kind);
    for (const e of level.gateEvents) {
      if (e.type !== 'gate') continue;
      passed.push({ gate: e.gate as ShootingGate, weapon: level.armament.weapon, targets });
      targets = [];
    }
  }
  return { level, passed };
}

const left = () => play(['left', 'left', 'left', 'left']).passed;
const right = () => play(['right', 'right', 'right', 'right']).passed;

describe('the test level for shooting gates', () => {
  it('shows a gate that turns positive and one that stays negative', () => {
    expect(left()[0]!.gate.value).toBeGreaterThan(0);
    expect(left()[0]!.gate.value).toBeLessThan(left()[0]!.gate.max);
    const bad = right()[0]!.gate.value;
    expect(bad).toBeLessThan(0);
    expect(bad).toBeGreaterThan(-36);
  });

  it('shows the maximum, after which the shots go to the crate behind the gate', () => {
    for (const { gate, weapon, targets } of [left()[1]!, right()[1]!]) {
      expect(gate.value).toBe(gate.max);
      expect(weapon).toBe('pistol');
      expect(targets.slice(-2)).toEqual(['gate', 'crate']);
    }
  });

  it('shows a crate and a horde in front of a gate, and the machine gun', () => {
    const [, , third, fourth] = left();
    expect(third!.targets.join()).toContain('crate,gate');
    expect(third!.weapon).toBe('machineGun');
    expect(third!.gate.value).toBeGreaterThan(0);
    expect(fourth!.targets.slice(0, 2)).toEqual(['enemy', 'gate']);
    expect(fourth!.gate.value).toBe(fourth!.gate.max);
  });

  it('can be won on every route', () => {
    for (let r = 0; r < 16; r++) {
      const route = [0, 1, 2, 3].map((i) => SIDES[(r >> i) & 1]!);
      const { level, passed } = play(route);
      expect(level.outcome, `${route} ${passed.map((p) => p.gate.value)}`).toBe('victory');
    }
  });

  it('is not one of the levels', () => {
    expect(LEVELS).not.toContain(GATES_LEVEL);
  });
});
