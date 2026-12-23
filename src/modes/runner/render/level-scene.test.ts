import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Crate } from '../../../core/logic/crates.ts';
import { ARROW_FLIGHT, type EnemyGroupInit } from '../../../core/logic/enemies.ts';
import { currentGate, glideX, isGliding } from '../../../core/logic/gate-pairs.ts';
import type { Gate } from '../../../core/logic/gates.ts';
import { MAX_FALL_TIME } from '../../../core/logic/falling.ts';
import { OBSTACLE_DEFAULTS, type Obstacle } from '../../../core/logic/obstacles.ts';
import { addTank } from '../../../core/logic/tanks.ts';
import { shellBlast } from '../../../core/render/shots-view.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import { FALL_TIME, LEAN_FALLEN, fallPose } from '../logic/boss-motion.ts';
import { BOSS_FALL } from '../logic/level-sounds.ts';
import { RESULT_DELAY } from '../../../app/logic/game-flow.ts';
import { DEFAULT_BOSS } from '../logic/boss.ts';
import { GATES_LEVEL } from '../logic/gates-level.ts';
import { createLevelRun, stepLevel } from '../logic/level-run.ts';
import { RUN_SPEED } from '../logic/level-plan.ts';
import { LEVELS } from '../logic/levels.ts';
import { MOVING_LEVEL } from '../logic/moving-level.ts';
import { trackLength, type Track } from '../logic/track.ts';
import { ARMY_MAX_HALF_WIDTH, FORMATION_SPACING } from '../../../core/render/army-view.ts';
import { WEAPON_ICONS } from '../../../core/render/weapon-icons.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { CONTACT_TIME } from '../../../core/render/enemies-view.ts';
import { SLOW_BACK, SLOW_HOLD, SLOW_SPEED, createSlowMotion, startSlowMotion, stepSlowMotion } from '../../../core/logic/slow-motion.ts';
import { JOLT_BOSS, JOLT_CRATE, JOLT_OBSTACLE, LevelScene } from './level-scene.ts';

const DT = 1 / 60;
/** The views only add labels; no canvas needed. */
const shownLabels: string[] = [];
const labels = { add: (text: string) => shownLabels.push(text) } as unknown as NumberLabels;
const CONFIG = { speed: 6, margin: 0, spacing: FORMATION_SPACING, maxHalfWidth: ARMY_MAX_HALF_WIDTH, enemyHoming: 2.5 };

function setup(
  crate: Crate | null,
  armySize: number,
  weapon: WeaponId = 'pistol',
  enemies: EnemyGroupInit[] = [],
  bossHp = 1e6,
) {
  const track: Track = {
    width: 7,
    sections: [{ length: 60, crates: crate ? [crate] : [], enemies }],
    finale: { length: 20 },
  };
  const level = createLevelRun(track, armySize, weapon, { ...DEFAULT_BOSS, hp: bossHp }, CONFIG);
  const scene = new LevelScene(level, labels);
  let t = 0;
  const step = () => {
    t += DT;
    shownLabels.length = 0;
    stepLevel(level, DT, 0);
    scene.handle(t);
    scene.update(DT, t);
    scene.drawTexts(labels, 0, 0, 0, 0, 0);
  };
  return { level, run: level.run, scene, step };
}

