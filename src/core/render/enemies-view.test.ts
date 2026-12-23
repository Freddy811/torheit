import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ARROW_FLIGHT, SHIELD_ENEMY_HP, STANDARD_ENEMY_HP, closeRanks, createEnemyGroup, groupHalfLength } from '../logic/enemies.ts';
import { FORMATION_SPACING } from './army-view.ts';
import { CONTACT_TIME, EnemiesView } from './enemies-view.ts';
import { FallingView } from './falling-view.ts';
import type { NumberLabels } from './number-label.ts';

const DT = 1 / 60;
const m = new THREE.Matrix4();

function setup(count: number, speed = 0, hp = STANDARD_ENEMY_HP) {
  const init = { count, z: 30, speed, hp };
  const group = createEnemyGroup(init);
  const falling = new FallingView(3.25);
  let labelZ = 0;
  let labels = 0;
  const numbers = {
    add: (text: string, _x: number, _y: number, z: number) => {
      if (text.startsWith('−')) return;
      labels++;
      labelZ = z;
    },
  } as unknown as NumberLabels;
  const view = new EnemiesView([init], numbers, falling);
  let time = 0;
  return {
    group,
    view,
    falling,
    /** One frame in which `shots` hit and the logic kills `killed`, seen after `delay` seconds. */
    frame(killed = 0, delay = DT / 2, shots = killed) {
      time += DT;
      group.z -= group.speed * DT;
      group.count -= killed;
      closeRanks(group, killed, FORMATION_SPACING);
      view.hit(0, killed, delay, shots);
      labels = 0;
      view.update(DT, [group], 0, time);
      falling.update(DT);
    },
    standing: () => view.bodies.plain!.count,
    fallen: () => falling.mesh.count,
    labels: () => labels,
    labelZ: () => labelZ,
    /** Scene z of the figure closest to the army. */
    front: () => {
      let z = -Infinity;
      for (let i = 0; i < view.bodies.plain!.count; i++) {
        view.bodies.plain!.getMatrixAt(i, m);
        z = Math.max(z, m.elements[14]!);
      }
      return z;
    },
  };
}

