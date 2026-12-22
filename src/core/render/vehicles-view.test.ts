import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { formationFor } from '../logic/formation.ts';
import { TANK_LENGTH, TANK_WIDTH, addVehicle, tankOffset, type Vehicle } from '../logic/vehicles.ts';
import { ARMY_FORMATION, ArmyView } from './army-view.ts';
import { VehiclesView } from './vehicles-view.ts';

const DT = 1 / 60;
const NONE = { tank: 0, helicopter: 0 };
const matrix = new THREE.Matrix4();
const positions = (mesh: THREE.InstancedMesh): THREE.Vector3[] =>
  Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  });

function setup(soldiers: number, kinds: readonly Vehicle['kind'][]) {
  const vehicles: Vehicle[] = [];
  for (const kind of kinds) addVehicle(vehicles, kind);
  const wrecks: number[] = [];
  const view = new VehiclesView((x) => wrecks.push(x));
  const army = new ArmyView();
  const labels: string[] = [];
  const draw = (seconds: number, size = soldiers, x = 0, z = -50) => {
    for (let t = 0; t < seconds; t += DT) {
      labels.length = 0;
      army.update(size, x, z, t, DT);
      view.update(DT, t, army, x, z, { add: (text: string) => void labels.push(text) });
    }
  };
  return { vehicles, view, army, labels, wrecks, draw };
}

describe('VehiclesView', () => {
  it.each([0, 3, 50, 3000])('draws tanks where the logic has them, with %i soldiers', (soldiers) => {
    const { vehicles, view, draw } = setup(soldiers, ['tank', 'tank']);
    view.sync(vehicles, NONE, false, 0);
    draw(3, soldiers, 1, -50);
    const half = formationFor(ARMY_FORMATION.spacing, ARMY_FORMATION.maxHalfWidth).halfLength(soldiers);
    const drawn = positions(view.tanks);
    expect(drawn).toHaveLength(2);
    drawn.forEach((p, slot) => {
      expect(p.x).toBeCloseTo(1, 3);
      expect(-p.z).toBeCloseTo(50 + tankOffset(slot, half), 2);
    });
  });

  it('is as big as the ground the logic has the tank on; only the barrel reaches further', () => {
    const { view } = setup(0, []);
    view.tanks.geometry.computeBoundingBox();
    const { min, max } = view.tanks.geometry.boundingBox!;
    expect(max.x - min.x).toBeCloseTo(TANK_WIDTH, 5);
    expect(max.z).toBeCloseTo(TANK_LENGTH / 2, 5);
    expect(min.z).toBeLessThan(-TANK_LENGTH / 2);
  });

  it.each([3, 50, 3000])('has no soldier inside a tank (%i soldiers), and all of them are still there', (soldiers) => {
    const { vehicles, view, army, draw } = setup(soldiers, ['tank', 'tank']);
    view.sync(vehicles, NONE, false, 0);
    draw(3);
    const tanks = positions(view.tanks);
    const figures = positions(army.mesh);
    expect(figures).toHaveLength(Math.min(300, soldiers));
    for (const f of figures) {
      for (const t of tanks) expect(Math.max(Math.abs(f.x - t.x) - TANK_WIDTH / 2, Math.abs(f.z - t.z) - TANK_LENGTH / 2)).toBeGreaterThan(0.05);
    }
  });

  it('hovers behind the middle of the army, at any size', () => {
    for (const soldiers of [1, 3000]) {
      const { vehicles, view, draw } = setup(soldiers, ['helicopter', 'helicopter']);
      view.sync(vehicles, NONE, false, 0);
      draw(2);
      const [left, right] = positions(view.helicopters);
      expect(left!.x).toBeLessThan(0);
      expect(right!.x).toBeGreaterThan(0);
      for (const p of [left!, right!]) expect(p.z).toBeGreaterThan(-50 + 1);
    }
  });

  it('shows a number on each: what it counts for', () => {
    const { vehicles, view, labels, draw } = setup(5, ['tank', 'helicopter']);
    vehicles[0]!.strength = 7;
    view.sync(vehicles, NONE, false, 0);
    draw(1);
    expect(labels).toEqual(['7', '5']);
    expect(view.strength).toBe(12);
    const [damaged, whole] = [view.tanks, view.helicopters].map((mesh) => {
      const c = new THREE.Color();
      mesh.getColorAt(0, c);
      return c.r;
    });
    expect(damaged).toBeLessThan(whole!);
  });

  it('keeps the newest of its kind back while it is still in its crate', () => {
    const { vehicles, view } = setup(5, ['tank', 'tank']);
    view.sync(vehicles, { tank: 1, helicopter: 0 }, false, 0);
    expect(view.count('tank')).toBe(1);
    view.sync(vehicles, NONE, false, 0);
    expect(view.count('tank')).toBe(2);
  });

  it('lets a vehicle fall only when the number shown gets to it', () => {
    const { vehicles, view, wrecks, draw } = setup(5, ['tank', 'helicopter']);
    view.sync(vehicles, NONE, false, 0);
    draw(1);
    vehicles.splice(0, 1); // the logic has fought it out: 5 soldiers and the tank are gone
    view.sync(vehicles, NONE, true, 20);
    expect(view.strength).toBe(15);
    view.sync(vehicles, NONE, true, 9);
    expect(view.strength).toBe(9);
    expect(wrecks).toHaveLength(0);
    view.sync(vehicles, NONE, true, 5);
    expect(view.count('tank')).toBe(0);
    expect(wrecks).toHaveLength(1);
    view.sync(vehicles, NONE, false, 5);
    expect(view.count('helicopter')).toBe(1);
  });

  it('shows a wreck for a moment, then nothing, and needs no draw call without vehicles', () => {
    const { vehicles, view, draw } = setup(5, ['tank']);
    view.sync(vehicles, NONE, false, 0);
    draw(1);
    view.sync([], NONE, false, 5, true);
    draw(0.2);
    expect(view.tanks.count).toBe(1);
    draw(1.2);
    for (const mesh of [view.tanks, view.helicopters, view.rotors]) expect(mesh.visible).toBe(false);
  });

  it('lets the one shoot that has just fired, and each only once per frame', () => {
    const { vehicles, view, draw } = setup(50, ['tank', 'tank']);
    view.sync(vehicles, NONE, false, 0);
    draw(1);
    vehicles[0]!.loaded = 0.9;
    vehicles[1]!.loaded = 0;
    const muzzle = { x: 0, y: 0, z: 0 };
    expect(view.shoot('tank', vehicles, muzzle)).toBe(true);
    expect(muzzle.z).toBeGreaterThan(-50); // the one at the back
    expect(view.shoot('tank', vehicles, muzzle)).toBe(true);
    expect(muzzle.z).toBeLessThan(-50);
    expect(view.shoot('tank', vehicles, muzzle)).toBe(false);
    expect(view.shoot('helicopter', vehicles, muzzle)).toBe(false);
  });
});
