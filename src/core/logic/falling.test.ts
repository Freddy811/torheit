import { describe, expect, it } from 'vitest';
import { DROP_DEPTH, FallingFigures, LIE_Y, MAX_FALL_TIME, STAND_Y, createFallPose, landTime } from './falling.ts';

const DT = 1 / 60;

/** Poses of the only figure in the pool, frame by frame until it is gone. */
function film(pool: FallingFigures) {
  const poses = [{ ...pool.pose(0, createFallPose()) }];
  while (pool.active > 0 && poses.length < 600) {
    pool.step(DT);
    if (pool.active > 0) poses.push({ ...pool.pose(0, createFallPose()) });
  }
  return poses;
}

describe('FallingFigures', () => {
  it('starts upright where the figure stood, flies, lands on its back and shrinks away', () => {
    for (let k = 0; k < 40; k++) {
      const pool = new FallingFigures();
      for (let skip = 0; skip < k; skip++) pool.add(0, 0, -1, 0, 1); // other random throws
      pool.clear();
      pool.add(1, -20, -1, 0, 1);
      const poses = film(pool);
      const first = poses[0]!;
      const last = poses.at(-1)!;
      expect(first).toMatchObject({ x: 1, y: expect.closeTo(STAND_Y, 5), z: -20, angle: 0, scale: 1 });
      expect(Math.max(...poses.map((p) => p.y))).toBeGreaterThan(STAND_Y);
      expect(Math.max(...poses.map((p) => p.y))).toBeLessThan(1.2); // below the numbers
      expect(Math.min(...poses.map((p) => p.y))).toBeGreaterThanOrEqual(LIE_Y - 1e-6);
      expect(last.y).toBeCloseTo(LIE_Y, 5);
      expect(Math.sin(last.angle)).toBeCloseTo(1, 3); // flat on the ground
      expect(last.z).toBeLessThan(-20.1); // knocked away from the army
      expect(last.dirZ).toBeLessThan(0);
      expect(last.scale).toBeLessThan(0.3);
      expect(poses.every((p, i) => i === 0 || p.scale <= poses[i - 1]!.scale)).toBe(true);
      expect(poses.length * DT).toBeLessThanOrEqual(MAX_FALL_TIME + 2 * DT);
      expect(MAX_FALL_TIME).toBeLessThan(1);
    }
  });

  it('falls from the position it was in when it was not upright', () => {
    const pool = new FallingFigures();
    const upX = 0.3;
    const upZ = -0.6; // leaning forwards and to the right
    pool.add(1, -20, 1, 0, 0, 0.35, upX, upZ);
    const poses = film(pool);
    const first = poses[0]!;
    expect(first).toMatchObject({ x: 1, y: expect.closeTo(0.35, 5), z: -20 });
    expect(first.dirX * Math.sin(first.angle)).toBeCloseTo(upX, 5);
    expect(first.dirZ * Math.sin(first.angle)).toBeCloseTo(upZ, 5);
    expect(poses[1]!.angle - first.angle).toBeLessThan(0.4);
    expect(poses.at(-1)!.y).toBeCloseTo(LIE_Y, 5);
    expect(Math.sin(poses.at(-1)!.angle)).toBeCloseTo(1, 2);
    expect(poses.at(-1)!.z).toBeGreaterThan(-20); // still knocked away from the enemy
  });

  it('keeps part of its speed and never leaves the bridge', () => {
    const still = new FallingFigures(3);
    const fast = new FallingFigures(3);
    still.add(2.95, 0, 1, 0, 0);
    fast.add(2.95, 0, 1, -10, 0);
    const a = film(still);
    const b = film(fast);
    expect(b.at(-1)!.z).toBeLessThan(a.at(-1)!.z - 1);
    for (const p of [...a, ...b]) expect(Math.abs(p.x)).toBeLessThanOrEqual(3);
  });

  it('looks the same at any frame rate', () => {
    const one = new FallingFigures();
    const many = new FallingFigures();
    one.add(0, 0, 1, 5, 0);
    many.add(0, 0, 1, 5, 0);
    one.step(0.3);
    for (let i = 0; i < 30; i++) many.step(0.01);
    const p = one.pose(0, createFallPose());
    const q = many.pose(0, createFallPose());
    for (const key of ['x', 'y', 'z', 'angle', 'scale'] as const) expect(p[key]).toBeCloseTo(q[key], 4);
  });

  it('ignores more figures than the pool holds and is empty again afterwards', () => {
    const pool = new FallingFigures(Infinity, 5);
    const added = Array.from({ length: 8 }, (_, i) => pool.add(i, 0, 1, 0, i % 2));
    expect(added).toEqual([true, true, true, true, true, false, false, false]);
    expect(pool.side(3)).toBe(1);
    for (let t = 0; t < MAX_FALL_TIME + DT; t += DT) pool.step(DT);
    expect(pool.active).toBe(0);
  });

  it('stands still while paused', () => {
    const pool = new FallingFigures();
    pool.add(0, 0, 1, 0, 0);
    pool.step(0.2);
    const before = { ...pool.pose(0, createFallPose()) };
    pool.step(0);
    expect(pool.pose(0, createFallPose())).toEqual(before);
  });

  it('takes longer the higher it is thrown', () => {
    expect(landTime(4)).toBeGreaterThan(landTime(1));
  });

  it('drops into a hole, inside of its walls, and is never seen on the ground again', () => {
    const pool = new FallingFigures();
    expect(pool.drop(-1.4, -10, -10, 0, -1.7, -12)).toBe(true);
    const poses = film(pool);
    expect(poses[0]).toMatchObject({ x: expect.closeTo(-1.4, 5), y: expect.closeTo(STAND_Y, 5), z: -10, angle: 0 });
    expect(poses.every((p, i) => i === 0 || p.y < poses[i - 1]!.y)).toBe(true);
    expect(poses.at(-1)!.y).toBeLessThan(STAND_Y - DROP_DEPTH * 0.85);
    expect(poses.at(-1)!.x).toBeCloseTo(-1.7, 5);
    for (const p of poses) expect(p.z).toBeGreaterThanOrEqual(-12);
    expect(poses.length * DT).toBeLessThan(MAX_FALL_TIME);
  });

  it('lies flat where it stood when a hammer crushes it', () => {
    const pool = new FallingFigures();
    pool.crush(1, -10, 0);
    const poses = film(pool);
    for (const p of poses) expect(p).toMatchObject({ x: 1, z: -10 });
    expect(poses[4]!.y).toBeCloseTo(LIE_Y, 5);
    expect(Math.sin(poses[4]!.angle)).toBeCloseTo(1, 5);
    expect(poses.at(-1)!.scale).toBeLessThan(0.3);
  });

  it('keeps each kind of fall when others are gone', () => {
    const pool = new FallingFigures();
    pool.drop(0, 0, -10, 0, 0, -5);
    pool.crush(3, 0, 1);
    while (pool.active === 2) pool.step(DT);
    expect(pool.side(0)).toBe(1);
    expect(pool.pose(0, createFallPose())).toMatchObject({ x: 3, y: expect.closeTo(LIE_Y, 5) });
  });
});
