import * as THREE from 'three';
import type { EnemyType } from '../logic/enemies.ts';
import { FallingFigures, STAND_Y, createFallPose } from '../logic/falling.ts';
import { createFigureGeometry } from './figure.ts';

const ARMY = 0;
const ENEMY = 1;
const TYPED: Readonly<Record<EnemyType, number>> = { runner: 2, archer: 3 };
/** A figure that was hit is brighter than those standing, so it stands out in the crowd. */
const HIT_BLUE = '#8fb4ff';
const HIT_RED = '#ff8f80';
const HIT_ORANGE = '#ffc46b';
const HIT_VIOLET = '#cf9dff';
/** A fallen figure keeps at most this much of its speed along the track (units/s): its horde runs over it. */
const MAX_CARRY = 12;

/**
 * Soldiers and enemies that were hit and fall over (#111, logic/falling.ts),
 * both sides as one InstancedMesh: one draw call while anyone is falling,
 * none otherwise. Purely decoration on top of the numbers; nothing is
 * allocated per frame.
 *
 * `EnemiesView` and `ArmyView` report who falls, then `update` once per frame.
 */
export class FallingView {
  readonly mesh: THREE.InstancedMesh;
  readonly figures: FallingFigures;

  private readonly pose = createFallPose();
  private readonly colors = [HIT_BLUE, HIT_RED, HIT_ORANGE, HIT_VIOLET].map((color) => new THREE.Color(color));
  private readonly axis = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly matrixRange = { start: 0, count: 0 };
  private readonly colorRange = { start: 0, count: 0 };

  /** `edge`: figures stay within ±edge sideways. */
  constructor(edge?: number) {
    this.figures = new FallingFigures(edge);
    const material = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, this.figures.capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    // Creates the instance colour buffer once, up front.
    for (let i = 0; i < this.figures.capacity; i++) this.mesh.setColorAt(i, this.colors[ENEMY]!);
  }

  /**
   * A soldier at scene position (x, z) falls; `speed`: the army's along scene z.
   * `y`, `upX`, `upZ`: for one that was stumbling, see `FallingFigures.add`.
   */
  soldier(x: number, z: number, speed: number, y?: number, upX?: number, upZ?: number): void {
    this.figures.add(x, z, 1, clampSpeed(speed), ARMY, y, upX, upZ);
  }

  /** A soldier at (x, z) runs into a hole and drops, inside of it: at `inX`, not beyond `farZ` (#32). */
  soldierDrops(x: number, z: number, speed: number, inX: number, farZ: number): void {
    this.figures.drop(x, z, clampSpeed(speed), ARMY, inX, farZ);
  }

  /** A soldier at (x, z) is crushed by a hammer (#32). */
  soldierCrushed(x: number, z: number): void {
    this.figures.crush(x, z, ARMY);
  }

  /** An enemy at scene position (x, z) falls; `speed`: its horde's along scene z. */
  enemy(x: number, z: number, speed: number, type?: EnemyType): void {
    this.figures.add(x, z, -1, clampSpeed(speed), type ? TYPED[type] : ENEMY);
  }

  /** Advances and places all falling figures. Call after both sides reported theirs. */
  update(dt: number): void {
    const { figures, mesh, pose, dummy, axis, up } = this;
    figures.step(dt);
    const n = figures.active;
    mesh.count = n;
    mesh.visible = n > 0;
    if (n === 0) return;
    for (let i = 0; i < n; i++) {
      figures.pose(i, pose);
      // Topples around its middle, so the feet (the geometry's origin) swing the other way.
      dummy.quaternion.setFromAxisAngle(axis.set(pose.dirZ, 0, -pose.dirX), pose.angle);
      up.set(0, STAND_Y * pose.scale, 0).applyQuaternion(dummy.quaternion);
      dummy.position.set(pose.x - up.x, pose.y - up.y, pose.z - up.z);
      dummy.scale.setScalar(Math.max(1e-3, pose.scale));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, this.colors[figures.side(i)]!);
    }
    upload(mesh.instanceMatrix, n, this.matrixRange);
    upload(mesh.instanceColor!, n, this.colorRange);
  }
}

function clampSpeed(speed: number): number {
  return Math.max(-MAX_CARRY, Math.min(MAX_CARRY, speed));
}

/** Marks only the instances in use for upload; `range` is reused. */
function upload(attribute: THREE.InstancedBufferAttribute, count: number, range: { start: number; count: number }): void {
  range.count = count * attribute.itemSize;
  attribute.updateRanges[0] = range;
  attribute.needsUpdate = true;
}
