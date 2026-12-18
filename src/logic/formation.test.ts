import { describe, expect, it } from 'vitest';
import { MAX_FIGURES, formationOffset, visibleFigures } from './formation.ts';

describe('formation', () => {
  it('caps the number of drawn figures', () => {
    expect(visibleFigures(0)).toBe(0);
    expect(visibleFigures(12)).toBe(12);
    expect(visibleFigures(MAX_FIGURES)).toBe(MAX_FIGURES);
    expect(visibleFigures(10_000)).toBe(MAX_FIGURES);
  });

  it('puts the first figure in the centre', () => {
    const p = { x: 1, z: 1 };
    formationOffset(0, 1, p);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(0);
  });

  it('keeps figures apart', () => {
    const pts = Array.from({ length: 50 }, (_, i) => {
      const p = { x: 0, z: 0 };
      formationOffset(i, 1, p);
      return p;
    });
    let min = Infinity;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]!;
        const b = pts[j]!;
        min = Math.min(min, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
    expect(min).toBeGreaterThan(0.5);
  });
});
