import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { stubCanvas } from '../../../core/render/canvas-stub.ts';
import { NumberLabels } from '../../../core/render/number-label.ts';
import { DEFAULT_BOSS, createBoss } from '../logic/boss.ts';
import { FINALE_SWEEP, sweepDuration } from '../logic/camera-sweep.ts';
import { BossView } from './boss-view.ts';
import { MAX_FIGURES } from '../../../core/logic/formation.ts';
import { FORMATION_SPACING } from '../../../core/render/army-view.ts';
import {
  BASE_AHEAD,
  BASE_BACK,
  BASE_HEIGHT,
  BOSS_LOOK_FRONT,
  BOSS_SIDE,
  CameraRig,
  MAX_ZOOM,
  armyZoom,
  blendPose,
  bossPose,
  cameraPose,
  damp,
  zoomForArmy,
} from './camera-rig.ts';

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

describe('bossPose / blendPose', () => {
  const army = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };
  const boss = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };
  const out = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };

  it('looks at the boss from the side, ahead of the army', () => {
    bossPose(0.5, -100, 0, -118, boss);
    expect(boss.x).toBeCloseTo(0.5 + BOSS_SIDE);
    expect(boss.x).toBeGreaterThan(3.5); // beside the 7-wide bridge
    expect(boss.z).toBeLessThanOrEqual(-100); // not behind the army
    expect(boss.z).toBeGreaterThan(-118); // short of the boss
    expect(boss.y).toBeLessThan(BASE_HEIGHT); // lower than the run camera
    expect(boss.lookZ).toBe(-118 + BOSS_LOOK_FRONT); // the HP number in front of the chest
    expect(boss.lookX).toBe(0);
  });

  it('blends from the run pose to the boss pose', () => {
    cameraPose(0, -100, 1, army);
    bossPose(0, -100, 0, -118, boss);
    expect(blendPose(army, boss, 0, out)).toEqual(army);
    expect(blendPose(army, boss, 1, out)).toEqual(boss);
    blendPose(army, boss, 0.5, out);
    expect(out.x).toBeCloseTo((army.x + boss.x) / 2);
    expect(out.lookZ).toBeCloseTo((army.lookZ + boss.lookZ) / 2);
  });

  it('can blend in place', () => {
    cameraPose(0, -100, 1, army);
    bossPose(0, -100, 0, -118, boss);
    const copy = { ...army };
    blendPose(army, boss, 0.25, army);
    expect(army.y).toBeCloseTo(copy.y + (boss.y - copy.y) * 0.25);
  });
});

describe('the look at the boss (#110)', () => {
  stubCanvas();

  /** Plays the sweep for a boss with `hp`; calls `check` every frame with the picture (−1 to 1) the HP number and the model take up. */
  function sweep(hp: number, army: number, check: (seen: { label: number[]; model: number[]; holding: boolean }) => void): void {
    const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200);
    const armyZ = -350;
    const view = new BossView(createBoss({ ...DEFAULT_BOSS, hp }, 370), (labels = new NumberLabels()), 7);
    const rig = new CameraRig(camera, null, FORMATION_SPACING, army);
    for (let f = 0; f < 60; f++) view.update(1 / 60, 350, Infinity, rig.zoom);
    rig.sweepTo(0, view.sceneZ);
    const point = new THREE.Vector3();
    for (let f = 1; f / 60 < sweepDuration(FINALE_SWEEP) + 0.5; f++) {
      labels.begin();
      view.update(1 / 60, 350, 2 - ((f / 60) % 2), rig.zoom);
      rig.update(1 / 60, army, 0, armyZ);
      labels.end(camera);
      const { geometry } = labels.mesh;
      const [center, rect, size] = ['labelCenter', 'glyphRect', 'labelHeight'].map((n) => geometry.getAttribute(n)!);
      const label: number[] = [];
      for (let i = 0; i < geometry.instanceCount; i++) {
        for (const dx of [0, rect!.getZ(i)]) {
          point.fromBufferAttribute(center!, i).applyMatrix4(camera.matrixWorldInverse);
          point.x += (rect!.getX(i) + dx) * size!.getX(i);
          label.push(point.applyMatrix4(camera.projectionMatrix).x);
        }
      }
      view.mesh.updateMatrixWorld();
      const box = new THREE.Box3().setFromObject(view.mesh);
      const model = [box.min.x, box.max.x].flatMap((x) =>
        [box.min.y, box.max.y].flatMap((y) => [box.min.z, box.max.z].flatMap((z) => {
          point.set(x, y, z).project(camera);
          return [point.x, point.y];
        })),
      );
      check({ label, model, holding: f / 60 > FINALE_SWEEP.in && f / 60 < FINALE_SWEEP.in + FINALE_SWEEP.hold });
    }
  }
  let labels: NumberLabels;

  for (const hp of [2650, 39000, 99999, 123456, 888888]) {
    it(`keeps ${hp} HP and the boss in the picture, with a margin`, () => {
      for (const army of [1, 200, 6000]) {
        let held = 0;
        sweep(hp, army, ({ label, model, holding }) => {
          expect(label.length).toBe(2 * String(hp).length);
          for (const x of label) expect(Math.abs(x), `army ${army}`).toBeLessThan(0.95);
          if (!holding) return;
          held++;
          for (const v of model) expect(Math.abs(v), `army ${army}`).toBeLessThan(0.95);
          // Big enough to impress: the number takes 40 % of the width or more.
          expect(Math.max(...label) - Math.min(...label)).toBeGreaterThan(0.8);
        });
        expect(held).toBeGreaterThan(30);
      }
    });
  }
});

