import { describe, expect, it } from 'vitest';
import {
  Formation,
  MAX_FIGURES,
  formationFor,
  formationOffset,
  formationPositions,
  formationRadius,
  visibleFigures,
} from './formation.ts';

/** Smallest distance between any two of the x/z pairs. */
function minDistance(p: Float32Array): number {
  let min = Infinity;
  for (let i = 0; i < p.length; i += 2) {
    for (let j = i + 2; j < p.length; j += 2) {
      min = Math.min(min, Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!));
    }
  }
  return min;
}

/** Largest |x| and distance from the centre among the x/z pairs. */
function extent(p: Float32Array): { x: number; r: number } {
  let x = 0;
  let r = 0;
  for (let i = 0; i < p.length; i += 2) {
    x = Math.max(x, Math.abs(p[i]!));
    r = Math.max(r, Math.hypot(p[i]!, p[i + 1]!));
  }
  return { x, r };
}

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

describe('formationPositions', () => {
  it('returns one x/z pair per drawn figure, at most MAX_FIGURES', () => {
    expect(formationPositions(0)).toHaveLength(0);
    expect(formationPositions(1)).toHaveLength(2);
    expect(formationPositions(12)).toHaveLength(24);
    expect(formationPositions(MAX_FIGURES)).toHaveLength(MAX_FIGURES * 2);
    expect(formationPositions(25_000)).toHaveLength(MAX_FIGURES * 2);
    expect(formationPositions(25_000, 0.55, 2)).toHaveLength(MAX_FIGURES * 2);
  });

  it('starts in the centre', () => {
    const p = formationPositions(5);
    expect(p[0]).toBeCloseTo(0);
    expect(p[1]).toBeCloseTo(0);
  });

  it('matches the plain spiral while there is room', () => {
    const p = formationPositions(MAX_FIGURES, 0.55);
    const q = { x: 0, z: 0 };
    for (let i = 0; i < MAX_FIGURES; i++) {
      formationOffset(i, 0.55, q);
      expect(p[i * 2]).toBeCloseTo(q.x, 5);
      expect(p[i * 2 + 1]).toBeCloseTo(q.z, 5);
    }
  });

  it('never overlaps figures, also when squeezed or above the cap', () => {
    for (const n of [2, 12, 50, 150, 300, 1000, 25_000]) {
      for (const maxHalfWidth of [Infinity, 2, 1]) {
        expect(minDistance(formationPositions(n, 1, maxHalfWidth))).toBeGreaterThan(0.35);
      }
    }
  });

  it('grows with the army up to the cap', () => {
    for (const maxHalfWidth of [Infinity, 2]) {
      let last = -1;
      for (const n of [1, 2, 5, 12, 40, 100, 200, 300]) {
        const r = extent(formationPositions(n, 1, maxHalfWidth)).r;
        expect(r).toBeGreaterThan(last);
        last = r;
      }
    }
  });

  it('gets denser instead of bigger above the cap', () => {
    const at300 = extent(formationPositions(300, 1, 2)).r;
    const at1000 = extent(formationPositions(1000, 1, 2)).r;
    const at25000 = extent(formationPositions(25_000, 1, 2)).r;
    expect(at1000).toBeLessThan(at300);
    expect(at25000).toBeLessThanOrEqual(at1000);
    expect(at25000).toBeGreaterThan(at300 * 0.5);
  });

  it('never gets wider than maxHalfWidth and grows lengthwise instead', () => {
    for (const n of [1, 12, 50, 100, 300, 5000]) {
      expect(extent(formationPositions(n, 0.55, 2)).x).toBeLessThanOrEqual(2 + 1e-6);
    }
    const f = formationFor(0.55, 2);
    expect(f.halfWidth(300)).toBeLessThanOrEqual(2 + 1e-6);
    expect(f.halfLength(300)).toBeGreaterThan(f.halfWidth(300) * 1.5);
  });
});

describe('Formation', () => {
  it('reports the extent of what it writes', () => {
    const f = new Formation(0.55, 2);
    const out = new Float32Array(MAX_FIGURES * 2);
    for (const n of [0, 1, 7, 80, 300, 2000]) {
      const count = f.write(n, out);
      expect(count).toBe(visibleFigures(n));
      const e = extent(out.subarray(0, count * 2));
      expect(f.halfWidth(n)).toBeCloseTo(e.x, 5);
      expect(f.radius(n)).toBeCloseTo(e.r, 5);
    }
  });

  it('offset matches write', () => {
    const f = formationFor(0.55, 2);
    const out = new Float32Array(MAX_FIGURES * 2);
    f.write(250, out);
    const p = { x: 0, z: 0 };
    f.offset(123, 250, p);
    expect(p.x).toBeCloseTo(out[246]!, 6);
    expect(p.z).toBeCloseTo(out[247]!, 6);
  });

  it('unbounded radius equals formationRadius', () => {
    const f = formationFor(0.55);
    for (const n of [1, 10, 300]) expect(f.radius(n)).toBeCloseTo(formationRadius(n, 0.55), 5);
  });

  it('formationFor shares one instance per setting', () => {
    expect(formationFor(0.55, 2)).toBe(formationFor(0.55, 2));
    expect(formationFor(0.55, 2)).not.toBe(formationFor(0.55, 3));
  });

  it('rejects a non-positive spacing', () => {
    expect(() => new Formation(0)).toThrow(RangeError);
  });
});