describe('LevelScene: what is shown follows the visible shots', () => {
  it('counts the HP down with the landing shots and bursts the crate with the last one', () => {
    const { level, scene, step } = setup({ z: 30, x: 0, width: 1.6, hp: 60, content: { kind: 'weapon' } }, 40);
    let logicBurst = -1;
    let shownBurst = -1;
    const shownHp: number[] = [];
    for (let f = 0; f < 600 && shownBurst < 0; f++) {
      step();
      if (logicBurst < 0 && level.field.crates[0]!.status === 'burst') logicBurst = f;
      shownHp.push(scene.crateView.shownHp(0));
      if (scene.crateView.shownGone(0)) shownBurst = f;
      // While the logic is ahead, the shown HP is never below the logic's.
      if (shownBurst < 0) expect(scene.crateView.shownHp(0)).toBeGreaterThanOrEqual(Math.ceil(level.field.crates[0]!.hp));
    }
    expect(logicBurst).toBeGreaterThan(0);
    // Burst on screen only after the final tracer's flight (pistol: ≥ 0.5 s for ~10+ units).
    expect(shownBurst - logicBurst).toBeGreaterThanOrEqual(Math.floor(0.4 / DT));
    // The number went down in several steps, not in one jump.
    expect(new Set(shownHp).size).toBeGreaterThan(3);
    expect(shownHp.every((hp, i) => i === 0 || hp <= shownHp[i - 1]!)).toBe(true);
  });

  it('keeps the crate bonus off the army number until the burst is on screen', () => {
    const { level, run, scene, step } = setup({ z: 30, x: 0, width: 1.6, hp: 20, content: { kind: 'soldiers', amount: 10 } }, 40);
    let checked = false;
    for (let f = 0; f < 600 && !scene.crateView.shownGone(0); f++) {
      step();
      if (level.field.crates[0]!.status === 'burst' && !scene.crateView.shownGone(0)) {
        expect(run.army.count).toBe(50);
        expect(scene.shownCount()).toBe(40);
        checked = true;
      }
    }
    expect(checked).toBe(true);
    expect(scene.shownCount()).toBe(50);
  });

  it('shows a bounce at once, with the HP the logic had left', () => {
    // 12 pistols cannot break 500 HP before the army arrives.
    const { level, run, scene, step } = setup({ z: 30, x: 0, width: 1.6, hp: 500, content: { kind: 'soldiers', amount: 10 } }, 12);
    let f = 0;
    step();
    while (level.field.crates[0]!.status === 'standing' && f++ < 1000) step();
    expect(level.field.crates[0]!.status).toBe('bounced');
    expect(scene.crateView.shownGone(0)).toBe(true);
    expect(run.army.count).toBe(0); // lost ⌊rest HP ÷ 10⌋ ≥ 12 soldiers
  });

  it('shows the new stage of the weapon once its crate has visibly burst (#164)', () => {
    const { scene, step, level } = setup({ z: 20, x: 0, width: 1.6, hp: 20, content: { kind: 'weapon' } }, 10, 'machineGun');
    let shown = 0;
    for (let f = 0; f < 300; f++) {
      step();
      if (!scene.crateView.shownGone(0)) {
        expect(scene.carried).toEqual({ weapon: 'machineGun', stage: 1 });
        expect(shownLabels).not.toContain('MG 2');
      } else if (shownLabels.includes('MG 2')) shown++;
    }
    expect(shown * DT).toBeCloseTo(1.6, 1); // once, not again and again
    expect(scene.carried).toEqual({ weapon: 'machineGun', stage: 2 });
    expect(level.armament.stage).toBe(2);
  });
});

describe('LevelScene: upgrades from crates (#27)', () => {
  it.each([
    ['fireRate', '+15 %', 'FEUERRATE'],
    ['damage', '+25 %', 'SCHADEN'],
    ['range', '+20 %', 'REICHWEITE'],
  ] as const)('%s: says on the crate what is in it, and above the army once it has visibly burst', (boost, percent, name) => {
    const { scene, step } = setup({ z: 20, x: 0, width: 1.6, hp: 20, content: { kind: 'boost', boost } }, 10);
    let shown = 0;
    for (let f = 0; f < 300; f++) {
      step();
      const gone = scene.crateView.shownGone(0);
      if (!gone) expect(shownLabels).toContain(percent);
      if (!shownLabels.includes(name)) continue;
      expect(gone).toBe(true);
      expect(shownLabels).toContain(percent);
      shown++;
    }
    expect(shown * DT).toBeCloseTo(1.6, 1);
  });
});

describe('LevelScene: shots of the other weapons (#28)', () => {
  const crate: Crate = { z: 20, x: 0, width: 1.6, hp: 1000, content: { kind: 'soldiers', amount: 5 } };

  it('lets one rocket and its blast do for targets side by side', () => {
    const { level, scene, step } = setup(crate, 1, 'rocket', [{ z: 20.5, count: 3, speed: 0 }]);
    let f = 0;
    while (level.hits.length === 0 && f++ < 600) step();
    expect(level.hits).toHaveLength(2);
    expect(scene.shots.rockets.active).toBe(1);
  });

  it('counts a target down only when the rocket explodes', () => {
    const { level, scene, step } = setup(crate, 1, 'rocket');
    let f = 0;
    while (level.hits.length === 0 && f++ < 600) step();
    expect(scene.crateView.shownHp(0)).toBe(1000);
    while (scene.shots.explosions.mesh.count === 0 && f++ < 900) step();
    // The number may be one frame ahead or behind.
    step();
    expect(scene.crateView.shownHp(0)).toBe(980);
  });
});

