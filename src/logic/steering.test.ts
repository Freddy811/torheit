import { describe, expect, it } from 'vitest';
import { stepSteering, type SteeringConfig, type SteeringState } from './steering.ts';

const config: SteeringConfig = { halfWidth: 3, responsiveness: 10 };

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
});
