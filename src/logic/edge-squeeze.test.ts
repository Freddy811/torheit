import { describe, expect, it } from 'vitest';
import {
  FULL_PUSH,
  createEdgeSqueeze,
  createSqueezeShape,
  resetEdgeSqueeze,
  squeezeShape,
  stepEdgeSqueeze,
} from './edge-squeeze.ts';
import { STEER_RESPONSIVENESS, steerBy, stepSteering } from './steering.ts';

/** Army plus squeeze, driven like the game loop does it. */
function setup(halfWidth = 3) {
  const steering = { x: 0, targetX: 0 };
  const config = { halfWidth, responsiveness: STEER_RESPONSIVENESS };
  const squeeze = createEdgeSqueeze();
  const frame = (dx: number, held: boolean, dt = 1 / 60): void => {
    const cutOff = steerBy(steering, dx, config);
    stepSteering(steering, dt, config);
    stepEdgeSqueeze(squeeze, cutOff, held, steering, config.halfWidth, dt);
  };
  const run = (seconds: number, speed: number, held = true, fps = 60): void => {
    for (let i = 0; i < Math.round(seconds * fps); i++) frame(speed / fps, held, 1 / fps);
  };
  return { steering, config, squeeze, frame, run };
}

describe.each([
  ['right', 1],
  ['left', -1],
])('edge squeeze at the %s edge', (_, side) => {
  it('builds up by pushing and stays while a still finger holds', () => {
    const g = setup();
    g.run(0.6, side * 9);
    g.run(2, 0);
    expect(g.squeeze.amount.value).toBeCloseTo(1, 3);
    expect(g.squeeze.lean.value).toBeCloseTo(side, 3);
  });

  it('springs back after letting go: a small bounce, then rest', () => {
    const g = setup();
    g.run(1, side * 9);
    let min = 1;
    for (let i = 0; i < 60; i++) {
      g.frame(0, false);
      min = Math.min(min, g.squeeze.amount.value);
    }
    expect(min).toBeLessThan(-0.05);
    expect(min).toBeGreaterThan(-0.2);
    expect(g.squeeze.amount.value).toBeCloseTo(0, 2);
  });

  it('has no dead path: counter-steering moves the army and releases at once', () => {
    const g = setup();
    g.run(3, side * 9); // 27 units of input against a 3 unit limit
    const x = g.steering.x;
    g.frame(-side * 0.5, true);
    expect(g.steering.targetX).toBeCloseTo(side * 2.5, 10);
    expect(Math.abs(g.steering.x)).toBeLessThan(Math.abs(x));
    expect(g.squeeze.push).toBe(0);
    g.run(1, 0); // still held, but away from the edge
    expect(g.squeeze.amount.value).toBeCloseTo(0, 2);
  });

  it('keeps the outer side of the formation in place', () => {
    const g = setup();
    const shape = createSqueezeShape();
    for (let i = 0; i < 120; i++) {
      g.frame(i < 60 ? side * 0.15 : 0, i < 90);
      squeezeShape(g.squeeze, 2, shape);
      expect(side * shape.shiftX + 2 * shape.width).toBeCloseTo(2, 10);
    }
  });
});

describe('edge squeeze', () => {
  it('a small push squeezes only a little, and a jittering finger keeps it', () => {
    const g = setup();
    g.frame(3 + FULL_PUSH / 2, true);
    g.run(1, 0);
    expect(g.squeeze.amount.value).toBeCloseTo(0.5, 2);
    for (let i = 0; i < 60; i++) g.frame(i % 2 ? 0.02 : -0.02, true);
    expect(g.squeeze.amount.value).toBeGreaterThan(0.45);
  });

  it('waits until the army has arrived at the edge', () => {
    const g = setup();
    g.frame(10, true);
    expect(g.steering.x).toBeLessThan(2);
    expect(g.squeeze.amount.value).toBe(0);
  });

  it('a limit that shrinks (growing army) is no push', () => {
    const g = setup();
    g.frame(3, true); // exactly to the edge
    g.run(1, 0);
    g.config.halfWidth = 1;
    g.run(1, 0);
    expect(g.steering.x).toBeCloseTo(1, 3);
    expect(g.squeeze.amount.value).toBe(0);
  });

  it('lets go when the limit widens and the army no longer touches the edge', () => {
    const g = setup(1);
    g.run(1, 9);
    g.config.halfWidth = 3;
    g.run(1, 0);
    expect(g.squeeze.amount.value).toBeCloseTo(0, 2);
  });

  it('changes sides without a jump', () => {
    const g = setup(1);
    const shape = createSqueezeShape();
    g.run(1, 9);
    squeezeShape(g.squeeze, 2.2, shape);
    let last = shape.shiftX;
    for (let i = 0; i < 60; i++) {
      g.frame(i === 0 ? -10 : 0, true);
      squeezeShape(g.squeeze, 2.2, shape);
      expect(Math.abs(shape.shiftX - last)).toBeLessThan(0.2);
      last = shape.shiftX;
    }
    expect(g.squeeze.lean.value).toBeCloseTo(-1, 2);
    expect(g.squeeze.amount.value).toBeCloseTo(1, 2);
  });

  it('stands still while paused and is gone after a reset', () => {
    const g = setup();
    g.run(0.45, 9);
    const before = structuredClone(g.squeeze);
    expect(before.amount.value).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) g.frame(0, false, 0);
    expect(g.squeeze).toEqual(before);
    resetEdgeSqueeze(g.squeeze);
    expect(g.squeeze).toEqual(createEdgeSqueeze());
  });

  it('looks the same at 60 and 240 fps', () => {
    const path = (fps: number): number[] => {
      const g = setup();
      const out: number[] = [];
      for (let i = 1; i <= 2 * fps; i++) {
        g.frame(i <= fps ? 9 / fps : 0, i <= fps, 1 / fps);
        if (i % (fps / 60) === 0) out.push(g.squeeze.amount.value);
      }
      return out;
    };
    const fast = path(240);
    path(60).forEach((v, i) => expect(Math.abs(v - fast[i]!)).toBeLessThan(0.1));
  });

  it('barely changes a lone soldier', () => {
    const g = setup();
    const shape = createSqueezeShape();
    g.run(2, 9);
    squeezeShape(g.squeeze, 0, shape);
    expect(shape.shiftX).toBe(0);
    expect(shape.figureWidth).toBeGreaterThan(0.8);
    expect(shape.figureHeight).toBeLessThan(1.15);
  });
});