describe('LevelScene: tanks (#30, #171)', () => {
  const tankCrate: Crate = { z: 30, x: 0, width: 1.6, hp: 20, content: { kind: 'tank' } };

  it('shows the tank only once the crate has visibly burst; the soldiers stay the same', () => {
    const { level, scene, step } = setup(tankCrate, 40);
    let checked = false;
    for (let f = 0; f < 600 && !scene.crateView.shownGone(0); f++) {
      step();
      if (level.field.crates[0]!.status !== 'burst' || scene.crateView.shownGone(0)) continue;
      expect(level.army.tanks).toHaveLength(1);
      expect(scene.tanks.count).toBe(0);
      checked = true;
    }
    expect(checked).toBe(true);
    expect(scene.tanks.count).toBe(1);
    expect(scene.shownCount()).toBe(40);
  });

  it('shows its symbol and name on the crate instead of a number', () => {
    const { step } = setup(tankCrate, 1);
    step();
    expect(shownLabels).toContain('PANZER');
  });

  it('counts down with the shell, whose blast is bigger the bigger the army is', () => {
    const largest = [10, 3000].map((soldiers) => {
      const { level, scene, step } = setup({ ...tankCrate, hp: 1e6 }, soldiers);
      addTank(level.army.tanks);
      let f = 0;
      while (!level.hits.some((h) => h.by === 'tank') && f++ < 600) step();
      expect(scene.shots.shells.active).toBe(1);
      let size = 0;
      const m = new THREE.Matrix4();
      for (let k = 0; k < 120; k++) {
        step();
        if (scene.shots.explosions.mesh.count === 0) continue;
        scene.shots.explosions.mesh.getMatrixAt(0, m);
        size = Math.max(size, m.getMaxScaleOnAxis());
      }
      expect(size).toBeGreaterThan(0.95 * shellBlast(soldiers));
      expect(size).toBeLessThanOrEqual(shellBlast(soldiers));
      return size;
    });
    expect(largest[1]).toBeGreaterThan(1.3 * largest[0]!);
  });
});

describe('LevelScene: enemy groups', () => {
  it('counts the group down with the landing shots and removes it with the last one', () => {
    const { level, scene, step } = setup(null, 40, 'pistol', [{ z: 45, count: 30, speed: 2 }]);
    let logicDead = -1;
    let shownDead = -1;
    const shown: number[] = [];
    for (let f = 0; f < 600 && shownDead < 0; f++) {
      step();
      const group = level.field.enemies[0]!;
      if (logicDead < 0 && group.count === 0) logicDead = f;
      shown.push(scene.enemyView.shownCount(0));
      if (scene.enemyView.shownGone(0)) shownDead = f;
      // The group never dies on screen before the shots arrive.
      if (shownDead < 0) expect(scene.enemyView.shownCount(0)).toBeGreaterThanOrEqual(group.count);
    }
    expect(logicDead).toBeGreaterThan(0);
    expect(shownDead - logicDead).toBeGreaterThanOrEqual(Math.floor(0.3 / DT));
    expect(new Set(shown).size).toBeGreaterThan(5);
    expect(shown.every((n, i) => i === 0 || n <= shown[i - 1]!)).toBe(true);
  });

  it('plays a contact fight out on both numbers and ends with the logic 1:1 result', () => {
    // 10 pistols cannot shoot 60 fast runners in time.
    const { level, run, scene, step } = setup(null, 10, 'pistol', [{ z: 30, count: 60, speed: 12 }]);
    let f = 0;
    while (scene.enemyView.armyContactPending() === 0 && f++ < 600) step();
    // Logic: the army is gone at once; on screen both sides shrink together.
    expect(run.army.count).toBe(0);
    const enemiesLeft = level.field.enemies[0]!.count;
    expect(enemiesLeft).toBeGreaterThan(0);
    const firstArmy = scene.shownCount();
    expect(firstArmy).toBeGreaterThan(0);
    const armySeen: number[] = [firstArmy];
    for (let k = 0; k < Math.ceil(CONTACT_TIME / DT) + 2; k++) {
      step();
      armySeen.push(scene.shownCount());
    }
    expect(new Set(armySeen).size).toBeGreaterThan(2);
    expect(armySeen.every((n, i) => i === 0 || n <= armySeen[i - 1]!)).toBe(true);
    expect(scene.shownCount()).toBe(0);
    expect(scene.enemyView.shownCount(0)).toBe(enemiesLeft); // only the logic's survivors
  });

  it('lets crates and groups share the shots: the nearer target is hit first', () => {
    const crate: Crate = { z: 20, x: 0, width: 1.6, hp: 30, content: { kind: 'soldiers', amount: 5 } };
    const { level, scene, step } = setup(crate, 30, 'pistol', [{ z: 40, count: 20, speed: 0 }]);
    step();
    let f = 0;
    while (level.field.crates[0]!.status === 'standing' && f++ < 600) {
      step();
      expect(level.field.enemies[0]!.count).toBe(20);
    }
    expect(level.field.crates[0]!.status).toBe('burst');
    for (let k = 0; k < 600 && !scene.enemyView.shownGone(0); k++) step();
    expect(level.field.enemies[0]!.count).toBe(0);
    expect(scene.enemyView.shownGone(0)).toBe(true);
  });
});

