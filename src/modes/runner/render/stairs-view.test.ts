import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ArmyView } from '../../../core/render/army-view.ts';
import { TANK_LENGTH, addVehicle, type Vehicle } from '../../../core/logic/vehicles.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { VehiclesView } from '../../../core/render/vehicles-view.ts';
import { STAIRS_AHEAD, STEP_DEPTH, STEP_HEIGHT, climbDone, climbPose, createClimb, createClimbPose, stepClimb, stepMiddle, type Climb } from '../logic/climb.ts';
import { STAIRS } from '../logic/stairs.ts';
import { StairsView } from './stairs-view.ts';

const m = new THREE.Matrix4();
const positions = (mesh: THREE.InstancedMesh): THREE.Vector3[] =>
  Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });

/** Plays a whole climb the way runner.ts does. */
function climbUp(armyLeft: number, bestArmy: number | undefined, each?: (army: ArmyView, view: StairsView) => void) {
  const shown = new Map<string, number>();
  const labels = { add: (text: string, _x: number, _y: number, _z: number, height: number) => shown.set(text, height) } as unknown as NumberLabels;
  const army = new ArmyView();
  const view = new StairsView();
  let time = 0;
  for (; time < 2; time += 1 / 60) army.update(armyLeft, 0, -300, time);
  const climb = createClimb(armyLeft, bestArmy, 0, 300);
  view.start(climb);
  const pose = createClimbPose();
  while (!climbDone(climb)) {
    time += 1 / 60;
    stepClimb(climb, 1 / 60);
    climbPose(climb, pose);
    view.update(labels);
    army.update(pose.count, pose.x, -pose.distance, time, 1 / 60, undefined, undefined, Infinity, undefined, undefined, view);
    view.updateStaying(time);
    each?.(army, view);
  }
  return { army, view, climb, shown };
}

const color = (view: StairsView, i: number): string => {
  const c = new THREE.Color();
  view.steps.getColorAt(i, c);
  return c.getHexString();
};

/** The same with vehicles in the army; `armyLeft` counts them, too. */
function climbWithVehicles(armyLeft: number, bestArmy: number) {
  const labels = { add: () => {} } as unknown as NumberLabels;
  const vehicles: Vehicle[] = [];
  for (const kind of ['tank', 'tank', 'helicopter', 'helicopter'] as const) addVehicle(vehicles, kind);
  const army = new ArmyView();
  const view = new StairsView();
  const shown = new VehiclesView();
  shown.sync(vehicles, { tank: 0, helicopter: 0 }, false, armyLeft);
  let time = 0;
  for (; time < 2; time += 1 / 60) {
    army.update(armyLeft - 30, 0, -300, time);
    shown.update(1 / 60, time, army, 0, -300, labels);
  }
  const climb = createClimb(armyLeft, bestArmy, 0, 300);
  view.start(climb);
  const pose = createClimbPose();
  while (!climbDone(climb)) {
    time += 1 / 60;
    stepClimb(climb, 1 / 60);
    climbPose(climb, pose);
    view.update(labels);
    shown.climb(pose.count, view);
    army.update(pose.count - shown.strength, pose.x, -pose.distance, time, 1 / 60, undefined, undefined, Infinity, undefined, undefined, view);
    shown.update(1 / 60, time, army, pose.x, -pose.distance, labels, 1, 0, view);
    expect(army.figures + shown.strength).toBe(pose.count);
    expect(shown.count('tank') + shown.count('helicopter') + shown.parked).toBe(4);
  }
  return { climb, shown };
}

describe('StairsView with vehicles (#30)', () => {
  const step = (climb: Climb, z: number) => Math.floor((-z - climb.base) / STEP_DEPTH);

  it('takes them all to the top while enough soldiers can stay behind', () => {
    const { climb, shown } = climbWithVehicles(200, 200);
    expect(shown.parked).toBe(0);
    const last = climb.counts.length - 1;
    for (const p of [...positions(shown.tanks), ...positions(shown.helicopters)]) expect(step(climb, p.z)).toBe(last);
    // Both tanks stand wholly on the step.
    for (const { z } of positions(shown.tanks)) expect(Math.abs(-z - stepMiddle(climb, last))).toBeLessThanOrEqual((STEP_DEPTH - TANK_LENGTH) / 2);
  });

  it('leaves tanks behind before helicopters, in sight on a lower step', () => {
    const { climb, shown } = climbWithVehicles(40, 50); // exactly enough for the last step: nearly all stay behind
    expect(climb.counts.at(-1)).toBe(1);
    expect(shown.count('tank')).toBe(0);
    expect(shown.count('helicopter')).toBe(1);
    expect(positions(shown.tanks)).toHaveLength(2);
    for (const { y, z } of positions(shown.tanks)) {
      expect(step(climb, z)).toBeLessThan(climb.counts.length - 1);
      expect(y).toBeCloseTo((step(climb, z) + 1) * STEP_HEIGHT, 1);
    }
  });
});

describe('StairsView', () => {
  it('leaves nobody out: whoever does not climb on stands on a step below', () => {
    climbUp(200, 200, (army, view) => expect(army.figures + view.staying.count).toBe(200));
    const { army, view, climb } = climbUp(200, 200);
    expect(army.figures).toBe(40);
    const onStep = STAIRS.map((_, i) => positions(view.staying).filter((p) => Math.abs(-p.z - stepMiddle(climb, i)) < STEP_DEPTH / 2).length);
    expect(onStep).toEqual([20, 20, 40, 80, 0]);
  });

  it.each([1, 100, 300, 6085])('has the whole army on the step reached at the end (%i soldiers)', (size) => {
    const { army, climb } = climbUp(size, size);
    const step = climb.counts.length - 1;
    for (const p of positions(army.mesh)) {
      expect(Math.abs(-p.z - stepMiddle(climb, step))).toBeLessThan(STEP_DEPTH / 2);
      expect(p.y).toBeGreaterThan((step + 1) * STEP_HEIGHT - 0.01);
      expect(p.x).toBeGreaterThan(-2.2); // clear of the multipliers
    }
  });

  it('shows all multipliers and lights up the step reached', () => {
    const { view, shown } = climbUp(250, 1000);
    expect([...shown.keys()]).toEqual(['×1', '×2', '×3', '×4', '×5']);
    expect(Math.max(...shown.values())).toBe(shown.get('×3'));
    expect(shown.get('×3')).toBeGreaterThan(shown.get('×4')! * 1.3);
    const [first, second, third, fourth] = [0, 1, 2, 3].map((i) => color(view, i));
    expect(first).toBe(second);
    expect(new Set([second, third, fourth]).size).toBe(3);
  });

  it('is hidden and empty after a reset and starts afresh', () => {
    const { view } = climbUp(200, 200);
    expect(view.group.visible).toBe(true);
    view.reset();
    expect(view.group.visible).toBe(false);
    expect(view.staying.count).toBe(0);
    expect(view.heightAt(-300 - STAIRS_AHEAD - STEP_DEPTH / 2)).toBe(0);
  });
});
