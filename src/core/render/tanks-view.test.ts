import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { formationFor } from '../logic/formation.ts';
import { TANK_LENGTH, TANK_WIDTH, addTank, tankOffset, type Tank } from '../logic/tanks.ts';
import { ARMY_FORMATION, ArmyView } from './army-view.ts';
import { TanksView } from './tanks-view.ts';

const DT = 1 / 60;
const matrix = new THREE.Matrix4();
const positions = (mesh: THREE.InstancedMesh): THREE.Vector3[] =>
  Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  });

function setup(soldiers: number, count: number) {
  const tanks: Tank[] = [];
  for (let n = 0; n < count; n++) addTank(tanks);
  const wrecks: number[] = [];
  const view = new TanksView((x) => wrecks.push(x));
  const army = new ArmyView();
  const draw = (seconds: number, x = 0, z = -50) => {
    for (let t = 0; t < seconds; t += DT) {
      army.update(soldiers, x, z, t, DT);
      view.update(DT, army, x, z);
    }
  };
  return { tanks, view, army, wrecks, draw };
}

describe('TanksView', () => {
  it.each([1, 3, 50, 3000])('draws tanks where the logic has them, with %i soldiers', (soldiers) => {
    const { tanks, view, draw } = setup(soldiers, 2);
    view.sync(tanks, 0, true);
    draw(3, 1, -50);
    const half = formationFor(ARMY_FORMATION.spacing, ARMY_FORMATION.maxHalfWidth).halfLength(soldiers);
    const drawn = positions(view.mesh);
    expect(drawn).toHaveLength(2);
    drawn.forEach((p, slot) => {
      expect(p.x).toBeCloseTo(1 + tanks[slot]!.x, 3);
      expect(-p.z).toBeCloseTo(50 + tankOffset(half), 2);
    });
  });

  it('is as big as the ground the logic has the tank on; only the barrel reaches further', () => {
    const { view } = setup(1, 0);
    view.mesh.geometry.computeBoundingBox();
    const { min, max } = view.mesh.geometry.boundingBox!;
    expect(max.x - min.x).toBeCloseTo(TANK_WIDTH, 5);
    expect(max.z).toBeCloseTo(TANK_LENGTH / 2, 5);
    expect(min.z).toBeLessThan(-TANK_LENGTH / 2);
  });

  it.each([3, 50, 3000])('has no soldier inside a tank (%i soldiers), and all of them are still there', (soldiers) => {
    const { tanks, view, army, draw } = setup(soldiers, 2);
    view.sync(tanks, 0, true);
    draw(3);
    const figures = positions(army.mesh);
    expect(figures).toHaveLength(Math.min(300, soldiers));
    for (const f of figures) {
      for (const t of positions(view.mesh)) expect(Math.max(Math.abs(f.x - t.x) - TANK_WIDTH / 2, Math.abs(f.z - t.z) - TANK_LENGTH / 2)).toBeGreaterThan(0.05);
    }
  });

  it('the first moves over smoothly when the second joins', () => {
    const { tanks, view, draw } = setup(50, 1);
    view.sync(tanks, 0, true);
    draw(1);
    addTank(tanks);
    view.sync(tanks, 0, true);
    draw(DT);
    const [first, second] = positions(view.mesh);
    expect(first!.x).toBeLessThan(0);
    expect(first!.x).toBeGreaterThan(tanks[0]!.x / 2);
    expect(second!.x).toBeCloseTo(tanks[1]!.x, 3);
    draw(1);
    expect(positions(view.mesh)[0]!.x).toBeCloseTo(tanks[0]!.x, 3);
  });

  it('keeps the newest back while it is still in its crate', () => {
    const { tanks, view } = setup(5, 2);
    view.sync(tanks, 1, true);
    expect(view.count).toBe(1);
    view.sync(tanks, 0, true);
    expect(view.count).toBe(2);
  });

  it('falls with the last soldier, shows a wreck for a moment, then needs no draw call', () => {
    const { tanks, view, wrecks, draw } = setup(5, 1);
    view.sync(tanks, 0, true);
    draw(1);
    view.sync(tanks, 0, false);
    expect(view.count).toBe(0);
    expect(wrecks).toHaveLength(1);
    draw(0.2);
    expect(view.mesh.count).toBe(1);
    draw(1.2);
    expect(view.mesh.visible).toBe(false);
  });

  it('says where the shells of this frame start, each only once', () => {
    const { tanks, view, draw } = setup(50, 2);
    view.sync(tanks, 0, true);
    draw(1);
    const muzzles = [0, 1].map(() => ({ x: 0, y: 0, z: 0 }));
    for (const tank of tanks) tank.loaded = 0.9;
    expect(view.fired(tanks, muzzles)).toBe(0);
    tanks[1]!.loaded = 0;
    expect(view.fired(tanks, muzzles)).toBe(1);
    expect(muzzles[0]!.x).toBeGreaterThan(0); // the one on the right
    expect(muzzles[0]!.y).toBeGreaterThan(0);
    tanks[0]!.loaded = 0;
    expect(view.fired(tanks, muzzles)).toBe(1);
    expect(muzzles[0]!.x).toBeLessThan(0);
    expect(view.fired(tanks, muzzles)).toBe(0);
  });
});
