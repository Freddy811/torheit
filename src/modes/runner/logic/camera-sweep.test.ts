import { describe, expect, it } from 'vitest';
import { CameraSweep, FINALE_SWEEP, smoothstep, sweepDuration, sweepWeight, type SweepTiming } from './camera-sweep.ts';

const T: SweepTiming = { in: 1, hold: 2, out: 1 };

describe('sweepWeight', () => {
  it('is 0 before the start and after the end', () => {
    expect(sweepWeight(-1, T)).toBe(0);
    expect(sweepWeight(0, T)).toBe(0);
    expect(sweepWeight(4, T)).toBe(0);
    expect(sweepWeight(10, T)).toBe(0);
    expect(sweepWeight(Infinity, T)).toBe(0);
    expect(sweepWeight(NaN, T)).toBe(0);
  });

  it('rises smoothly, holds at 1 and falls back', () => {
    expect(sweepWeight(0.5, T)).toBeCloseTo(0.5);
    expect(sweepWeight(1, T)).toBe(1);
    expect(sweepWeight(2.5, T)).toBe(1);
    expect(sweepWeight(3, T)).toBe(1);
    expect(sweepWeight(3.5, T)).toBeCloseTo(0.5);
    let prev = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      const w = sweepWeight(t, T);
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
    prev = 1;
    for (let t = 3; t <= 4; t += 0.05) {
      const w = sweepWeight(t, T);
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
  });

  it('starts and ends without a jump', () => {
    expect(sweepWeight(0.01, T)).toBeLessThan(0.001);
    expect(sweepWeight(3.99, T)).toBeLessThan(0.001);
  });

  it('smoothstep clamps', () => {
    expect(smoothstep(-2)).toBe(0);
    expect(smoothstep(3)).toBe(1);
  });
});

describe('CameraSweep', () => {
  it('stays at 0 until started', () => {
    const s = new CameraSweep(T);
    expect(s.step(0.5)).toBe(0);
    expect(s.active).toBe(false);
  });

  it('runs once through and ends at 0', () => {
    const s = new CameraSweep(T);
    s.start();
    expect(s.active).toBe(true);
    let max = 0;
    let t = 0;
    while (t < 5) {
      max = Math.max(max, s.step(0.1));
      t += 0.1;
    }
    expect(max).toBe(1);
    expect(s.step(0.1)).toBe(0);
    expect(s.active).toBe(false);
  });

  it('holds still while paused (dt 0)', () => {
    const s = new CameraSweep(T);
    s.start();
    const w = s.step(0.5);
    expect(s.step(0)).toBe(w);
    expect(s.step(0)).toBe(w);
  });

  it('can be cancelled and restarted', () => {
    const s = new CameraSweep(T);
    s.start();
    s.step(1.5);
    s.cancel();
    expect(s.active).toBe(false);
    expect(s.step(0.1)).toBe(0);
    s.start();
    expect(s.step(0.5)).toBeCloseTo(0.5);
  });

  it('the finale sweep is short', () => {
    expect(sweepDuration(FINALE_SWEEP)).toBeGreaterThan(1.5);
    expect(sweepDuration(FINALE_SWEEP)).toBeLessThan(3.5);
  });
});
