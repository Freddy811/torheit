import { describe, expect, it } from 'vitest';
import {
  FALL_TIME,
  LEAN_BACK,
  LEAN_FALLEN,
  LEAN_SLAM,
  ROLL_FALLEN,
  RECOVER,
  SLAM,
  WINDUP,
  fallPose,
  fightPose,
  windupTime,
  type BossPose,
} from './boss-motion.ts';

const pose = (): BossPose => ({ lean: 0, roll: 0, squash: 0, lift: 0 });

describe('windupTime', () => {
  it('is WINDUP for normal intervals and shorter for fast bosses', () => {
    expect(windupTime(2)).toBe(WINDUP);
    expect(windupTime(0.5)).toBeCloseTo(0.2);
    expect(windupTime(0)).toBe(0);
  });
});

describe('fightPose', () => {
  it('stands upright far from a strike', () => {
    expect(fightPose(Infinity, Infinity, WINDUP, pose())).toEqual({ lean: 0, roll: 0, squash: 0, lift: 0 });
    expect(fightPose(1.5, 2, WINDUP, pose()).lean).toBe(0);
  });

  it('rears back more and more before the strike', () => {
    const a = fightPose(WINDUP * 0.9, Infinity, WINDUP, pose()).lean;
    const b = fightPose(WINDUP * 0.4, Infinity, WINDUP, pose()).lean;
    const c = fightPose(0, Infinity, WINDUP, pose()).lean;
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(a);
    expect(c).toBeCloseTo(LEAN_BACK);
  });

  it('slams forward right after the strike, then straightens up', () => {
    // The slam starts where the wind-up ended.
    expect(fightPose(2, 0, WINDUP, pose()).lean).toBeCloseTo(LEAN_BACK);
    const hit = fightPose(2, SLAM, WINDUP, pose());
    expect(hit.lean).toBeCloseTo(LEAN_SLAM);
    expect(hit.squash).toBeGreaterThan(0);
    const mid = fightPose(2, SLAM + RECOVER / 2, WINDUP, pose()).lean;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(LEAN_SLAM);
    expect(fightPose(2, SLAM + RECOVER, WINDUP, pose()).lean).toBe(0);
  });

  it('does not rear back without a wind-up', () => {
    expect(fightPose(0.01, Infinity, 0, pose()).lean).toBe(0);
  });
});

describe('fallPose', () => {
  it('topples backwards to the side and stays down', () => {
    expect(fallPose(0, pose()).lean).toBeCloseTo(0);
    expect(fallPose(FALL_TIME / 2, pose()).lean).toBeLessThan(0);
    expect(fallPose(FALL_TIME, pose()).lean).toBeCloseTo(LEAN_FALLEN);
    expect(fallPose(FALL_TIME * 5, pose()).lean).toBeCloseTo(LEAN_FALLEN);
    expect(fallPose(FALL_TIME * 5, pose()).roll).toBeCloseTo(ROLL_FALLEN);
    expect(fallPose(FALL_TIME, pose()).lift).toBeLessThan(0);
  });

  it('gets faster until it hits the bridge, there is no soft landing', () => {
    const leans = [0, 0.25, 0.5, 0.75, 1].map((u) => -fallPose(u * FALL_TIME, pose()).lean);
    const ways = leans.slice(1).map((lean, i) => lean - leans[i]!);
    ways.slice(1).forEach((way, i) => expect(way).toBeGreaterThan(ways[i]!));
  });
});