describe('EnemiesView: enemies that were hit fall (#111)', () => {
  it('lets exactly those fall whose shots land, not before', () => {
    const s = setup(14);
    s.frame();
    expect([s.standing(), s.fallen()]).toEqual([14, 0]);
    s.frame(3, 0.2);
    expect([s.standing(), s.fallen()]).toEqual([14, 0]);
    for (let t = 0; t < 0.2; t += DT) s.frame();
    expect([s.standing(), s.fallen()]).toEqual([11, 3]);
    for (let t = 0; t < 1; t += DT) s.frame();
    expect([s.standing(), s.fallen()]).toEqual([11, 0]);
  });

  it('keeps a horde of thousands full at first, then thins it out, with a front that stays put', () => {
    const s = setup(5000);
    s.frame();
    const front = -(30 - groupHalfLength(5000, FORMATION_SPACING));
    expect(s.standing()).toBe(300);
    expect(s.front()).toBeCloseTo(front, 0);
    const firstLabel = s.labelZ();
    let last = 300;
    while (s.group.count > 0) {
      s.frame(Math.min(20, s.group.count));
      expect(s.standing()).toBeLessThanOrEqual(last);
      last = s.standing();
      if (s.group.count === 2600) expect([last, s.fallen() > 10]).toEqual([300, true]);
      if (s.group.count === 1000) expect([last < 200, s.fallen() > 10]).toEqual([true, true]);
      if (s.group.count === 0) break;
      // The logic's front row: in sight, never overrun by the figures moving up.
      expect(s.front()).toBeLessThanOrEqual(front + 0.02);
      if (last > 50) expect(s.front()).toBeGreaterThan(front - 1.4);
      expect(s.labels()).toBe(1);
    }
    expect(s.labelZ()).toBeGreaterThan(firstLabel + 2); // the number follows the shorter horde
    s.frame();
    expect(s.view.shownGone(0)).toBe(true);
    expect([s.standing(), s.labels()]).toEqual([0, 0]);
  });

  it('closes gaps softly: nobody standing jumps', () => {
    const s = setup(300);
    s.frame();
    const positions = () =>
      Array.from({ length: s.standing() }, (_, i) => {
        s.view.bodies.plain!.getMatrixAt(i, m);
        return [m.elements[12]!, m.elements[14]!] as const;
      });
    for (let f = 0; f < 60; f++) {
      const before = positions();
      s.frame(4);
      for (const [x, z] of positions()) {
        const way = Math.min(...before.map((p) => Math.hypot(p[0] - x, p[1] - z)));
        expect(way).toBeLessThan(0.6);
      }
    }
  });

  it('sends new ones running from behind, out of nothing and without a jump (#122)', () => {
    const s = setup(5000);
    s.frame();
    const front = -(30 - groupHalfLength(5000, FORMATION_SPACING));
    const rear = front - 2 * groupHalfLength(5000, FORMATION_SPACING);
    const figures = () =>
      Array.from({ length: s.standing() }, (_, i) => {
        s.view.bodies.plain!.getMatrixAt(i, m);
        const e = m.elements;
        return { x: e[12]!, z: e[14]!, size: Math.hypot(e[0]!, e[1]!, e[2]!) };
      });
    const isRunner = (f: { z: number; size: number }) => f.z < rear - 0.5 && f.size > 0.9;
    expect(figures().some(isRunner)).toBe(false);
    let runners = 0;
    for (let f = 0; f < 90; f++) {
      const before = figures();
      s.frame(20);
      const now = figures();
      expect(now.length).toBe(300);
      runners = Math.max(runners, now.filter(isRunner).length);
      for (const p of now) {
        expect(Math.abs(p.x)).toBeLessThan(2.3);
        // Whoever can be seen was there a moment ago, about as big.
        if (p.size < 0.2) continue;
        const was = before.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.3 && Math.abs(b.size - p.size) < 0.3);
        expect(was).toBe(true);
      }
    }
    expect(runners).toBeGreaterThan(10);
    // Once the shooting stops they have all arrived.
    for (let t = 0; t < 2; t += DT) s.frame();
    expect(figures().some(isRunner)).toBe(false);
    expect(s.front()).toBeCloseTo(front, 0);
  });

  it('replaces nobody in a horde that has a figure for every enemy', () => {
    const s = setup(300);
    s.frame();
    let fallen = 0;
    for (let f = 0; f < 50; f++) {
      const before = s.falling.figures.active;
      s.view.hit(0, 1, 0);
      s.group.count--;
      s.view.update(DT, [s.group], 0, f * DT);
      fallen += s.falling.figures.active - before;
    }
    expect(fallen).toBe(50);
    expect(s.standing()).toBe(250);
  });

  it('leaves room in the pool of falling figures for real losses (#122)', () => {
    const s = setup(20_000);
    s.frame();
    for (let f = 0; f < 60; f++) {
      s.frame(150);
      expect(s.falling.figures.active).toBeLessThanOrEqual(s.falling.figures.capacity / 5);
    }
    expect(s.standing()).toBe(300);
  });

  it('lets the enemies of a contact fight fall while it lasts', () => {
    const s = setup(200);
    s.frame();
    s.group.count = 0;
    s.view.contact(0, 200, 10);
    let most = 0;
    for (let t = 0; t < CONTACT_TIME + DT; t += DT) {
      s.frame();
      most = Math.max(most, s.fallen());
    }
    expect(most).toBeGreaterThan(100);
    expect(s.standing()).toBe(0);
    for (let t = 0; t < 1; t += DT) s.frame();
    expect(s.falling.mesh.visible).toBe(false); // no draw call while nobody falls
  });

  it('starts fresh after a reset', () => {
    const s = setup(50);
    s.frame(20);
    s.frame();
    s.falling.figures.clear();
    s.group.count = 50;
    s.group.z = 30;
    s.view.reset();
    s.frame();
    expect([s.standing(), s.fallen()]).toEqual([50, 0]);
  });
});

