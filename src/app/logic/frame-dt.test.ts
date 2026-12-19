import { describe, expect, it } from 'vitest';
import { frameDt } from './frame-dt.ts';

describe('frameDt', () => {
  it('converts a normal difference to seconds', () => {
    expect(frameDt(1016, 1000, 0.05)).toBeCloseTo(0.016, 10);
  });
  it('returns 0 for a negative difference', () => {
    expect(frameDt(999.06, 1000, 0.05)).toBe(0);
  });
  it('clamps to maxDt', () => {
    expect(frameDt(5000, 1000, 0.05)).toBe(0.05);
  });
  it('returns 0 for NaN and Infinity', () => {
    expect(frameDt(NaN, 0, 0.05)).toBe(0);
    expect(frameDt(10, NaN, 0.05)).toBe(0);
    expect(frameDt(Infinity, 0, 0.05)).toBe(0);
    expect(frameDt(0, Infinity, 0.05)).toBe(0);
  });
});
