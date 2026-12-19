import { describe, expect, it } from 'vitest';
import type { Track as TrackData } from '../logic/track.ts';
import * as THREE from 'three';
import { OBSTACLE_DEFAULTS } from '../../../core/logic/obstacles.ts';
import { Track, cutHoles } from './track.ts';

const level: TrackData = {
  width: 7,
  sections: [{ length: 60 }, { length: 40 }, { length: 50 }],
  finale: { length: 20 },
};

describe('Track (bridge view)', () => {
  it('spans the whole track length and width, from before the start to the end', () => {
    const bridge = new Track(level);
    const geometry = bridge.mesh.geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.z).toBeCloseTo(-170); // 60 + 40 + 50 + 20, drawn towards −z
    expect(box.max.z).toBeGreaterThan(0); // lead-in behind the start line
    expect(box.max.x - box.min.x).toBeCloseTo(7);
    expect(box.max.y).toBeLessThan(0.2); // flat deck with low curbs
  });

  it('is a single mesh with vertex colours (one draw call)', () => {
    const bridge = new Track(level);
    expect(bridge.group.children).toHaveLength(1);
    expect(bridge.mesh.geometry.getAttribute('color')).toBeDefined();
  });

  it('has a hole where an abyss is, and nowhere else', () => {
    const abyss = { ...OBSTACLE_DEFAULTS.abyss, kind: 'abyss' as const, x: -2.5, z: 60, phase: 0 }; // across a section boundary
    const bridge = new Track({ ...level, sections: [{ length: 60, obstacles: [abyss] }, ...level.sections.slice(1)] });
    const solid = (x: number, distance: number) =>
      new THREE.Raycaster(new THREE.Vector3(x, 5, -distance), new THREE.Vector3(0, -1, 0)).intersectObject(bridge.mesh).length > 0;
    for (const d of [58.1, 60, 61.9]) {
      expect(solid(-2.5, d)).toBe(false);
      expect(solid(-1.6, d)).toBe(false);
      expect(solid(-1.4, d)).toBe(true);
      expect(solid(2.5, d)).toBe(true);
    }
    expect(solid(-2.5, 57.9)).toBe(true);
    expect(solid(-2.5, 62.1)).toBe(true);
  });

  it('cuts holes without losing or doubling any ground', () => {
    const rect = { x: 0, distance: 10, width: 6, depth: 20 };
    const area = (rs: { width: number; depth: number }[]) => rs.reduce((sum, r) => sum + r.width * r.depth, 0);
    expect(cutHoles(rect, [])).toEqual([rect]);
    expect(cutHoles(rect, [{ x: 9, distance: 10, width: 2, depth: 2 }])).toEqual([rect]);
    const holes = [
      { x: 0, distance: 5, width: 2, depth: 2 },
      { x: 3, distance: 20, width: 2, depth: 4 }, // a quarter of it inside
    ];
    expect(area(cutHoles(rect, holes))).toBeCloseTo(120 - 4 - 2);
  });
});
