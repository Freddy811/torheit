import { describe, expect, it } from 'vitest';
import { FORMATION_SPACING, formationPositions } from './formation.ts';
import {
  STUMBLE_PAUSE,
  STUMBLE_PAUSE_OFTEN,
  STUMBLE_TIME,
  Stumble,
  createStumblePose,
  type StumblePause,
} from './stumble.ts';

const PLACES = formationPositions(300, FORMATION_SPACING, 2.2);
const X = PLACES.filter((_, i) => i % 2 === 0);
const Z = PLACES.filter((_, i) => i % 2 === 1);

/** Seconds at which stumbles begin within `seconds` of running. */
function starts(n: number, fps: number, seconds: number, pause?: StumblePause): number[] {
  const stumble = new Stumble(pause);
  const out: number[] = [];
  for (let frame = 1; frame <= seconds * fps; frame++) {
    const before = stumble.figure;
    stumble.step(1 / fps, true, X, Z, n);
    if (before < 0 && stumble.figure >= 0) out.push(frame / fps);
  }
  return out;
}

describe('Stumble', () => {
  it.each([STUMBLE_PAUSE, STUMBLE_PAUSE_OFTEN])('happens once every %d to %d seconds, one at a time', (min, max) => {
    const at = starts(300, 60, 600, [min, max]);
    expect(at.length).toBeGreaterThan(600 / max - 1);
    expect(at.length).toBeLessThan(600 / min);
    at.forEach((t, i) => {
      const gap = t - (at[i - 1] ?? 0);
      expect(gap).toBeGreaterThan(min - 0.02);
      expect(gap).toBeLessThan(max + 0.02);
    });
    expect(STUMBLE_TIME).toBeLessThan(1.3);
    expect(STUMBLE_TIME).toBeLessThan(min);
  });

  it('happens equally often for any army size and frame rate', () => {
    const base = starts(300, 60, 300);
    for (const [n, fps] of [[1, 60], [12, 60], [300, 30], [300, 120], [5, 24]] as const) {
      const other = starts(n, fps, 300);
      expect(other.length).toBe(base.length);
      // Frames only round the moment, they do not add up.
      if (n === 300) other.forEach((t, i) => expect(Math.abs(t - base[i]!)).toBeLessThan(0.05));
    }
  });

  it('never begins while the army stands, but ends', () => {
    const stumble = new Stumble([2, 2]);
    for (let i = 0; i < 600; i++) stumble.step(0.1, false, X, Z, 300);
    expect(stumble.figure).toBe(-1);
    stumble.step(2.01, true, X, Z, 300);
    expect(stumble.figure).toBeGreaterThanOrEqual(0);
    const before = stumble.pose(createStumblePose());
    stumble.step(0, false, X, Z, 300); // paused
    expect(stumble.pose(createStumblePose())).toEqual(before);
    stumble.step(STUMBLE_TIME, false, X, Z, 300);
    expect(stumble.figure).toBe(-1);
  });

  it('picks a figure nobody hides from the camera, and not always the same', () => {
    const stumble = new Stumble([2, 2]);
    const picked: number[] = [];
    for (let i = 0; i < 60; i++) {
      stumble.step(2, true, X, Z, 200);
      picked.push(stumble.figure);
      expect(stumble.figure).toBeLessThan(200);
      for (let k = 0; k < 200; k++) {
        const behind = Z[k]! - Z[stumble.figure]!;
        if (Math.abs(X[k]! - X[stumble.figure]!) < 0.3) expect(behind > 0 && behind < 1).toBe(false);
      }
    }
    expect(new Set(picked).size).toBeGreaterThan(8);
  });

  it('bends over, staggers to both sides and ends as it began, without a jump', () => {
    const stumble = new Stumble([2, 2]);
    stumble.step(2, true, X, Z, 1);
    const poses = [{ ...stumble.pose(createStumblePose()) }];
    while (stumble.figure >= 0) {
      stumble.step(1 / 60, false, X, Z, 1);
      poses.push({ ...stumble.pose(createStumblePose()) });
    }
    const neutral = createStumblePose();
    for (const key of ['x', 'y', 'z', 'lean', 'roll', 'bob'] as const) {
      const values = poses.map((p) => p[key]);
      expect(values[0]).toBeCloseTo(neutral[key], 2);
      expect(values.at(-1)).toBeCloseTo(neutral[key], 2);
      values.slice(1).forEach((v, i) => expect(Math.abs(v - values[i]!)).toBeLessThan(0.16));
    }
    const lean = Math.max(...poses.map((p) => p.lean));
    expect(lean).toBeGreaterThan(0.5);
    expect(lean).toBeLessThan(1.1); // never flat on the ground (π/2)
    expect(Math.max(...poses.map((p) => p.roll))).toBeGreaterThan(0.25);
    expect(Math.min(...poses.map((p) => p.roll))).toBeLessThan(-0.25);
    expect(Math.min(...poses.map((p) => p.y))).toBeGreaterThanOrEqual(0);
    // Seen in a big army, too (#183): he hops and drops behind by more than a place of the formation.
    expect(Math.max(...poses.map((p) => p.y))).toBeGreaterThan(0.2);
    expect(Math.max(...poses.map((p) => p.z))).toBeGreaterThan(FORMATION_SPACING);
  });
});
