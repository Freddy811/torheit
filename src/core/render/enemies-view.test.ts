import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { closeRanks, createEnemyGroup, groupHalfLength } from '../logic/enemies.ts';
import { FORMATION_SPACING } from './army-view.ts';
import { CONTACT_TIME, EnemiesView } from './enemies-view.ts';
import { FallingView } from './falling-view.ts';
import type { NumberLabels } from './number-label.ts';

const DT = 1 / 60;
const m = new THREE.Matrix4();

function setup(count: number, speed = 0) {
  const init = { count, z: 30, speed };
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
    /** One frame in which the logic kills `killed`, seen after `delay` seconds. */
    frame(killed = 0, delay = DT / 2) {
      time += DT;
      group.z -= group.speed * DT;
      group.count -= killed;
      closeRanks(group, killed, FORMATION_SPACING);
      view.hit(0, killed, delay);
      labels = 0;
      view.update(DT, [group], 0, 0, time);
      falling.update(DT);
    },
    standing: () => view.mesh.count,
    fallen: () => falling.mesh.count,
    labels: () => labels,
    labelZ: () => labelZ,
    /** Scene z of the figure closest to the army. */
    front: () => {
      let z = -Infinity;
      for (let i = 0; i < view.mesh.count; i++) {
        view.mesh.getMatrixAt(i, m);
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

  it('thins out a horde of thousands from the first hits on, with a front that stays put', () => {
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
      if (s.group.count === 2500) {
        expect(last).toBeLessThan(220);
        expect(s.fallen()).toBeGreaterThan(10);
      }
      if (s.group.count === 0) break;
      // The logic's front row: in sight, never overrun by the figures moving up.
      expect(s.front()).toBeLessThanOrEqual(front + 0.02);
      if (last > 40) expect(s.front()).toBeGreaterThan(front - 1.2);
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
        s.view.mesh.getMatrixAt(i, m);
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