describe('EnemiesView: shields (#117)', () => {
  /** Shields brighter than at rest. */
  const lit = (view: EnemiesView) => {
    let n = 0;
    for (const { count, instanceColor } of [view.shields!, view.battered!]) {
      for (let i = 0; i < count; i++) if (instanceColor!.getX(i) > 1.01) n++;
    }
    return n;
  };

  it('costs nothing for hordes without', () => {
    expect(setup(20).view.shields).toBeNull();
  });

  it('gives every figure one, where the figure is', () => {
    const s = setup(20, 0, SHIELD_ENEMY_HP);
    s.frame();
    const shield = new THREE.Matrix4();
    expect([s.view.shields!.visible, s.view.shields!.count]).toEqual([true, 20]);
    for (let i = 0; i < 20; i++) {
      s.view.bodies.plain!.getMatrixAt(i, m);
      s.view.shields!.getMatrixAt(i, shield);
      expect(shield).toEqual(m);
    }
    for (let i = 0; i < 60; i++) s.frame(i === 0 ? 20 : 0);
    expect(s.view.shields!.visible).toBe(false);
  });

  it('are bigger and of another metal the more they take (#164)', () => {
    const looks = [SHIELD_ENEMY_HP, 140].map((hp) => {
      const { view, frame } = setup(20, 0, hp);
      frame();
      const shield = new THREE.Matrix4();
      view.shields!.getMatrixAt(0, shield);
      return { size: shield.getMaxScaleOnAxis(), blue: view.shields!.instanceColor!.getZ(0) };
    });
    expect(looks[1]!.size).toBeGreaterThan(looks[0]!.size);
    expect(new Set(looks.map(({ blue }) => blue)).size).toBe(2);
  });

  it('light up when shots land that kill nobody, and calm down again', () => {
    const s = setup(20, 0, SHIELD_ENEMY_HP);
    s.frame();
    s.frame(0, 0.2, 3);
    expect(lit(s.view)).toBe(0);
    let most = 0;
    for (let t = 0; t < 0.25; t += DT) {
      s.frame();
      most = Math.max(most, lit(s.view));
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(3);
    expect([s.standing(), s.fallen()]).toEqual([20, 0]);
    for (let t = 0; t < 0.5; t += DT) s.frame();
    expect(lit(s.view)).toBe(0);
  });

  it('stay darker after a hit and break when they have lost a good part of their HP (#46)', () => {
    const s = setup(1, 0, 10);
    const color = (mesh: THREE.InstancedMesh | null) => mesh!.instanceColor!.getX(0);
    const calm = () => {
      for (let t = 0; t < 1; t += DT) s.frame();
      return [s.view.shields!.count, s.view.battered!.count];
    };
    expect(calm()).toEqual([1, 0]);
    expect(color(s.view.shields)).toBeCloseTo(1);
    s.frame(0, DT / 2, 1);
    expect(calm()).toEqual([1, 0]);
    expect(color(s.view.shields)).toBeLessThan(0.8);
    s.frame(0, DT / 2, 4);
    expect(calm()).toEqual([0, 1]);
    const half = color(s.view.battered);
    s.frame(0, DT / 2, 4);
    calm();
    expect(color(s.view.battered)).toBeLessThan(half);
    s.view.reset();
    expect(calm()).toEqual([1, 0]);
  });

  it('let the ones with the worst shields fall first (#46)', () => {
    const s = setup(20, 0, 10);
    for (let i = 0; i < 6; i++) s.frame(0, DT / 2, 1);
    s.frame(0, DT / 2, 4);
    s.frame();
    const hurt = () => {
      let n = s.view.battered!.count;
      for (let i = 0; i < s.view.shields!.count; i++) if (Math.abs(s.view.shields!.instanceColor!.getZ(i) - 1) > 1e-6) n++;
      return n;
    };
    for (let t = 0; t < 1; t += DT) s.frame();
    const before = hurt();
    expect(before).toBeGreaterThan(1);
    s.frame(1, DT / 2, 0);
    for (let t = 0; t < 1; t += DT) s.frame();
    expect(hurt()).toBe(before - 1);
  });
});

describe('EnemiesView: types (#45)', () => {
  const groups = ([{ type: 'runner' }, { type: 'archer' }, {}] as const).map((type, i) => ({ count: 5, z: 20 + 10 * i, speed: 0, ...type }));
  const numbers = { add: () => {} } as unknown as NumberLabels;

  it('gives runners, archers and all others a body of their own (#46)', () => {
    const view = new EnemiesView(groups, numbers);
    view.update(DT, groups.map(createEnemyGroup), 0, 0);
    const bodies = [view.bodies.plain!, view.bodies.runner!, view.bodies.archer!];
    expect(bodies.map((mesh) => [mesh.count, mesh.visible])).toEqual([[5, true], [5, true], [5, true]]);
    const size = bodies.map(({ geometry }) => {
      geometry.computeBoundingBox();
      return geometry.boundingBox!.getSize(new THREE.Vector3());
    });
    // Runners are stretched out along the way, archers taller and wider with the bow, shapes that show at any size.
    expect(size[1]!.z).toBeGreaterThan(2 * size[0]!.z);
    expect(size[2]!.y).toBeGreaterThan(1.2 * size[0]!.y);
    expect(size[2]!.x).toBeGreaterThan(1.4 * size[0]!.x);
  });

  it('gives runners a smaller shield than the others (#46)', () => {
    const size = ([undefined, 'runner'] as const).map((type) => {
      const init = { count: 1, z: 20, speed: 0, hp: 20, ...(type ? { type } : {}) };
      const view = new EnemiesView([init], numbers);
      view.update(DT, [createEnemyGroup(init)], 0, 0);
      view.shields!.getMatrixAt(0, m);
      return m.getMaxScaleOnAxis();
    });
    expect(size[1]!).toBeLessThan(0.7 * size[0]!);
  });

  it('shows arrows until they land, and has none without archers', () => {
    const view = new EnemiesView(groups, numbers);
    const states = groups.map(createEnemyGroup);
    view.update(DT, states, 0, 0);
    view.volley(1, 5, 0, 1, 6);
    view.update(ARROW_FLIGHT / 2, states, 0, 0);
    expect(view.arrows!.active).toBe(5);
    view.update(ARROW_FLIGHT / 2 + DT, states, 0, 0);
    expect(view.arrows!.active).toBe(0);
    const plain = new EnemiesView([groups[2]!], numbers);
    expect(plain.arrows).toBeNull();
    expect([plain.bodies.runner, plain.bodies.archer]).toEqual([null, null]);
  });
});