describe('LevelScene: shooting gates (#24)', () => {
  it('counts the gate up with the landing shots and has caught up when the army passes', () => {
    const level = createLevelRun(GATES_LEVEL.track, GATES_LEVEL.startArmy, 'pistol', GATES_LEVEL.boss, { ...CONFIG, speed: RUN_SPEED });
    const scene = new LevelScene(level, labels);
    const value = (gate: Gate) => (gate.op === 'shoot' ? gate.value : NaN);
    let behind = 0;
    let passed = 0;
    for (let f = 0; f < 3000 && level.outcome === null; f++) {
      const before = level.gatePairs.map((_, i) => value(scene.gateView.shownGate(i, 'left')));
      stepLevel(level, DT, -1.2);
      scene.handle(f * DT);
      scene.update(DT, f * DT);
      level.gatePairs.forEach((_, i) => {
        if (level.gates.usedPairs.has(i)) return;
        const shown = value(scene.gateView.shownGate(i, 'left'));
        const real = value(currentGate(level.gatePairs, level.gates, i, 'left'));
        expect(shown).toBeLessThanOrEqual(real);
        expect(shown).toBeGreaterThanOrEqual(before[i]!);
        if (shown < real) behind++;
      });
      for (const e of level.gateEvents) {
        if (e.type !== 'gate') continue;
        passed++;
        expect(scene.gateView.shownGate(e.pairIndex, e.side)).toEqual(e.gate);
        // Hardly a jump: near the gate the shots land almost at once.
        const jump = value(e.gate) - before[e.pairIndex]!;
        expect(jump).toBeLessThanOrEqual(Math.max(1, 0.05 * Math.abs(value(e.gate))));
      }
    }
    expect(passed).toBe(level.gatePairs.length);
    expect(behind).toBeGreaterThan(30);
  });
});

describe('LevelScene: enemy figures stay on the bridge (#110)', () => {
  LEVELS.forEach((data) => {
    it(data.name, () => {
      const matrix = new THREE.Matrix4();
      const end = trackLength(data.track);
      let figures = 0;
      // A small army at the edge pulls the hordes sideways, a big one shoots them down.
      for (const [army, side] of [[300, 1], [300, -1], [5000, 1]] as const) {
        const config = { ...CONFIG, speed: RUN_SPEED, margin: 0.25 };
        const level = createLevelRun(data.track, army, 'machineGun', data.boss, config);
        const scene = new LevelScene(level, labels);
        for (let f = 0; f < 3000 && level.outcome === null; f++) {
          stepLevel(level, DT, side * 3.5);
          scene.handle(f * DT);
          scene.update(DT, f * DT);
          if (f % 10 > 0) continue;
          for (const mesh of Object.values(scene.enemyView.bodies)) {
            if (!mesh) continue;
            for (let k = 0; k < mesh.count; k++) {
              mesh.getMatrixAt(k, matrix);
              const x = matrix.elements[12]!;
              const distance = -matrix.elements[14]!;
              if (Math.abs(x) > data.track.width / 2 || distance > end - 3.5) {
                expect.fail(`army ${army}: figure at x ${x}, ${distance} of ${end}`);
              }
              figures++;
            }
          }
        }
      }
      expect(figures).toBeGreaterThan(1000);
    });
  });
});

