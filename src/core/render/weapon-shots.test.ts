import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_FIGURES } from '../logic/formation.ts';
import { WEAPONS, WEAPON_IDS, type WeaponId } from '../logic/weapons.ts';
import { EXPLOSION_POOL_SIZE, EXPLOSION_TIME, Explosions, explosionSize } from './explosions.ts';
import { ROCKET_POOL_SIZE, SHOT_POOL_SIZE, ShotsView, meetingDistance, shotFlightTime, visibleShotRate } from './shots-view.ts';

const DT = 1 / 60;
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const rotation = new THREE.Quaternion();

function instance(mesh: THREE.InstancedMesh, i: number): { x: number; y: number; z: number; sx: number; sz: number } {
  mesh.getMatrixAt(i, matrix);
  matrix.decompose(position, rotation, scale);
  return { x: position.x, y: position.y, z: position.z, sx: scale.x, sz: scale.z };
}

describe('every weapon', () => {
  it('shows every shot of a lone soldier, also at twice the fire rate (#36)', () => {
    for (const id of WEAPON_IDS) expect(visibleShotRate(id, 1), id).toBeGreaterThanOrEqual(0.99 * 2 * WEAPONS[id].fireRate);
  });

  it('never fills its pool, however many shots a big army fires', () => {
    for (const weapon of WEAPON_IDS) {
      const view = new ShotsView();
      let tracers = 0;
      let rockets = 0;
      let explosions = 0;
      for (let f = 0; f < 240; f++) {
        view.fire(500, 0, -WEAPONS[weapon].range, 2);
        view.update(DT, weapon, 10_000, 0, 0);
        tracers = Math.max(tracers, view.tracers.active);
        rockets = Math.max(rockets, view.rockets.active);
        explosions = Math.max(explosions, view.explosions.mesh.count);
      }
      expect(tracers, weapon).toBeLessThan(SHOT_POOL_SIZE);
      expect(rockets, weapon).toBeLessThan(ROCKET_POOL_SIZE);
      expect(explosions, weapon).toBeLessThan(EXPLOSION_POOL_SIZE);
    }
  });

  it('uses only its own pools: at most two draw calls', () => {
    const drawn: Record<WeaponId, number> = { pistol: 1, mp: 1, machineGun: 1, rocket: 2 };
    for (const weapon of WEAPON_IDS) {
      const view = new ShotsView();
      const used = new Set<THREE.Object3D>();
      for (let f = 0; f < 120; f++) {
        view.fire(5, 0, -20, 2);
        view.update(DT, weapon, MAX_FIGURES, 0, 0);
        for (const m of view.group.children) if ((m as THREE.InstancedMesh).count > 0) used.add(m);
      }
      expect(used.size, weapon).toBe(drawn[weapon]);
    }
  });

  it('is gone after clear()', () => {
    for (const weapon of WEAPON_IDS) {
      const view = new ShotsView();
      for (let f = 0; f < 90; f++) {
        view.fire(5, 0, -20, 2);
        view.update(DT, weapon, 100, 0, 0);
      }
      view.clear();
      view.update(DT, weapon, 100, 0, 0);
      for (const m of view.group.children) expect((m as THREE.InstancedMesh).count, weapon).toBe(0);
    }
  });
});

describe('rocket', () => {
  it('explodes where and when it lands', () => {
    const view = new ShotsView();
    view.fire(1, 1, -20, 0);
    view.update(0, 'rocket', 1, 0, 0);
    expect(view.rockets.active).toBe(1);
    view.update(shotFlightTime('rocket', Math.hypot(1, 20)) - 0.01, 'rocket', 1, 0, 0);
    expect(view.explosions.mesh.count).toBe(0);
    view.update(0.02, 'rocket', 1, 0, 0);
    expect(view.rockets.active).toBe(0);
    expect(view.explosions.mesh.count).toBe(1);
    const { x, z } = instance(view.explosions.mesh, 0);
    expect(x).toBeCloseTo(1);
    expect(z).toBeCloseTo(-20);
  });

  it('flies on and explodes after the army has changed its weapon', () => {
    const view = new ShotsView();
    view.fire(1, 0, -20, 0);
    view.update(DT, 'rocket', 1, 0, 0);
    let exploded = false;
    for (let f = 0; f < 90; f++) {
      view.update(DT, 'pistol', 1, 0, 0);
      exploded ||= view.explosions.mesh.count > 0;
    }
    expect(exploded).toBe(true);
    expect(view.explosions.mesh.count).toBe(0);
  });

  it('meets a target that comes closer', () => {
    const distance = meetingDistance('rocket', 20, 10);
    expect(distance + 10 * shotFlightTime('rocket', distance)).toBeCloseTo(20);
    expect(meetingDistance('rocket', 20, 0)).toBe(20);
  });
});

describe('explosion', () => {
  it('grows to exactly the blast radius', () => {
    const radius = 1.5;
    const explosions = new Explosions();
    explosions.mesh.geometry.computeBoundingBox();
    expect(explosions.mesh.geometry.boundingBox!.max.x).toBeCloseTo(1);
    explosions.add(0, 0, radius);
    let largest = 0;
    for (let t = 0; t < EXPLOSION_TIME; t += 0.004) {
      explosions.update(0.004);
      if (explosions.mesh.count > 0) largest = Math.max(largest, instance(explosions.mesh, 0).sx);
    }
    expect(largest).toBeLessThanOrEqual(radius + 1e-5);
    expect(largest).toBeGreaterThan(0.98 * radius);
    expect(explosionSize(0)).toBe(0);
    expect(explosionSize(1)).toBe(0);
  });

  it('replaces the oldest when the pool is full', () => {
    const explosions = new Explosions();
    for (let i = 0; i <= EXPLOSION_POOL_SIZE; i++) {
      explosions.add(i, 0, 1);
      explosions.update(0.001);
    }
    expect(explosions.mesh.count).toBe(EXPLOSION_POOL_SIZE);
    const xs = Array.from({ length: EXPLOSION_POOL_SIZE }, (_, i) => instance(explosions.mesh, i).x);
    expect(xs).toContain(EXPLOSION_POOL_SIZE);
    expect(xs).not.toContain(0);
  });
});
