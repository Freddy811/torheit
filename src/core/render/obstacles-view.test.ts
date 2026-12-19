import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OBSTACLE_DEFAULTS, hammerLift, obstacleRect, type Obstacle, type ObstacleKind } from '../logic/obstacles.ts';
import { ObstaclesView } from './obstacles-view.ts';

const obstacle = (kind: ObstacleKind, x: number, z = 30): Obstacle => ({ ...OBSTACLE_DEFAULTS[kind], kind, x, z, phase: 0 });

/** Bounds of the only moving part, as drawn; null if there is none in the picture. */
function bounds(view: ObstaclesView, kind: ObstacleKind): THREE.Box3 | null {
  const mesh = view.parts[kind]!;
  if (!mesh.visible) return null;
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(0, m);
  const p = new THREE.Vector3();
  const box = new THREE.Box3();
  const position = mesh.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) box.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(m));
  return box;
}

const drawCalls = (view: ObstaclesView): number => {
  let n = 0;
  view.group.traverseVisible((o) => (n += o instanceof THREE.Mesh ? 1 : 0));
  return n;
};

describe('ObstaclesView', () => {
  it.each([
    ['saw', -2.5],
    ['roller', 2.5],
    ['hammer', 2.5],
    ['hammer', -2.5],
  ] as const)('draws a %s (x %d) exactly where it hurts, at any time', (kind, x) => {
    const o = obstacle(kind, x);
    const view = new ObstaclesView([o], 7);
    let hurting = 0;
    for (let t = 0; t < 2 * o.period; t += o.period / 23) {
      if (hammerLift(o, t) > 0) continue;
      hurting++;
      view.update(t, 20);
      const box = bounds(view, kind)!;
      const rect = obstacleRect(o, t);
      const outer = Math.sign(x);
      const inner = outer > 0 ? box.min.x : -box.max.x;
      expect(inner).toBeGreaterThan(outer * rect.x - rect.width / 2 - 0.02);
      expect(inner).toBeLessThan(outer * rect.x - rect.width / 2 + 0.05);
      if (kind !== 'hammer') expect(box.max.x - box.min.x).toBeLessThan(rect.width + 0.05); // its arm reaches over the edge
      expect(Math.abs(-box.min.z - (rect.distance + rect.depth / 2))).toBeLessThan(0.05);
      expect(Math.abs(-box.max.z - (rect.distance - rect.depth / 2))).toBeLessThan(0.05);
      expect(box.min.y).toBeLessThan(0.05); // on the ground
    }
    expect(hurting).toBeGreaterThan(5);
  });

  it.each([2.5, -2.5])('lifts the hammer away from the side the army escapes to (x %d)', (x) => {
    const o = obstacle('hammer', x);
    const view = new ObstaclesView([o], 7);
    const inner = (t: number) => {
      view.update(t, 20);
      const box = bounds(view, 'hammer')!;
      return { height: box.max.y, x: x > 0 ? box.min.x : -box.max.x };
    };
    const down = inner(0);
    const up = inner(0.75 * o.period);
    expect(hammerLift(o, 0.75 * o.period)).toBe(1);
    expect(up.height).toBeGreaterThan(down.height + 1);
    expect(up.x).toBeGreaterThan(down.x + 0.5);
  });

  it('costs nothing without obstacles, else one draw call for the ground and one per kind in sight', () => {
    expect(new ObstaclesView([], 7).group.children).toHaveLength(0);
    const kinds: ObstacleKind[] = ['saw', 'saw', 'hammer', 'abyss', 'abyss', 'roller', 'roller'];
    const view = new ObstaclesView(kinds.map((k, i) => obstacle(k, -2.5, 30 + i * 5)), 7);
    view.update(0, 20);
    expect(drawCalls(view)).toBe(4);
    expect(view.parts.saw!.count).toBe(2);
    view.update(0, 200); // all behind
    expect(drawCalls(view)).toBe(1);
    expect(drawCalls(new ObstaclesView([obstacle('abyss', -2.5)], 7))).toBe(1);
  });

  it('keeps the warning stripes on the bridge', () => {
    const view = new ObstaclesView([obstacle('abyss', -2.5), obstacle('roller', 2.5, 60)], 7);
    const ground = (view.group.children[0] as THREE.Mesh).geometry;
    ground.computeBoundingBox();
    expect(ground.boundingBox!.min.x).toBeGreaterThanOrEqual(-3.5);
    expect(ground.boundingBox!.max.x).toBeLessThanOrEqual(3.5);
  });
});
