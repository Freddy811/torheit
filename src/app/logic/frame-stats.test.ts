import { describe, expect, it } from 'vitest';
import { FrameStats } from './frame-stats.ts';

const COST = { logic: 1, scene: 2, render: 3 };

describe('FrameStats', () => {
  it('has no summary without frames', () => {
    const stats = new FrameStats();
    stats.add(0, COST);
    expect(stats.summary()).toBeNull();
  });

  it('averages over time and finds the slowest frames', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 198; i++) stats.add(0.01, COST);
    stats.add(0.05, { logic: 1, scene: 2, render: 23 });
    stats.add(0.03, { logic: 1, scene: 2, render: 23 });
    const s = stats.summary()!;
    expect(s.frames).toBe(200);
    expect(s.seconds).toBeCloseTo(2.06);
    expect(s.fps).toBeCloseTo(200 / 2.06);
    expect(s.lowFps).toBeCloseTo(2 / 0.08); // the 2 slowest of 200
    expect(s.worstMs).toBeCloseTo(50);
    expect(s.slowFrames).toBe(2);
    expect(s.cost.logic).toBeCloseTo(1);
    expect(s.cost.scene).toBeCloseTo(2);
    expect(s.cost.render).toBeCloseTo(3.2);
    expect(s.costHighMs).toBeCloseTo(6); // 198 of 200 stay within
  });

  it('does not count an ordinary 60 Hz frame as slow', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 100; i++) stats.add(1 / 60, COST);
    expect(stats.summary()).toMatchObject({ slowFrames: 0 });
    expect(stats.summary()!.fps).toBeCloseTo(60);
  });

  it('starts over after reset', () => {
    const stats = new FrameStats();
    stats.add(1, COST);
    stats.reset();
    expect(stats.summary()).toBeNull();
    stats.add(0.02, COST);
    expect(stats.summary()).toMatchObject({ frames: 1, cost: COST });
  });
});
