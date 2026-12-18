import { describe, expect, it } from 'vitest';
import { MAX_FIGURES } from '../logic/formation.ts';
import { FORMATION_SPACING } from './army-view.ts';
import { BASE_AHEAD, BASE_BACK, BASE_HEIGHT, MAX_ZOOM, armyZoom, cameraPose, damp, zoomForArmy } from './camera-rig.ts';

describe('armyZoom / zoomForArmy', () => {
  it('stays at 1 for a small army', () => {
    expect(armyZoom(0)).toBe(1);
    expect(zoomForArmy(1, FORMATION_SPACING)).toBe(1);
    expect(zoomForArmy(12, FORMATION_SPACING)).toBe(1);
  });

  it('grows with the army size', () => {
    const z50 = zoomForArmy(50, FORMATION_SPACING);
    const z150 = zoomForArmy(150, FORMATION_SPACING);
    const z300 = zoomForArmy(300, FORMATION_SPACING);
    expect(z50).toBeGreaterThan(1);
    expect(z150).toBeGreaterThan(z50);
    expect(z300).toBeGreaterThan(z150);
    // The full horde (300 figures) needs clearly more room than the start army.
    expect(z300).toBeGreaterThan(2);
  });

  it('stops growing above the drawn maximum', () => {
    const zMax = zoomForArmy(MAX_FIGURES, FORMATION_SPACING);
    expect(zoomForArmy(25000, FORMATION_SPACING)).toBe(zMax);
    expect(zMax).toBeLessThanOrEqual(MAX_ZOOM);
  });

  it('never exceeds MAX_ZOOM', () => {
    expect(armyZoom(1000)).toBe(MAX_ZOOM);
  });
});

describe('damp', () => {
  it('moves towards the target without overshooting', () => {
    let v = 1;
    for (let i = 0; i < 60; i++) {
      const next = damp(v, 3, 1.4, 1 / 60);
      expect(next).toBeGreaterThan(v);
      expect(next).toBeLessThan(3);
      v = next;
    }
  });

  it('is independent of the frame rate', () => {
    let a = 1;
    for (let i = 0; i < 60; i++) a = damp(a, 3, 1.4, 1 / 60);
    let b = 1;
    for (let i = 0; i < 30; i++) b = damp(b, 3, 1.4, 1 / 30);
    expect(a).toBeCloseTo(b, 10);
    expect(damp(1, 3, 1.4, 1)).toBeCloseTo(a, 10);
  });

  it('is slow enough to be visible but settles within a few seconds', () => {
    expect(damp(1, 3, 1.4, 0.1)).toBeLessThan(1.3);
    expect(damp(1, 3, 1.4, 3)).toBeGreaterThan(2.95);
  });

  it('keeps the value for dt <= 0 and reaches the target', () => {
    expect(damp(1, 3, 5, 0)).toBe(1);
    expect(damp(2, 2, 5, 0.1)).toBe(2);
  });
});

describe('cameraPose', () => {
  const pose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };

  it('sits behind and above the army and looks down the track', () => {
    cameraPose(0.5, -40, 1, pose);
    expect(pose).toEqual({ x: 0.5, y: BASE_HEIGHT, z: -40 + BASE_BACK, lookX: 0.5, lookY: 0, lookZ: -40 - BASE_AHEAD });
    expect(pose.z).toBeGreaterThan(-40); // behind (the army runs towards −z)
    expect(pose.lookZ).toBeLessThan(-40); // looking ahead
  });

  it('scales distance with the zoom but keeps the viewing angle', () => {
    cameraPose(0, 0, 1, pose);
    const angle1 = Math.atan2(pose.y, pose.z);
    cameraPose(0, 0, 2.5, pose);
    expect(pose.y).toBeCloseTo(BASE_HEIGHT * 2.5);
    expect(pose.z).toBeCloseTo(BASE_BACK * 2.5);
    expect(Math.atan2(pose.y, pose.z)).toBeCloseTo(angle1);
  });
});
