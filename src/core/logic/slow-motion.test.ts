import { describe, expect, it } from 'vitest';
import { SLOW_BACK, SLOW_HOLD, SLOW_SPEED, createSlowMotion, startSlowMotion, stepSlowMotion } from './slow-motion.ts';

const DT = 1 / 60;
const TOTAL = SLOW_HOLD + SLOW_BACK;

describe('slow motion (#42)', () => {
  it('changes nothing before it begins and after it is over', () => {
    const slow = createSlowMotion();
    expect(stepSlowMotion(slow, DT)).toBe(DT);
    expect(startSlowMotion(slow)).toBe(true);
    stepSlowMotion(slow, TOTAL);
    expect(stepSlowMotion(slow, DT)).toBe(DT);
    expect(startSlowMotion(slow)).toBe(false); // only once
    expect(stepSlowMotion(slow, DT)).toBe(DT);
  });

  it('is slow at first, then gets faster without a jump', () => {
    const slow = createSlowMotion();
    startSlowMotion(slow);
    const speeds: number[] = [];
    for (let t = 0; t < TOTAL + 2 * DT; t += DT) speeds.push(stepSlowMotion(slow, DT) / DT);
    expect(speeds[0]).toBeCloseTo(SLOW_SPEED, 9);
    expect(speeds.at(-1)).toBeCloseTo(1, 9);
    speeds.slice(1).forEach((v, i) => {
      expect(v).toBeGreaterThanOrEqual(speeds[i]! - 1e-9);
      expect(v - speeds[i]!).toBeLessThan(0.05);
    });
  });

  it('plays the same game time at any frame rate, also across its end', () => {
    const played = (dt: number): number => {
      const slow = createSlowMotion();
      startSlowMotion(slow);
      let sum = 0;
      for (let i = 0; i < Math.round(2 / dt); i++) sum += stepSlowMotion(slow, dt);
      return sum;
    };
    const expected = 2 - (1 - SLOW_SPEED) * (SLOW_HOLD + SLOW_BACK / 2);
    for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 20]) expect(played(dt)).toBeCloseTo(expected, 9);
  });

  it('stands still in a pause and goes on where it was', () => {
    const slow = createSlowMotion();
    startSlowMotion(slow);
    stepSlowMotion(slow, 0.2);
    for (let i = 0; i < 100; i++) expect(stepSlowMotion(slow, 0)).toBe(0);
    expect(slow.since).toBe(0.2);
    expect(stepSlowMotion(slow, DT) / DT).toBeCloseTo(SLOW_SPEED, 9);
  });
});