describe('LevelScene: the result waits for the screen', () => {
  it('is settled only after a lost contact fight has played out', () => {
    const { level, scene, step } = setup(null, 10, 'pistol', [{ z: 30, count: 60, speed: 12 }]);
    let f = 0;
    while (level.outcome === null && f++ < 600) step();
    expect(level.outcome).toBe('defeat');
    expect(level.army.count).toBe(0);
    expect(scene.settled()).toBe(false);
    expect(scene.shownCount()).toBeGreaterThan(0);
    let frames = 0;
    while (!scene.settled() && frames++ < 600) step();
    expect(scene.shownCount()).toBe(0);
    // The fight and its "−N" took their time on screen.
    expect(frames * DT).toBeGreaterThanOrEqual(CONTACT_TIME);
  });

  it('shows the boss HP only once no enemy group is left in front of it', () => {
    const { level, scene, step } = setup(null, 40, 'pistol', [{ z: 70, count: 60, speed: 6 }], 1234);
    let hiddenFrames = 0;
    let f = 0;
    for (; f < 3000 && !scene.enemyView.shownGone(0); f++) {
      step();
      if (scene.enemyView.shownGone(0)) break;
      expect(shownLabels).not.toContain('1234');
      hiddenFrames++;
    }
    expect(hiddenFrames).toBeGreaterThan(30);
    expect(level.army.distance).toBeLessThan(60); // before the finale
    step();
    expect(shownLabels).toContain('1234');
  });

  it('is settled after a victory only once the last shot hit the boss', () => {
    const { level, scene, step } = setup(null, 50, 'machineGun', [], 300);
    let f = 0;
    while (level.outcome === null && f++ < 3000) step();
    expect(level.outcome).toBe('victory');
    expect(level.boss.hp).toBe(0);
    expect(scene.bossView.shownGone).toBe(false);
    expect(scene.settled()).toBe(false);
    let frames = 0;
    while (!scene.settled() && frames++ < 600) step();
    expect(scene.bossView.shownGone).toBe(true);
    expect(frames).toBeGreaterThan(0);
  });

  it('counts the boss HP down with the landing shots', () => {
    const { level, scene, step } = setup(null, 20, 'pistol', [], 100);
    const shown: number[] = [];
    for (let f = 0; f < 3000 && !scene.bossView.shownGone; f++) {
      step();
      shown.push(scene.bossView.shownHp);
      expect(scene.bossView.shownHp).toBeGreaterThanOrEqual(level.boss.hp);
    }
    expect(shown[0]).toBe(100);
    expect(new Set(shown).size).toBeGreaterThan(5);
  });

  it('lets the soldiers fall when the boss strike\'s shock wave reaches the army', () => {
    const { level, scene, step } = setup(null, 20, 'pistol', [], 1e6);
    let f = 0;
    while (level.strikes.length === 0 && f++ < 3000) step();
    const killed = level.strikes[0]!.killed;
    expect(killed).toBeGreaterThan(0);
    // Logic already lost them; the screen still shows them and is not settled.
    expect(scene.shownCount()).toBe(level.army.count + killed);
    expect(scene.settled()).toBe(false);
    let frames = 0;
    while (scene.bossView.armyStrikePending() > 0 && frames++ < 120) step();
    expect(scene.shownCount()).toBe(level.army.count);
    // The slam and the wave's run along the bridge take a visible moment, but a short one.
    expect(frames * DT).toBeGreaterThan(0.1);
    expect(frames * DT).toBeLessThan(0.8);
    expect(scene.settled()).toBe(false); // the "−N" is still rising
  });

  describe('at an obstacle (#32)', () => {
    const abyss: Obstacle = { ...OBSTACLE_DEFAULTS.abyss, kind: 'abyss', x: 0, z: 30, phase: 0 };
    const atAbyss = (armySize: number) => {
      const track: Track = { width: 7, sections: [{ length: 60, obstacles: [abyss] }], finale: { length: 20 } };
      const level = createLevelRun(track, armySize, 'pistol', DEFAULT_BOSS, CONFIG);
      const scene = new LevelScene(level, labels);
      const step = () => {
        shownLabels.length = 0;
        stepLevel(level, DT, 0);
        scene.handle(0);
        scene.update(DT, 0);
        scene.drawTexts(labels, 0, 0, 0, 0, 0);
      };
      return { level, scene, step };
    };

    it('shows the result only once the last soldier has fallen', () => {
      const { level, scene, step } = atAbyss(3);
      while (level.outcome === null) step();
      expect(level.outcome).toBe('defeat');
      expect(scene.settled()).toBe(false);
      expect(shownLabels).toContain('−3');
      let frames = 0;
      while (!scene.settled() && frames++ < 600) step();
      expect(frames * DT).toBeGreaterThan(MAX_FALL_TIME * 0.8);
      expect(frames * DT).toBeLessThan(1.5);
    });

    it('adds up the soldiers one obstacle takes', () => {
      const { level, step } = atAbyss(40);
      while (level.obstacles[0]!.status !== 'passed') step();
      expect(level.army.count).toBeLessThan(39);
      expect(shownLabels).toContain(`−${40 - level.army.count}`);
    });

    it('knows when the army is near one', () => {
      const { level, scene, step } = atAbyss(40);
      const near: number[] = [];
      while (level.army.distance < 55) {
        step();
        if (scene.nearObstacle()) near.push(level.army.distance);
      }
      expect(near[0]!).toBeGreaterThan(18);
      expect(near[0]!).toBeLessThan(28 - 1.5);
      expect(near.at(-1)!).toBeGreaterThan(32);
      expect(near.at(-1)!).toBeLessThan(36);
    });

    it('adds nothing to a level without obstacles', () => {
      expect(setup(null, 5).scene.obstacleView.group.children).toHaveLength(0);
    });
  });

  it('frees its meshes on dispose', () => {
    const { scene } = setup({ z: 30, x: 0, width: 1.6, hp: 20, content: { kind: 'soldiers', amount: 1 } }, 5);
    let disposed = 0;
    scene.group.traverse((o) => {
      const mesh = o as unknown as { geometry?: { addEventListener(t: string, f: () => void): void } };
      mesh.geometry?.addEventListener('dispose', () => disposed++);
    });
    scene.dispose();
    expect(disposed).toBeGreaterThan(3);
  });
});

