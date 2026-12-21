import { describe, expect, it } from 'vitest';
import { createEdgeSqueeze } from '../logic/edge-squeeze.ts';
import { WEAPONS } from '../logic/weapons.ts';
import { ARMY_FORMATION } from './army-view.ts';
import { SHOT_POOL_SIZE, ShotsView, shotFlightTime, visibleShotRate } from './shots-view.ts';

const DT = 1 / 60;

/** Runs `seconds` of frames, reporting `shotsPerFrame` at a target at the edge of the weapons' range. */
function simulate(view: ShotsView, weapon: 'pistol' | 'machineGun', shotsPerFrame: number, seconds: number, army = 300): number {
  let maxVisible = 0;
  for (let f = 0; f < Math.round(seconds / DT); f++) {
    if (shotsPerFrame > 0) view.fire(shotsPerFrame, 0, -WEAPONS[weapon].range, 1);
    view.update(DT, weapon, army, 0, 0);
    maxVisible = Math.max(maxVisible, view.tracers.mesh.count);
  }
  return maxVisible;
}

describe('ShotsView', () => {
  it('never draws more tracers than the fixed pool, even with 30 shots per frame', () => {
    const view = new ShotsView();
    const max = simulate(view, 'machineGun', 30, 3);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(SHOT_POOL_SIZE);
    expect(view.tracers.mesh.instanceMatrix.count).toBe(SHOT_POOL_SIZE);
  });

  it('shows only a representative number of shots: the machine gun more than the pistol', () => {
    const pistol = simulate(new ShotsView(), 'pistol', 30, 2);
    const machineGun = simulate(new ShotsView(), 'machineGun', 30, 2);
    expect(pistol).toBeLessThan(machineGun);
    expect(machineGun).toBeLessThan(30 * 60); // far fewer than the shots fired
  });

  it('shows every shot of a small army', () => {
    const view = new ShotsView();
    view.fire(1, 0, -20, 1);
    view.update(DT, 'pistol', 1, 0, 0);
    expect(view.tracers.mesh.count).toBe(1);
  });

  it('lets tracers land and frees their slots when no more shots come', () => {
    const view = new ShotsView();
    simulate(view, 'machineGun', 30, 1);
    simulate(view, 'machineGun', 0, 2);
    expect(view.tracers.mesh.count).toBe(0);
  });

  it('clear() removes all tracers', () => {
    const view = new ShotsView();
    simulate(view, 'pistol', 5, 0.5);
    view.clear();
    view.update(DT, 'pistol', 10, 0, 0);
    expect(view.tracers.mesh.count).toBe(0);
  });
});

describe('ShotsView final shot', () => {
  it('spawns the final tracer at once and lands it after shotFlightTime', () => {
    const view = new ShotsView();
    view.fire(1, 0, -20, 1); // uses the cooldown slot
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.tracers.mesh.count).toBe(1);
    view.fire(5, 0, -20, 1, true);
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.tracers.mesh.count).toBe(2); // despite the pistol's rate cap
    const frames = Math.ceil(shotFlightTime('pistol', 20) / DT);
    for (let f = 1; f < frames - 1; f++) view.update(DT, 'pistol', 12, 0, 0);
    expect(view.tracers.mesh.count).toBeGreaterThan(0);
    view.update(DT, 'pistol', 12, 0, 0);
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.tracers.mesh.count).toBe(0); // no more tracers after the final one
  });
});

describe('ShotsView density', () => {
  it('grows with the army: single shots for one soldier, a hail for 300', () => {
    for (const [weapon, fireRate] of [['pistol', 2], ['machineGun', 6]] as const) {
      expect(visibleShotRate(weapon, 1)).toBeGreaterThanOrEqual(fireRate); // shows every shot
      expect(visibleShotRate(weapon, 20)).toBeGreaterThan(5 * visibleShotRate(weapon, 1));
      expect(visibleShotRate(weapon, 300)).toBeGreaterThan(4 * visibleShotRate(weapon, 20));
      expect(visibleShotRate(weapon, 25000)).toBe(visibleShotRate(weapon, 300));
    }
    expect(simulate(new ShotsView(), 'pistol', 30, 2)).toBeGreaterThan(120);
    const hail = simulate(new ShotsView(), 'machineGun', 30, 2);
    expect(hail).toBeGreaterThan(250);
    expect(hail).toBeLessThan(SHOT_POOL_SIZE); // the pool never cuts the stream
  });

  it('keeps the rate at low frame rates', () => {
    const view = new ShotsView();
    for (let f = 0; f < 40; f++) {
      view.fire(90, 0, -WEAPONS.machineGun.range, 1);
      view.update(1 / 20, 'machineGun', 300, 0, 0);
    }
    expect(view.tracers.mesh.count).toBeGreaterThan(230);
  });

  it('lands every tracer, also from the rear, no later than the final one', () => {
    for (const weapon of ['pistol', 'machineGun'] as const) {
      const view = new ShotsView();
      simulate(view, weapon, 30, 1);
      const { range } = WEAPONS[weapon];
      view.fire(30, 0, -range, 1, true);
      view.update(DT, weapon, 300, 0, 0);
      expect(view.tracers.mesh.count).toBeGreaterThan(1);
      const frames = Math.ceil(shotFlightTime(weapon, range) / DT);
      for (let f = 0; f < frames; f++) view.update(DT, weapon, 300, 0, 0);
      expect(view.tracers.mesh.count).toBe(0);
    }
  });

  it('shows a volley, not one lone shot, when a big army destroys targets at once', () => {
    const view = new ShotsView();
    view.update(DT, 'machineGun', 300, 0, 0);
    view.update(1, 'machineGun', 300, 0, 0); // idle: the volley is ready
    view.fire(40, 1, -20, 1, true);
    view.fire(40, -1, -18, 1, true); // spill-over: both get their tracers
    view.update(DT, 'machineGun', 300, 0, 0);
    expect(view.tracers.mesh.count).toBeGreaterThan(15);
  });

  it('starts shots at the figures of an army squeezed against the edge (#96)', () => {
    const view = new ShotsView();
    const squeeze = createEdgeSqueeze();
    squeeze.amount.value = squeeze.lean.value = 1; // fully, at the right edge
    const half = ARMY_FORMATION.halfWidth(300);
    let minX = Infinity;
    for (let k = 0; k < 20; k++) {
      view.clear();
      view.fire(30, 0, -20, 0);
      view.update(0.05, 'machineGun', 300, 0, 1e6, squeeze); // target endlessly far: x stays put
      for (let i = 0; i < view.tracers.mesh.count; i++) minX = Math.min(minX, view.tracers.mesh.instanceMatrix.array[i * 16 + 12]!);
    }
    expect(minX).toBeGreaterThan(-half * 0.41); // squeezed inner side, not −half
  });

  it('uploads only the tracers in use', () => {
    const view = new ShotsView();
    view.fire(1, 0, -20, 1);
    view.update(DT, 'pistol', 1, 0, 0);
    expect(view.tracers.mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
    expect(view.tracers.mesh.instanceColor!.updateRanges).toEqual([{ start: 0, count: 3 }]);
    const { version } = view.tracers.mesh.instanceColor!;
    view.update(DT, 'pistol', 1, 0, 0);
    expect(view.tracers.mesh.instanceColor!.version).toBe(version); // colours only when tracers change
  });
});
