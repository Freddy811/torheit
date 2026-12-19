import { describe, expect, it } from 'vitest';
import { STEER_RESPONSIVENESS, steerBy, stepSteering, type SteeringConfig, type SteeringState } from './steering.ts';

const config: SteeringConfig = { halfWidth: 3, responsiveness: 10 };

describe('steerBy', () => {
  it('moves the target and returns what went beyond the edge', () => {
    const s: SteeringState = { x: 0, targetX: 2 };
    expect(steerBy(s, 0.5, config)).toBe(0);
    expect(s.targetX).toBe(2.5);
    expect(steerBy(s, 2, config)).toBe(1.5);
    expect(s.targetX).toBe(3);
    expect(steerBy(s, -7, config)).toBe(-1);
    expect(s.targetX).toBe(-3);
  });

  it('does not count a shrunken limit as input', () => {
    const s: SteeringState = { x: 3, targetX: 3 };
    expect(steerBy(s, 0, { halfWidth: 1 })).toBe(0);
    expect(s.targetX).toBe(1);
  });
});

describe('stepSteering', () => {
  it('moves towards the target without overshooting', () => {
    const s: SteeringState = { x: 0, targetX: 2 };
    stepSteering(s, 1 / 60, config);
    expect(s.x).toBeGreaterThan(0);
    expect(s.x).toBeLessThan(2);
  });

  it('settles on the target', () => {
    const s: SteeringState = { x: 0, targetX: 2 };
    for (let i = 0; i < 120; i++) stepSteering(s, 1 / 60, config);
    expect(s.x).toBeCloseTo(2, 5);
  });

  it('clamps the target to the track', () => {
    const s: SteeringState = { x: 0, targetX: 99 };
    stepSteering(s, 1, config);
    expect(s.targetX).toBe(3);
    expect(s.x).toBeLessThanOrEqual(3);
  });

  it('is frame-rate independent', () => {
    const a: SteeringState = { x: 0, targetX: 2 };
    const b: SteeringState = { x: 0, targetX: 2 };
    for (let i = 0; i < 60; i++) stepSteering(a, 1 / 60, config);
    for (let i = 0; i < 30; i++) stepSteering(b, 1 / 30, config);
    expect(a.x).toBeCloseTo(b.x, 10);
  });

  it('feels the same at 60 and 240 fps', () => {
    const game: SteeringConfig = { halfWidth: 3, responsiveness: STEER_RESPONSIVENESS };
    const run = (fps: number): number[] => {
      const s: SteeringState = { x: 0, targetX: 0 };
      const path: number[] = [];
      for (let i = 1; i <= fps; i++) {
        // a held key (9/s) for 0.25 s, then let go
        if (i <= fps / 4) s.targetX += 9 / fps;
        stepSteering(s, 1 / fps, game);
        if (i % (fps / 60) === 0) path.push(s.x);
      }
      return path;
    };
    const slow = run(60);
    const fast = run(240);
    // Never visibly apart (bridge: 7 units), also while the target moves.
    slow.forEach((x, i) => expect(Math.abs(x - fast[i]!)).toBeLessThan(0.06));
    expect(slow.at(-1)).toBeCloseTo(fast.at(-1)!, 5);
  });

  it('is direct: 90 % of the way within 0.15 s', () => {
    const s: SteeringState = { x: 0, targetX: 1 };
    stepSteering(s, 0.15, { halfWidth: 3, responsiveness: STEER_RESPONSIVENESS });
    expect(s.x).toBeGreaterThan(0.9);
  });

  it('leaves the edge at once after pushing far beyond it', () => {
    const s: SteeringState = { x: 0, targetX: 0 };
    for (let i = 0; i < 60; i++) {
      s.targetX += 1; // 60 units of input against a 3 unit limit
      stepSteering(s, 1 / 60, config);
    }
    expect(s.x).toBeCloseTo(3, 2);
    s.targetX -= 0.5;
    const before = s.x;
    stepSteering(s, 1 / 60, config);
    expect(s.targetX).toBe(2.5);
    expect(s.x).toBeLessThan(before);
  });
});
