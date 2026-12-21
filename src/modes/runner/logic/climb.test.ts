import { describe, expect, it } from 'vitest';
import {
  APPROACH_TIME,
  LANE_X,
  STEP_HEIGHT,
  STEP_TIME,
  climbDone,
  climbDuration,
  climbPose,
  createClimb,
  createClimbPose,
  groundHeight,
  stepClimb,
  stepMiddle,
  stepRise,
  type ClimbPose,
} from './climb.ts';
import { STAIRS, reachedStep } from './stairs.ts';

/** Every frame of a whole climb. */
function play(armyLeft: number, bestArmy: number | undefined, dt = 1 / 60): ClimbPose[] {
  const climb = createClimb(armyLeft, bestArmy, -2, 300);
  const frames = [climbPose(climb, createClimbPose())];
  while (!climbDone(climb)) {
    stepClimb(climb, dt);
    frames.push(climbPose(climb, createClimbPose()));
  }
  return frames;
}

describe('createClimb', () => {
  it('leaves on every step the soldiers the next one needs', () => {
    expect(createClimb(1000, 1000, 0, 0).counts).toEqual([1000, 900, 800, 600, 200]);
    expect(createClimb(450, 1000, 0, 0).counts).toEqual([450, 350, 250, 50]);
  });

  it('always has somebody on the step reached', () => {
    expect(createClimb(800, 1000, 0, 0).counts).toEqual([800, 700, 600, 400, 1]);
    expect(createClimb(1, 1, 0, 0).counts).toEqual([1, 1, 1, 1, 1]);
  });

  it('ends on the first step in levels without a measure', () => {
    expect(createClimb(5000, undefined, 0, 0).counts).toEqual([5000]);
  });
});

describe('the climb', () => {
  it('is short: at most 4 seconds, for ×1 less than half of it', () => {
    expect(climbDuration(createClimb(1000, 1000, 0, 0))).toBeLessThanOrEqual(4);
    expect(climbDuration(createClimb(10, 1000, 0, 0))).toBeLessThan(2);
  });

  it.each([5, 100, 250, 450, 800, 1000, 6085])('ends on the step the coins are paid for (%i of 1000)', (army) => {
    const end = play(army, 1000).at(-1)!;
    expect(STAIRS[end.step]).toBe(reachedStep(army, 1000));
    expect(end.x).toBeCloseTo(LANE_X);
    expect(end.sinceReached).toBeGreaterThan(0);
  });

  it.each([1 / 30, 1 / 60, 1 / 120, 0.05])('only moves forwards and only shrinks (dt %f)', (dt) => {
    const frames = play(5331, 5331, dt);
    expect(frames[0]).toMatchObject({ x: -2, distance: 300, count: 5331, step: -1 });
    for (let i = 1; i < frames.length; i++) {
      const [a, b] = [frames[i - 1]!, frames[i]!];
      expect(b.distance).toBeGreaterThanOrEqual(a.distance);
      expect(b.distance - a.distance).toBeLessThan(25 * dt);
      expect(b.count).toBeLessThanOrEqual(a.count);
      expect(b.count).toBeGreaterThan(0);
      expect(b.step - a.step).toBeLessThanOrEqual(1);
    }
  });

  it('lets the soldiers go one after the other while the army is still on the step', () => {
    const climb = createClimb(100, 100, 0, 0);
    climb.t = APPROACH_TIME + STEP_TIME * 0.2;
    const pose = climbPose(climb, createClimbPose());
    expect(pose.count).toBeLessThan(97);
    expect(pose.count).toBeGreaterThan(93);
    expect(pose.distance).toBeLessThan(stepMiddle(climb, 0) + 0.5);
  });

  it('stands still while the clock does (pause), and at the end', () => {
    const climb = createClimb(100, 100, 0, 0);
    stepClimb(climb, 1.2);
    const before = climbPose(climb, createClimbPose());
    stepClimb(climb, 0);
    expect(climbPose(climb, createClimbPose())).toEqual(before);
    stepClimb(climb, 100);
    expect(climb.t).toBe(climbDuration(climb));
  });
});

describe('the steps', () => {
  it('have risen before the army arrives', () => {
    const climb = createClimb(100, 100, 0, 0);
    expect(STAIRS.map((_, i) => stepRise(climb, i))).toEqual([0, 0, 0, 0, 0]);
    climb.t = APPROACH_TIME;
    expect(STAIRS.map((_, i) => stepRise(climb, i))).toEqual([1, 1, 1, 1, 1]);
  });

  it('carry the figures, without a jump at the edges', () => {
    const climb = createClimb(100, 100, 0, 0);
    expect(groundHeight(climb, 0)).toBe(0);
    STAIRS.forEach((_, i) => expect(groundHeight(climb, stepMiddle(climb, i))).toBeCloseTo((i + 1) * STEP_HEIGHT));
    expect(groundHeight(climb, 1000)).toBeCloseTo(STAIRS.length * STEP_HEIGHT);
    for (let d = 0; d < 40; d += 0.01) {
      const rise = groundHeight(climb, d + 0.01) - groundHeight(climb, d);
      expect(rise).toBeGreaterThanOrEqual(-1e-9);
      expect(rise).toBeLessThan(0.05);
    }
  });
});