describe('the bonus stairs (#34)', () => {
  /** Swings over from an army of `count` and calls `each` with the camera after every frame. */
  const show = (count: number, seconds: number) => {
    const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200);
    const rig = new CameraRig(camera, null, FORMATION_SPACING, count);
    rig.update(1 / 60, count, 0, -300);
    rig.showStairs(2.25, -320);
    for (let t = 0; t < seconds; t += 1 / 60) rig.update(1 / 60, count, 0, -300);
    camera.updateMatrixWorld();
    return { rig, camera };
  };

  it.each([1, 6000])('shows all steps, however big the army was (%i)', (count) => {
    const { camera } = show(count, 1);
    // The stairs are 10.4 wide, 20 deep and 4.5 high.
    for (const [x, y, z] of [[5.2, 0.9, -310], [-5.2, 0.9, -310], [5.2, 4.5, -330], [-5.2, 7.5, -330]] as const) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(0.85);
    }
  });

  it('are forgotten on a level change', () => {
    const { rig, camera } = show(1, 1);
    rig.cancelSweep();
    rig.update(0, 1, 0, 0);
    expect(camera.position.z).toBeCloseTo(BASE_BACK * rig.zoom);
  });
});

describe('a shake (#42)', () => {
  /** Where a point beside the army is seen in every frame, in pixels of a 402 × 874 picture. */
  const seen = (count: number, strength: number, realDt = 1 / 60) => {
    const camera = new THREE.PerspectiveCamera(50, 402 / 874, 0.1, 200);
    const rig = new CameraRig(camera, null, FORMATION_SPACING, count);
    const point = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const places: THREE.Vector2[] = [];
    rig.update(0, count, 0, -100);
    turned.copy(camera.quaternion);
    for (let f = 0; f < 60; f++) {
      if (f === 1) rig.shake(strength);
      rig.update(realDt, count, 0, -100, realDt);
      expect(camera.quaternion.angleTo(turned)).toBeLessThan(1e-6);
      camera.updateMatrixWorld();
      point.set(0, 1.7 * rig.zoom, -100).project(camera);
      places.push(new THREE.Vector2(point.x * 201, point.y * 437));
    }
    return places;
  };

  it.each([1, 6000])('moves the army number by a few pixels, whatever the size of the army (%i), and is over soon', (count) => {
    const places = seen(count, 1);
    const off = places.map((p) => p.distanceTo(places[0]!));
    expect(Math.max(...off)).toBeGreaterThan(4);
    expect(Math.max(...off)).toBeLessThan(14);
    expect(Math.max(...off.slice(25))).toBeLessThan(1e-6);
  });

  it('is forgotten on a level change', () => {
    const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200);
    const rig = new CameraRig(camera, null, FORMATION_SPACING, 1);
    rig.shake(1);
    rig.cancelSweep();
    rig.update(1 / 60, 1, 0, 0);
    expect(camera.position.x).toBe(0);
    expect(camera.position.y).toBeCloseTo(BASE_HEIGHT * rig.zoom);
  });
});
