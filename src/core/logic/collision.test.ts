import { describe, expect, it } from 'vitest';
import { armyDepth, armyWidth, createArmy } from './army.ts';
import { armyHits, armyRect, overlapsLaterally, rectsOverlap, type TrackRect } from './collision.ts';

const box: TrackRect = { x: 2, distance: 20, width: 2, depth: 1 };

describe('rectsOverlap', () => {
  it('detects overlap and separation on both axes', () => {
    expect(rectsOverlap(box, { x: 2.5, distance: 20.2, width: 1, depth: 1 })).toBe(true);
    expect(rectsOverlap(box, { x: 5, distance: 20, width: 1, depth: 1 })).toBe(false);
    expect(rectsOverlap(box, { x: 2, distance: 22, width: 1, depth: 1 })).toBe(false);
  });

  it('touching edges count', () => {
    expect(rectsOverlap(box, { x: 4, distance: 20, width: 2, depth: 1 })).toBe(true);
    expect(rectsOverlap(box, { x: 4.01, distance: 20, width: 2, depth: 1 })).toBe(false);
  });

  it('is symmetric', () => {
    const other: TrackRect = { x: 0.6, distance: 19, width: 1, depth: 2 };
    expect(rectsOverlap(box, other)).toBe(rectsOverlap(other, box));
  });

  it('lateral check ignores the forward axis', () => {
    expect(overlapsLaterally(box, { x: 3, width: 0 })).toBe(true);
    expect(overlapsLaterally(box, { x: -3, width: 2 })).toBe(false);
  });
});

describe('army against an object', () => {
  it('uses the army centre and width', () => {
    const army = createArmy(10, 20, 0);
    expect(armyRect(army, 2)).toEqual({ x: 0, distance: 20, width: 2, depth: 2 });
    expect(armyHits(army, 2, box)).toBe(true); // 0 + 1 reaches 1 = 2 − 1
    expect(armyHits(army, 1.9, box)).toBe(false);
    expect(armyHits({ x: 2, distance: 18.4 }, 2, box)).toBe(false);
    expect(armyHits({ x: 2, distance: 18.5 }, 2, box)).toBe(true);
  });

  it('a bigger army is wider', () => {
    expect(armyWidth(1, 0.5)).toBe(0.5);
    expect(armyWidth(0, 0.5)).toBe(0.5);
    expect(armyWidth(100, 0.5)).toBeGreaterThan(armyWidth(10, 0.5));
  });

  it('army width stops growing at the figure cap', () => {
    expect(armyWidth(10_000, 0.5)).toBeLessThanOrEqual(armyWidth(300, 0.5));
  });

  it('a width-bounded army stays narrow and gets long instead', () => {
    expect(armyWidth(300, 0.55, 1.9)).toBeLessThanOrEqual(3.8 + 1e-6);
    expect(armyDepth(300, 0.55, 1.9)).toBeGreaterThan(armyWidth(300, 0.55, 1.9));
    expect(armyDepth(12, 0.55, 1.9)).toBeCloseTo(armyDepth(12, 0.55), 6);
  });

  it('a long army hits what is in front of its front rank', () => {
    const box = { x: 0, distance: 10, width: 1, depth: 1 };
    expect(armyHits({ x: 0, distance: 6 }, 2, box)).toBe(false);
    expect(armyHits({ x: 0, distance: 6 }, 2, box, 8)).toBe(true);
  });
});
