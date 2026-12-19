import { describe, expect, it } from 'vitest';
import { createArmyTrail, resetArmyTrail, stepArmyTrail, tailOffset, trailOffset } from './army-trail.ts';
import { STEER_RESPONSIVENESS, steerBy, stepSteering } from './steering.ts';

/** Army plus trail, driven like the game loop does it. */
function setup(halfWidth = 2) {
  const steering = { x: 0, targetX: 0 };
  const config = { halfWidth, responsiveness: STEER_RESPONSIVENESS };
  const trail = createArmyTrail();
  const run = (seconds: number, speed: number, fps = 60, each?: () => void): void => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      steerBy(steering, speed / fps, config);
      stepSteering(steering, 1 / fps, config);
      stepArmyTrail(trail, steering.x, 1 / fps);
      each?.();
    }
  };
  return { steering, trail, run };
}

describe('army trail', () => {
  it('lags against the steering direction and closes up without overshooting', () => {
    const g = setup();
    g.run(0.2, 9);
    expect(g.trail.lag).toBeLessThan(-0.3);
    g.run(0.3, 0);
    let last = g.trail.lag;
    g.run(1, 0, 60, () => {
      expect(g.trail.lag).toBeGreaterThanOrEqual(last);
      expect(g.trail.lag).toBeLessThanOrEqual(0);
      last = g.trail.lag;
    });
    expect(g.trail.lag).toBeCloseTo(0, 3);
  });

  it('keeps the last row where the army has been: never beyond the steering limit', () => {
    const g = setup();
    for (const speed of [40, -40, 40, -40]) {
      g.run(0.25, speed, 60, () => {
        expect(Math.abs(g.steering.x + g.trail.lag)).toBeLessThanOrEqual(2 + 1e-9);
      });
    }
  });

  it('is the same at 60 and 240 fps', () => {
    const at = (fps: number) => {
      const g = setup();
      const out: number[] = [];
      for (const speed of [9, 0, -9, 9, 0]) {
        g.run(0.15, speed, fps);
        out.push(g.trail.lag);
      }
      return out;
    };
    const slow = at(60);
    at(240).forEach((lag, i) => expect(Math.abs(lag - slow[i]!)).toBeLessThan(0.05));
  });

  it('is exactly frame-rate independent at constant speed', () => {
    const at = (fps: number) => {
      const trail = createArmyTrail();
      stepArmyTrail(trail, 0, 1 / fps);
      for (let i = 1; i <= 0.2 * fps; i++) stepArmyTrail(trail, (5 * i) / fps, 1 / fps);
      return trail.lag;
    };
    expect(at(240)).toBeCloseTo(at(60), 10);
  });

  it('stands still in the pause', () => {
    const g = setup();
    g.run(0.2, 9);
    const before = { ...g.trail };
    stepArmyTrail(g.trail, g.steering.x, 0);
    expect(g.trail).toEqual(before);
  });

  it('starts without any lag after a reset, wherever the army is', () => {
    const g = setup();
    g.run(0.2, 9);
    resetArmyTrail(g.trail);
    expect(g.trail.lag).toBe(0);
    stepArmyTrail(g.trail, -1.5, 1 / 60);
    expect(g.trail.lag).toBeCloseTo(0, 10);
  });
});

describe('tailOffset', () => {
  it('follows a small lag and caps a large one, later for longer armies', () => {
    expect(tailOffset({ x: 0, lag: 0.05 }, 1.4)).toBeCloseTo(0.05, 3);
    const short = tailOffset({ x: 0, lag: -5 }, 1.4);
    const long = tailOffset({ x: 0, lag: -5 }, 4);
    expect(short).toBeLessThan(-0.6);
    expect(short).toBeGreaterThan(-0.8);
    expect(long).toBeLessThan(short);
  });
});

describe('trailOffset', () => {
  it('leaves the middle and front alone and grows towards the back', () => {
    expect(trailOffset(-1, -2, 4)).toBe(0);
    expect(trailOffset(-1, 0, 4)).toBe(0);
    const near = trailOffset(-1, 1, 4);
    const far = trailOffset(-1, 3, 4);
    expect(near).toBeLessThan(0);
    expect(far).toBeLessThan(near);
    expect(trailOffset(-1, 4, 4)).toBe(-1);
    expect(trailOffset(-1, 6, 4)).toBe(-1); // e.g. new figures still moving in
  });

  it('never moves a lone soldier', () => {
    expect(trailOffset(-1, 0, 0)).toBe(0);
  });

  it('closes up next to an obstacle, however fast the army is steered', () => {
    const s = createArmyTrail();
    for (let i = 0; i < 30; i++) stepArmyTrail(s, i * 0.15, 1 / 60);
    const before = Math.abs(s.lag);
    expect(before).toBeGreaterThan(0.5);
    for (let i = 30; i < 54; i++) stepArmyTrail(s, i * 0.15, 1 / 60, true);
    expect(Math.abs(s.lag)).toBeLessThan(before * 0.1);
  });
});