describe('LevelScene: what a gate did (#41)', () => {
  /** Runs through the left one of two gates; returns every text seen at the army and the most confetti. */
  function pass(gate: Gate, armySize = 40, steer = -1.7) {
    const other: Gate = { op: 'add', value: 7777 };
    const track: Track = { width: 7, sections: [{ length: 60, gatePair: { distance: 20, left: gate, right: other } }], finale: { length: 20 } };
    const level = createLevelRun(track, armySize, 'pistol', DEFAULT_BOSS, CONFIG);
    const scene = new LevelScene(level, labels);
    const texts = new Set<string>();
    let confetti = 0;
    for (let t = 0; level.army.distance < 40 && level.outcome === null; t += DT) {
      stepLevel(level, DT, steer);
      scene.handle(t);
      scene.update(DT, t);
      shownLabels.length = 0;
      scene.drawTexts(labels, 0, 0, 0, 0, 0);
      for (const text of shownLabels) texts.add(text);
      confetti = Math.max(confetti, scene.confetti.mesh.count);
    }
    return { level, scene, texts: [...texts], confetti };
  }

  it.each([
    [{ op: 'add', value: 20 }, '+20'],
    [{ op: 'sub', value: 15 }, '−15'],
    [{ op: 'div', value: 2 }, '÷2'],
  ] as const)('%o pops up as %s, without confetti', (gate, text) => {
    expect(pass(gate)).toMatchObject({ texts: [text], confetti: 0 });
  });

  it('× gates throw confetti, too', () => {
    const { texts, confetti } = pass({ op: 'mul', value: 3 });
    expect(texts).toEqual(['×3']);
    expect(confetti).toBeGreaterThan(0);
  });

  it('a shooting gate shows what it had come to', () => {
    const { level, texts } = pass({ op: 'shoot', value: -30, max: 500 });
    expect(texts).toEqual([level.army.count > 40 ? `+${level.army.count - 40}` : `−${40 - level.army.count}`]);
  });

  it('a weapon gate has only its symbol and name', () => {
    expect(pass({ op: 'weapon', weapon: 'rocket' })).toMatchObject({ texts: [WEAPON_ICONS.rocket, 'RAKETE'], confetti: 0 });
  });

  it('lets a lost level wait until the number has been read', () => {
    const { level, scene } = pass({ op: 'sub', value: 50 });
    expect(level.outcome).toBe('defeat');
    expect(scene.settled()).toBe(false);
  });
});

