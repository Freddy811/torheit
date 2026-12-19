import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createArmyTrail, stepArmyTrail } from '../logic/army-trail.ts';
import { createEdgeSqueeze } from '../logic/edge-squeeze.ts';
import { ARMY_FORMATION, ARMY_MAX_HALF_WIDTH, ArmyView } from './army-view.ts';
import { FallingView } from './falling-view.ts';

const m = new THREE.Matrix4();
const p = new THREE.Vector3();

/** Position of figure i (relative to an army at the origin). */
function figure(view: ArmyView, i: number): THREE.Vector3 {
  view.mesh.getMatrixAt(i, m);
  return p.setFromMatrixPosition(m).clone();
}

function settle(view: ArmyView, size: number, seconds = 3): void {
  for (let t = 0; t < seconds; t += 1 / 60) view.update(size, 0, 0, t, 1 / 60);
}

describe('ArmyView', () => {
  it('draws at most 300 figures and keeps them within the width', () => {
    const view = new ArmyView();
    for (const size of [12, 300, 25_000]) {
      settle(view, size);
      expect(view.mesh.count).toBe(Math.min(size, 300));
      for (let i = 0; i < view.mesh.count; i++) {
        expect(Math.abs(figure(view, i).x)).toBeLessThanOrEqual(ARMY_MAX_HALF_WIDTH + 1e-4);
      }
    }
  });

  it('is narrower and longer when squeezed, with the outer side in place', () => {
    const view = new ArmyView();
    const bounds = () => {
      const all = Array.from({ length: view.mesh.count }, (_, i) => figure(view, i));
      const xs = all.map((f) => f.x);
      const zs = all.map((f) => f.z);
      return { left: Math.min(...xs), right: Math.max(...xs), length: Math.max(...zs) - Math.min(...zs) };
    };
    settle(view, 300);
    const free = bounds();
    const squeeze = createEdgeSqueeze();
    squeeze.amount.value = 1;
    squeeze.lean.value = 1;
    view.update(300, 0, 0, 0, 1 / 60, squeeze);
    const squeezed = bounds();
    expect(squeezed.right).toBeLessThanOrEqual(ARMY_MAX_HALF_WIDTH + 1e-4);
    expect(squeezed.right).toBeCloseTo(free.right, 1);
    expect(squeezed.left).toBeGreaterThan(free.left + 1);
    expect(squeezed.length).toBeGreaterThan(free.length * 1.2);
  });

  it.each([1, 20, 300])('squeezes the formation, never the figures themselves (%i figures)', (size) => {
    const view = new ArmyView();
    settle(view, size);
    const squeeze = createEdgeSqueeze();
    squeeze.amount.value = squeeze.lean.value = 1;
    view.update(size, 0, 0, 0, 1 / 60, squeeze);
    const scale = new THREE.Vector3();
    for (let i = 0; i < size; i++) {
      view.mesh.getMatrixAt(i, m);
      scale.setFromMatrixScale(m);
      for (const s of scale.toArray()) expect(s).toBeCloseTo(1, 5);
    }
    if (size === 1) expect(figure(view, 0).x).toBeCloseTo(0, 5);
  });

  it.each([1, 20, 300])('trails with the rear only, and never over the edge (%i figures)', (size) => {
    const view = new ArmyView();
    settle(view, size);
    const still = Array.from({ length: size }, (_, i) => figure(view, i));
    const trail = createArmyTrail();
    stepArmyTrail(trail, 0, 1 / 60);
    stepArmyTrail(trail, -0.6, 1 / 20); // quickly to the left: the rear is still further right
    const draw = (x: number, edge: number) => {
      view.update(size, x, 0, 0, 1 / 60, createEdgeSqueeze(), trail, edge);
      return still.map((f, i) => ({ behind: f.z, dx: figure(view, i).x - x - f.x, x: figure(view, i).x }));
    };
    const free = draw(0, Infinity);
    for (const f of free) if (f.behind <= 0) expect(f.dx).toBeCloseTo(0, 3);
    if (size > 1) expect(Math.max(...free.map((f) => f.dx))).toBeGreaterThan(0.25);

    const edge = 3.25;
    const atEdge = draw(edge - ARMY_FORMATION.halfWidth(size), edge);
    for (const f of atEdge) expect(f.x).toBeLessThanOrEqual(edge + 1e-3);
  });

  it('keeps new figures on the bridge when the army grows at the edge', () => {
    const view = new ArmyView();
    for (let i = 0; i < 180; i++) view.update(20, 1.8, 0, 0, 1 / 60);
    view.update(40, 1.8, 0, 0, 1 / 60, createEdgeSqueeze(), createArmyTrail(), 3.25);
    for (let i = 0; i < 40; i++) expect(figure(view, i).x).toBeLessThanOrEqual(3.25 + 1e-6);
  });

  it('closes gaps softly after losses', () => {
    const view = new ArmyView();
    settle(view, 300);
    view.update(100, 0, 0, 0, 1 / 60);
    expect(view.mesh.count).toBe(100);
    // Right after the losses some figures are still far from their place …
    const target = { x: 0, z: 0 };
    let maxGap = 0;
    for (let i = 0; i < 100; i++) {
      ARMY_FORMATION.offset(i, 100, target);
      const f = figure(view, i);
      maxGap = Math.max(maxGap, Math.hypot(f.x - target.x, f.z - target.z));
    }
    expect(maxGap).toBeGreaterThan(1);
    // … and glide there within a second or two, without jumping.
    settle(view, 100, 2);
    for (let i = 0; i < 100; i++) {
      ARMY_FORMATION.offset(i, 100, target);
      const f = figure(view, i);
      expect(Math.hypot(f.x - target.x, f.z - target.z)).toBeLessThan(0.05);
    }
  });

  it('lets new figures appear outside and move in', () => {
    const view = new ArmyView();
    settle(view, 12);
    view.update(36, 0, 0, 0, 0);
    const target = { x: 0, z: 0 };
    ARMY_FORMATION.offset(35, 36, target);
    const f = figure(view, 35);
    expect(Math.hypot(f.x, f.z)).toBeGreaterThan(Math.hypot(target.x, target.z));
  });

  it.each([
    [40, 30, 10],
    [300, 250, 50],
    // Above 300 the army stays full on screen; a share of the figures falls anyway.
    [5000, 4950, 9],
    [6000, 4200, 90],
  ])('lets soldiers fall when %i become %i', (from, to, fallen) => {
    const view = new ArmyView();
    const falling = new FallingView(3.25);
    const draw = (size: number) =>
      view.update(size, 0, 0, 0, 1 / 60, createEdgeSqueeze(), createArmyTrail(), 3.25, falling);
    for (let i = 0; i < 60; i++) draw(from);
    expect(falling.figures.active).toBe(0);
    draw(to);
    expect(falling.figures.active).toBe(fallen);
    expect(view.mesh.count).toBe(Math.min(to, 300));
    draw(to);
    expect(falling.figures.active).toBe(fallen);
  });

  it('refills a full army from its whole rear, not from one place', () => {
    const view = new ArmyView();
    settle(view, 5000);
    const end = ARMY_FORMATION.halfLength(5000) - 0.5;
    for (let size = 4990; size > 4700; size -= 10) view.update(size, 0, 0, 0, 1 / 60);
    const rear = Array.from({ length: 300 }, (_, i) => figure(view, i)).filter((f) => f.z > end);
    expect(rear.filter((f) => f.x < -0.7).length).toBeGreaterThan(1);
    expect(rear.filter((f) => f.x > 0.7).length).toBeGreaterThan(1);
    expect(Math.max(...rear.map((f) => f.z))).toBeLessThan(end + 0.6);
  });

  it('does not show a new level\'s small army as losses', () => {
    const view = new ArmyView();
    const falling = new FallingView();
    view.update(5000, 0, -300, 0, 1 / 60, undefined, undefined, Infinity, falling);
    view.reset();
    view.update(1, 0, 0, 0, 1 / 60, undefined, undefined, Infinity, falling);
    expect(falling.figures.active).toBe(0);
    expect(view.mesh.count).toBe(1);
  });
});
