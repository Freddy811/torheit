import { describe, expect, it } from 'vitest';
import { SHOT_POOL_SIZE, ShotsView, shotFlightTime } from './shots-view.ts';

const DT = 1 / 60;

/** Runs `seconds` of frames, reporting `shotsPerFrame` at a target 20 units ahead. */
function simulate(view: ShotsView, weapon: 'pistol' | 'machineGun', shotsPerFrame: number, seconds: number): number {
  let maxVisible = 0;
  for (let f = 0; f < Math.round(seconds / DT); f++) {
    if (shotsPerFrame > 0) view.fire(shotsPerFrame, 0, -20, 1);
    view.update(DT, weapon, 300, 0, 0);
    maxVisible = Math.max(maxVisible, view.mesh.count);
  }
  return maxVisible;
}

describe('ShotsView', () => {
  it('never draws more tracers than the fixed pool, even with 30 shots per frame', () => {
    const view = new ShotsView();
    const max = simulate(view, 'machineGun', 30, 3);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(SHOT_POOL_SIZE);
    expect(view.mesh.instanceMatrix.count).toBe(SHOT_POOL_SIZE);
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
    expect(view.mesh.count).toBe(1);
  });

  it('lets tracers land and frees their slots when no more shots come', () => {
    const view = new ShotsView();
    simulate(view, 'machineGun', 30, 1);
    simulate(view, 'machineGun', 0, 2);
    expect(view.mesh.count).toBe(0);
  });

  it('clear() removes all tracers', () => {
    const view = new ShotsView();
    simulate(view, 'pistol', 5, 0.5);
    view.clear();
    view.update(DT, 'pistol', 10, 0, 0);
    expect(view.mesh.count).toBe(0);
  });
});

describe('ShotsView final shot', () => {
  it('spawns the final tracer at once and lands it after shotFlightTime', () => {
    const view = new ShotsView();
    view.fire(1, 0, -20, 1); // uses the cooldown slot
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.mesh.count).toBe(1);
    view.fire(5, 0, -20, 1, true);
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.mesh.count).toBe(2); // despite the pistol's rate cap
    const frames = Math.ceil(shotFlightTime('pistol', 20) / DT);
    for (let f = 1; f < frames - 1; f++) view.update(DT, 'pistol', 12, 0, 0);
    expect(view.mesh.count).toBeGreaterThan(0);
    view.update(DT, 'pistol', 12, 0, 0);
    view.update(DT, 'pistol', 12, 0, 0);
    expect(view.mesh.count).toBe(0); // no more tracers after the final one
  });
});