describe('LevelScene: gliding gates (#25)', () => {
  it('are drawn at the same moment as the army, whatever the frame rate', () => {
    const level = createLevelRun(MOVING_LEVEL.track, 10, 'pistol', MOVING_LEVEL.boss, { ...CONFIG, speed: RUN_SPEED });
    const scene = new LevelScene(level, labels);
    const panels = scene.gateView.group.children[0] as THREE.InstancedMesh;
    const row = level.gatePairs[0]!;
    if (!isGliding(row)) throw new Error('expected a gliding gate');
    const matrix = new THREE.Matrix4();
    for (let f = 0; level.army.distance < row.distance - 1; f++) {
      stepLevel(level, [1 / 60, 1 / 144, 1 / 47][f % 3]!, 0);
      scene.update(1 / 60, f);
      panels.getMatrixAt(0, matrix);
      // The army has run for `distance / speed` seconds: that is the moment on screen.
      expect(matrix.elements[12]).toBeCloseTo(glideX(row, level.shown.army.distance / RUN_SPEED), 5);
    }
  });
});

describe('LevelScene: archers (#45)', () => {
  it('leans them back, further and further, before the first volley (#182)', () => {
    const { level, scene, step } = setup(null, 100, 'pistol', [{ z: 45, count: 1, speed: 0, type: 'archer' }]);
    const matrix = new THREE.Matrix4();
    /** How far the archer's head is behind its feet, away from the army. */
    const lean = () => {
      scene.enemyView.bodies.archer!.getMatrixAt(0, matrix);
      return -new THREE.Vector3().setFromMatrixColumn(matrix, 1).z;
    };
    const leans: number[] = [];
    for (let f = 0; f < 600 && level.volleys.length === 0; f++) {
      step();
      if (level.volleys.length === 0) leans.push(lean());
    }
    expect(level.volleys).toHaveLength(1);
    const least = Math.min(...leans);
    const most = Math.max(...leans);
    expect(leans[0]).toBeCloseTo(least);
    expect(leans.at(-1)).toBeCloseTo(most);
    expect(most - least).toBeGreaterThan(0.3);
    // Fully drawn for a moment that can be seen.
    expect(leans.filter((l) => most - l < 0.01).length * DT).toBeGreaterThan(0.2);
  });

  it('shows every volley flying and what it took when it lands', () => {
    const { level, scene, step } = setup(null, 100, 'pistol', [{ z: 45, count: 60, speed: 0, type: 'archer' }]);
    let flying = 0;
    for (let f = 0; f < 600 && level.arrowHits.length === 0; f++) {
      step();
      if (scene.enemyView.arrows!.active > 0) flying++;
    }
    expect(level.arrowHits).toEqual([{ index: 0, lost: 4 }]);
    expect(flying * DT).toBeCloseTo(ARROW_FLIGHT, 1);
    expect(scene.shownCount()).toBe(96);
    step();
    expect(shownLabels).toContain('−4');
  });
});

