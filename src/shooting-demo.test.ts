import { describe, expect, it } from 'vitest';
import { createArmy } from './logic/army.ts';
import type { Crate } from './logic/crates.ts';
import type { EnemyGroupInit } from './logic/enemies.ts';
import { createTrackRun, trackCrates, trackEnemies, updateTrackRun, type Track } from './logic/track.ts';
import type { NumberLabels } from './render/number-label.ts';
import { CONTACT_TIME } from './render/enemies-view.ts';
import { ShootingDemo } from './shooting-demo.ts';

const DT = 1 / 60;
/** The crate view only adds labels; no canvas needed. */
const labels = { add: () => {} } as unknown as NumberLabels;

function setup(
  crate: Crate | null,
  armySize: number,
  weapon: 'pistol' | 'machineGun' = 'pistol',
  enemies: EnemyGroupInit[] = [],
) {
  const level: Track = {
    width: 7,
    sections: [{ length: 60, crates: crate ? [crate] : [], enemies }],
    finale: { length: 20 },
  };
  const run = createTrackRun(level, createArmy(armySize), { speed: 6 });
  const demo = new ShootingDemo(trackCrates(level), trackEnemies(level), weapon, labels);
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

describe('ShootingDemo: enemy groups', () => {
  it('counts the group down with the landing shots and removes it with the last one', () => {
    const { demo, step } = setup(null, 40, 'pistol', [{ z: 45, count: 30, speed: 2 }]);
    let logicDead = -1;
    let shownDead = -1;
    const shown: number[] = [];
    for (let f = 0; f < 600 && shownDead < 0; f++) {
      step();
      const group = demo.enemyStates[0]!;
      if (logicDead < 0 && group.count === 0) logicDead = f;
      shown.push(demo.enemyView.shownCount(0));
      if (demo.enemyView.shownGone(0)) shownDead = f;
      // The group never dies on screen before the shots arrive.
      if (shownDead < 0) expect(demo.enemyView.shownCount(0)).toBeGreaterThanOrEqual(group.count);
    }
    expect(logicDead).toBeGreaterThan(0);
    expect(shownDead - logicDead).toBeGreaterThanOrEqual(Math.floor(0.3 / DT));
    expect(new Set(shown).size).toBeGreaterThan(5);
    expect(shown.every((n, i) => i === 0 || n <= shown[i - 1]!)).toBe(true);
  });

  it('plays a contact fight out on both numbers and ends with the logic 1:1 result', () => {
    // 10 pistols cannot shoot 60 fast runners in time.
    const { run, demo, step } = setup(null, 10, 'pistol', [{ z: 30, count: 60, speed: 12 }]);
    let f = 0;
    while (demo.enemyView.armyContactPending() === 0 && f++ < 600) step();
    // Logic: the army is gone at once; on screen both sides shrink together.
    expect(run.army.count).toBe(0);
    const enemiesLeft = demo.enemyStates[0]!.count;
    expect(enemiesLeft).toBeGreaterThan(0);
    const firstArmy = demo.shownCount(run.army.count);
    expect(firstArmy).toBeGreaterThan(0);
    const armySeen: number[] = [firstArmy];
    for (let k = 0; k < Math.ceil(CONTACT_TIME / DT) + 2; k++) {
      step();
      armySeen.push(demo.shownCount(run.army.count));
    }
    expect(new Set(armySeen).size).toBeGreaterThan(2);
    expect(armySeen.every((n, i) => i === 0 || n <= armySeen[i - 1]!)).toBe(true);
    expect(demo.shownCount(run.army.count)).toBe(0);
    expect(demo.enemyView.shownCount(0)).toBe(enemiesLeft); // only the logic's survivors
  });

  it('lets crates and groups share the shots: the nearer target is hit first', () => {
    const crate: Crate = { z: 20, x: 0, width: 1.6, hp: 30, content: { kind: 'soldiers', amount: 5 } };
    const { demo, step } = setup(crate, 30, 'pistol', [{ z: 40, count: 20, speed: 0 }]);
    step();
    let f = 0;
    while (demo.crateStates[0]!.status === 'standing' && f++ < 600) {
      step();
      expect(demo.enemyStates[0]!.count).toBe(20);
    }
    expect(demo.crateStates[0]!.status).toBe('burst');
    for (let k = 0; k < 600 && !demo.enemyView.shownGone(0); k++) step();
    expect(demo.enemyStates[0]!.count).toBe(0);
    expect(demo.enemyView.shownGone(0)).toBe(true);
  });
});
