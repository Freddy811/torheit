import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createArmyTrail, stepArmyTrail } from '../logic/army-trail.ts';
import { createEdgeSqueeze } from '../logic/edge-squeeze.ts';
import { createFallPose } from '../logic/falling.ts';
import { FIGURE_RADIUS, OBSTACLE_DEFAULTS, createObstacleState, distanceFrom, obstacleRect, stepObstacle, type ObstacleKind } from '../logic/obstacles.ts';
import { ARMY_FORMATION, ARMY_MAX_HALF_WIDTH, ArmyView } from './army-view.ts';
import { STUMBLE_TIME } from '../logic/stumble.ts';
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

  describe('stumbling (#121)', () => {
    /** Forward lean and sideways roll a running figure never reaches: whoever is beyond stumbles. */
    const stumbling = (view: ArmyView): number[] =>
      Array.from({ length: view.mesh.count }, (_, i) => i).filter((i) => {
        view.mesh.getMatrixAt(i, m);
        return m.elements[5]! < 0.95; // y of the figure's own up direction
      });
    /** Runs for `seconds` (speed 10) and calls `each` after every frame. */
    const run = (view: ArmyView, size: (t: number) => number, seconds: number, each: (t: number) => void, falling?: FallingView) => {
      for (let f = 0; f < seconds * 60; f++) {
        const t = f / 60;
        view.update(size(t), 0, -10 * t, t, 1 / 60, undefined, undefined, 3.25, falling);
        each(t);
      }
    };

    it.each([1, 20, 300, 5000])('lets one figure at a time stumble and recover (%i soldiers)', (size) => {
      const view = new ArmyView([2, 3]);
      let frames = 0;
      let begins = 0;
      let before = 0;
      run(view, () => size, 60, () => {
        const now = stumbling(view).length;
        expect(now).toBeLessThanOrEqual(1);
        if (now > before) begins++;
        frames += now;
        before = now;
      });
      expect(begins).toBeGreaterThanOrEqual(20);
      expect(begins).toBeLessThanOrEqual(30);
      expect(frames / begins / 60).toBeLessThan(STUMBLE_TIME);
      expect(view.mesh.count).toBe(Math.min(size, 300));
    });

    it('does not happen while the army stands', () => {
      const view = new ArmyView([1, 1.5]);
      for (let t = 0; t < 20; t += 1 / 60) {
        view.update(50, 0, 0, t, 1 / 60);
        expect(stumbling(view)).toEqual([]);
      }
    });

    it('loses the same soldiers at the same places with and without it', () => {
      const losses = (pause: readonly [number, number]) => {
        const view = new ArmyView(pause);
        const falling = new FallingView(3.25);
        let seen = '';
        run(view, (t) => 300 - Math.floor(t * 20), 14, () => (seen += `${view.mesh.count}/${falling.figures.active} `), falling);
        return { seen, places: Array.from({ length: view.mesh.count }, (_, i) => figure(view, i).x.toFixed(4)) };
      };
      expect(losses([900, 901])).toEqual(losses([100, 101]));
      expect(losses([2, 900]).seen).toEqual(losses([900, 901]).seen);
    });

    it('does not jump when others fall and close the gaps', () => {
      const view = new ArmyView([1, 1.2]);
      let last: THREE.Vector3 | null = null;
      let checked = 0;
      run(view, (t) => (t < 1 ? 300 : Math.max(20, 300 - Math.floor((t - 1) * 40))), 8, (t) => {
        const [i] = stumbling(view);
        const now = i === undefined ? null : figure(view, i).setZ(figure(view, i).z + 10 * t);
        if (now && last) {
          checked++;
          expect(now.distanceTo(last)).toBeLessThan(0.35); // the next place is up to 1.2 away
        }
        last = now;
      });
      expect(checked).toBeGreaterThan(100);
    });

    it('falls from where it was when it is hit itself', () => {
      const view = new ArmyView([1, 1.2]);
      const falling = new FallingView(3.25);
      const up = new THREE.Vector3();
      let middle: THREE.Vector3 | null = null;
      let hit = false;
      for (let f = 0; f < 600 && !hit; f++) {
        const t = f / 60;
        const z = -10 * t;
        hit = middle !== null;
        view.update(hit ? 0 : 1, 0, z, t, 1 / 60, undefined, undefined, 3.25, falling);
        falling.update(0);
        if (!hit && stumbling(view).length > 0) {
          view.mesh.getMatrixAt(0, m);
          up.setFromMatrixColumn(m, 1);
          middle = figure(view, 0).addScaledVector(up, 0.45).setZ(0).add(new THREE.Vector3(0, 0, m.elements[14]! - z + up.z * 0.45));
        } else if (hit) {
          falling.mesh.getMatrixAt(0, m);
          const now = new THREE.Vector3().setFromMatrixColumn(m, 1);
          expect(now.angleTo(up)).toBeLessThan(0.2);
          const at = new THREE.Vector3().setFromMatrixPosition(m).addScaledVector(now, 0.45);
          expect(at.setZ(at.z - z).distanceTo(middle!)).toBeLessThan(0.12);
        }
      }
      expect(hit).toBe(true);
    });
  });

  describe('at an obstacle (#32)', () => {
    /** Runs an army of `size` past an obstacle on the left; `each` after every frame. */
    const pass = (kind: ObstacleKind, size: number, each: (v: { view: ArmyView; falling: FallingView; now: number; t: number; z: number; passing: boolean }) => void, more?: (army: { count: number }) => void, x = -0.8) => {
      const state = createObstacleState({ ...OBSTACLE_DEFAULTS[kind], kind, x: -2, z: 30, phase: 0 });
      const view = new ArmyView([900, 901]);
      const falling = new FallingView(3.25);
      const army = { count: size, distance: 15, x, tanks: [] };
      const hits: { index: number; lost: number }[] = [];
      const obstacles = { states: [state], hits, time: 0 };
      for (let i = 0; i < 120; i++) view.update(size, army.x, -army.distance, 0, 1 / 60, undefined, undefined, 3.25, falling, obstacles);
      let steps = 360;
      while (army.distance < 50) {
        let lost = 0;
        for (let k = 0; k < 4; k++) {
          army.distance += 10 / 240;
          lost += stepObstacle(state, army, ++steps / 240, ARMY_FORMATION);
        }
        hits.length = 0;
        if (lost > 0) hits.push({ index: 0, lost });
        more?.(army);
        obstacles.time = steps / 240;
        const before = falling.figures.active;
        view.update(army.count, army.x, -army.distance, steps / 240, 1 / 60, undefined, undefined, 3.25, falling, obstacles);
        each({ view, falling, now: falling.figures.active - before, t: obstacles.time, z: army.distance, passing: state.status === 'passing' });
        falling.update(1 / 60);
      }
      return { state, army, view };
    };

    it.each([
      ['saw', 30], ['hammer', 30], ['abyss', 30], ['roller', 30],
      ['saw', 300], ['hammer', 300], ['abyss', 300], ['roller', 300],
      ['saw', 5000], ['hammer', 5000], ['abyss', 5000], ['roller', 5000],
    ] as const)('lets those fall whom the %s touches, one for every place it empties (%i soldiers)', (kind, size) => {
      const o = { ...OBSTACLE_DEFAULTS[kind], kind, x: -2, z: 30, phase: 0 };
      const pose = createFallPose();
      let fell = 0;
      const { state } = pass(kind, size, ({ view, falling, now, t, passing }) => {
        fell += now;
        for (let i = falling.figures.active - now; i < falling.figures.active; i++) {
          falling.figures.pose(i, pose);
          expect(distanceFrom(obstacleRect(o, t), pose.x, -pose.z)).toBeLessThan(FIGURE_RADIUS + 0.2);
        }
        if (passing) expect(view.mesh.count).toBe(view.figures);
      });
      const emptied = state.fallen.reduce((a, b) => a + b, 0);
      expect(emptied).toBeGreaterThan(0);
      expect(fell).toBe(emptied);
    });

    it.each([60, 300, 5000])('keeps the gaps open over the abyss, then closes them (%i soldiers)', (size) => {
      const o = { ...OBSTACLE_DEFAULTS.abyss, kind: 'abyss' as const, x: -2, z: 30, phase: 0 };
      let most = 0;
      const { view, army } = pass('abyss', size, ({ view: v, t }) => {
        let over = 0;
        for (let i = 0; i < v.mesh.count; i++) {
          const f = figure(v, i);
          if (distanceFrom(obstacleRect(o, t), f.x, -f.z) < -0.15) over++;
        }
        most = Math.max(most, over);
      });
      // Above 300 the army spreads a little as it shrinks; the logic does so at once, the figures glide.
      expect(most).toBeLessThanOrEqual(size > 300 ? 1 : 0);
      expect(army.count).toBeLessThan(size);
      expect(view.mesh.count).toBe(Math.min(300, army.count));
      for (let i = 0; i < 180; i++) view.update(army.count, 0, 0, 0, 1 / 60);
      const target = { x: 0, z: 0 };
      for (let i = 0; i < view.mesh.count; i++) {
        ARMY_FORMATION.offset(i, army.count, target);
        const f = figure(view, i);
        expect(Math.hypot(f.x - target.x, f.z - target.z)).toBeLessThan(0.05);
      }
    });

    it('follows gates and fights next to the obstacle', () => {
      for (const [size, change] of [[60, 80], [60, -20], [300, 500], [400, -250]] as const) {
        let done = false;
        const { view, army } = pass(
          'abyss',
          size,
          ({ view: v }) => expect(Number.isFinite(figure(v, v.mesh.count - 1).x)).toBe(true),
          (a) => {
            if (done || a.count === size) return;
            done = true;
            a.count = Math.max(1, a.count + change);
          },
        );
        expect(done).toBe(true);
        expect(view.mesh.count).toBe(Math.min(300, army.count));
      }
    });

    it('is gone without a trace when nobody is left', () => {
      const { view, army } = pass('abyss', 3, () => {}, undefined, -2);
      expect(army.count).toBe(0);
      expect(view.figures).toBe(0);
      view.update(5, 0, 0, 0, 1 / 60);
      expect(view.mesh.count).toBe(5);
    });
  });
});
