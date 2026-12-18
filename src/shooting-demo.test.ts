import { describe, expect, it } from 'vitest';
import { createArmy } from './logic/army.ts';
import type { Crate } from './logic/crates.ts';
import { createTrackRun, trackCrates, updateTrackRun, type Track } from './logic/track.ts';
import type { NumberLabels } from './render/number-label.ts';
import { ShootingDemo } from './shooting-demo.ts';

const DT = 1 / 60;
/** The crate view only adds labels; no canvas needed. */
const labels = { add: () => {} } as unknown as NumberLabels;

function setup(crate: Crate, armySize: number, weapon: 'pistol' | 'machineGun' = 'pistol') {
  const level: Track = { width: 7, sections: [{ length: 60, crates: [crate] }], finale: { length: 20 } };
  const run = createTrackRun(level, createArmy(armySize), { speed: 6 });
  const demo = new ShootingDemo(trackCrates(level), weapon, labels);
  let t = 0;
  const step = () => {
    t += DT;
    updateTrackRun(run, DT);
    demo.update(DT, run, t);
  };
  return { run, demo, step };
}

describe('ShootingDemo: what is shown follows the visible shots', () => {
  it('counts the HP down with the landing shots and bursts the crate with the last one', () => {
    const { demo, step } = setup({ z: 30, x: 0, width: 1.6, hp: 60, content: { kind: 'weapon', weapon: 'machineGun' } }, 40);
    let logicBurst = -1;
    let shownBurst = -1;
    const shownHp: number[] = [];
    for (let f = 0; f < 600 && shownBurst < 0; f++) {
      step();
      if (logicBurst < 0 && demo.crateStates[0]!.status === 'burst') logicBurst = f;
      shownHp.push(demo.crateView.shownHp(0));
      if (demo.crateView.shownGone(0)) shownBurst = f;
      // While the logic is ahead, the shown HP is never below the logic's.
      if (shownBurst < 0) expect(demo.crateView.shownHp(0)).toBeGreaterThanOrEqual(Math.ceil(demo.crateStates[0]!.hp));
    }
    expect(logicBurst).toBeGreaterThan(0);
    // Burst on screen only after the final tracer's flight (pistol: ≥ 0.5 s for ~10+ units).
    expect(shownBurst - logicBurst).toBeGreaterThanOrEqual(Math.floor(0.4 / DT));
    // The number went down in several steps, not in one jump.
    expect(new Set(shownHp).size).toBeGreaterThan(3);
    expect(shownHp.every((hp, i) => i === 0 || hp <= shownHp[i - 1]!)).toBe(true);
  });

  it('keeps the crate bonus off the army number until the burst is on screen', () => {
    const { run, demo, step } = setup({ z: 30, x: 0, width: 1.6, hp: 20, content: { kind: 'soldiers', amount: 10 } }, 40);
    let checked = false;
    for (let f = 0; f < 600 && !demo.crateView.shownGone(0); f++) {
      step();
      if (demo.crateStates[0]!.status === 'burst' && !demo.crateView.shownGone(0)) {
        expect(run.army.count).toBe(50);
        expect(demo.shownCount(run.army.count)).toBe(40);
        checked = true;
      }
    }
    expect(checked).toBe(true);
    expect(demo.shownCount(run.army.count)).toBe(50);
  });

  it('shows a bounce at once, with the HP the logic had left', () => {
    // 12 pistols cannot break 500 HP before the army arrives.
    const { run, demo, step } = setup({ z: 30, x: 0, width: 1.6, hp: 500, content: { kind: 'soldiers', amount: 10 } }, 12);
    let f = 0;
    step();
    while (demo.crateStates[0]!.status === 'standing' && f++ < 1000) step();
    expect(demo.crateStates[0]!.status).toBe('bounced');
    expect(demo.crateView.shownGone(0)).toBe(true);
    expect(run.army.count).toBe(0); // lost ⌊rest HP ÷ 10⌋ ≥ 12 soldiers
  });
});