describe('LevelScene: what shakes the camera (#42)', () => {
  /** Every jolt until the level is over, with the frame it came in. */
  const jolts = ({ level, scene, step }: Pick<ReturnType<typeof setup>, 'level' | 'scene' | 'step'>, frames = 1500) => {
    const seen: { frame: number; jolt: number }[] = [];
    for (let frame = 0; frame < frames && level.outcome === null; frame++) {
      step();
      const jolt = scene.takeJolt();
      if (jolt > 0) seen.push({ frame, jolt });
    }
    return seen;
  };

  it('the fists of the boss hitting the bridge, once per strike', () => {
    const run = setup(null, 200, 'pistol', [], 1e6);
    let strikes = 0;
    const step = () => {
      run.step();
      strikes += run.level.strikes.length;
    };
    const seen = jolts({ ...run, step }, 1300);
    expect(strikes).toBeGreaterThan(2);
    expect(Math.abs(seen.length - strikes)).toBeLessThanOrEqual(1); // the last one may still be coming down
    expect(seen.every((j) => j.jolt === JOLT_BOSS)).toBe(true);
  });

  it('running into a crate, but not shooting it', () => {
    expect(jolts(setup({ z: 30, x: 0, width: 1.6, hp: 500, content: { kind: 'weapon' } }, 80), 500).map((j) => j.jolt)).toEqual([JOLT_CRATE]);
    expect(jolts(setup({ z: 30, x: 0, width: 1.6, hp: 60, content: { kind: 'weapon' } }, 80), 500)).toEqual([]);
  });

  it('no rocket and no shell, however many explode', () => {
    const run = setup(null, 100, 'rocket', [{ z: 40, count: 60, speed: 2 }]);
    addTank(run.level.army.tanks);
    expect(jolts(run, 500)).toEqual([]);
  });

  it('an obstacle, once however long it takes soldiers', () => {
    const abyss: Obstacle = { ...OBSTACLE_DEFAULTS.abyss, kind: 'abyss', x: 0, z: 30, phase: 0 };
    const track: Track = { width: 7, sections: [{ length: 60, obstacles: [abyss] }], finale: { length: 20 } };
    const level = createLevelRun(track, 200, 'pistol', DEFAULT_BOSS, CONFIG);
    const scene = new LevelScene(level, labels);
    let hits = 0;
    const step = () => {
      stepLevel(level, DT, 0);
      hits += level.obstacleHits.length;
      scene.handle(0);
      scene.update(DT, 0);
    };
    expect(jolts({ level, scene, step }, 500).map((j) => j.jolt)).toEqual([JOLT_OBSTACLE]);
    expect(hits).toBeGreaterThan(3);
  });
});

describe('Slow motion and the level (#42)', () => {
  /** Plays level 12 to its end; `slowAt`: from which second of the boss fight on, with a pause in the middle. */
  const play = (slowAt: number | null) => {
    const data = LEVELS[11]!;
    const level = createLevelRun(data.track, 400, 'rocket', data.boss, CONFIG);
    const slow = createSlowMotion();
    let frames = 0;
    let paused = 0;
    while (level.outcome === null && frames++ < 20_000) {
      if (slowAt !== null && (level.fight?.elapsed ?? 0) >= slowAt) startSlowMotion(slow);
      const pause = slow.since !== null && paused < 30;
      if (pause) paused++;
      stepLevel(level, stepSlowMotion(slow, pause ? 0 : DT), 0);
    }
    return { frames, outcome: level.outcome, army: level.army.count, steps: level.steps, elapsed: level.fight?.elapsed, hp: level.boss.hp };
  };

  it('ends the same with and without it, only later', () => {
    const { frames, ...plain } = play(null);
    expect(plain.outcome).not.toBeNull();
    expect(plain.elapsed).toBeGreaterThan(1);
    for (const at of [0, 0.5, 1]) {
      const { frames: slowFrames, ...slowed } = play(at);
      expect(slowed).toEqual(plain);
      expect(slowFrames).toBeGreaterThan(frames + 30);
    }
  });

  it('begins only once everything is decided, and is over before the result', () => {
    const { level, scene, step } = setup(null, 50, 'machineGun', [], 300);
    while (!scene.bossView.shownGone) step();
    expect(level.outcome).toBe('victory');
    const { count } = level.army;
    for (let i = 0; i < 120; i++) step();
    expect(level.army.count).toBe(count);
    const played = SLOW_SPEED * SLOW_HOLD + ((1 + SLOW_SPEED) / 2) * SLOW_BACK;
    expect(played).toBeLessThan(RESULT_DELAY);
  });

  it('shows the boss toppling, and lets it hit the bridge with a thud well before the result (#183)', () => {
    const slow = createSlowMotion();
    startSlowMotion(slow);
    const pose = { lean: 0, roll: 0, squash: 0, lift: 0 };
    let game = 0;
    let landed = 0;
    let real = 0;
    for (; game < RESULT_DELAY; real += DT) {
      game += stepSlowMotion(slow, DT);
      if (landed === 0 && game >= FALL_TIME) landed = real + DT;
      if (Math.abs(real - SLOW_HOLD) < DT / 2) expect(fallPose(game, pose).lean / LEAN_FALLEN).toBeGreaterThan(0.4);
    }
    expect(BOSS_FALL).toEqual({ sound: 'bossFall', delay: FALL_TIME });
    expect(landed).toBeGreaterThan(SLOW_HOLD);
    expect(landed).toBeLessThan(SLOW_HOLD + SLOW_BACK);
    expect(real - landed).toBeGreaterThan(0.35);
  });
});
