import { describe, expect, it } from 'vitest';
import type { Track as TrackData } from '../logic/track.ts';
import { Track } from './track.ts';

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
});
