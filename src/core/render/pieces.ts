import * as THREE from 'three';
import { EFFECT_ORDER, uploadFirst } from './instances.ts';

export interface PieceMotion {
  readonly gravity: number;
  /** They fall no faster than this. Default: no limit. */
  readonly maxFall?: number;
  /** Share of its time in which a piece shrinks away. */
  readonly shrink: number;
  /** Height at which they land and soon lie still. Default: they fall on. */
  readonly ground?: number;
}

/** How soon a piece on the ground stops sliding (1/s). */
const GROUND_DRAG = 30;

/**
 * Small pieces that fly, tumble and shrink away: confetti (#41) and the
 * splinters of crates (#42). A fixed pool in one draw call (none without
 * pieces), nothing allocated per frame. A new piece takes the place of the
 * oldest. Like the explosions they never cover a number.
 */
export class Pieces {
  readonly mesh: THREE.InstancedMesh;
  /** Per piece: x, y, z and their speeds. */
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly time: Float32Array;
  /** Its angle and how fast it tumbles. */
  private readonly turn: Float32Array;
  private readonly spin: Float32Array;
  private readonly size: Float32Array;
  private next = 0;
  private flying = false;
  private readonly range = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();

  /** `material` must be neither `transparent` nor write depth: then it is drawn before the labels, which lie over it. */
  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly capacity: number,
    private readonly motion: PieceMotion,
  ) {
    this.pos = new Float32Array(3 * capacity);
    this.vel = new Float32Array(3 * capacity);
    this.age = new Float32Array(capacity);
    this.time = new Float32Array(capacity);
    this.turn = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EFFECT_ORDER;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Throws a piece from (x, y, z) with that speed for `time` seconds. Returns its place, e.g. to colour it. */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, time: number, spin: number, size: number): number {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    const p = 3 * i;
    this.pos[p] = x;
    this.pos[p + 1] = y;
    this.pos[p + 2] = z;
    this.vel[p] = vx;
    this.vel[p + 1] = vy;
    this.vel[p + 2] = vz;
    this.age[i] = 0;
    this.time[i] = time;
    this.turn[i] = i;
    this.spin[i] = spin;
    this.size[i] = size;
    this.flying = true;
    return i;
  }

  update(dt: number): void {
    if (!this.flying) return;
    const { mesh, dummy, pos, vel, motion } = this;
    const { gravity, maxFall = Infinity, shrink, ground = -Infinity } = motion;
    // Up to the last piece in the air; those in between that are gone have size 0.
    let count = 0;
    for (let i = 0; i < this.capacity; i++) {
      const time = this.time[i]!;
      if (this.age[i]! < time) this.age[i]! += dt;
      const age = this.age[i]!;
      if (age >= time) {
        dummy.scale.setScalar(0);
      } else {
        const p = 3 * i;
        vel[p + 1] = Math.max(-maxFall, vel[p + 1]! - gravity * dt);
        for (let a = 0; a < 3; a++) pos[p + a]! += vel[p + a]! * dt;
        if (pos[p + 1]! <= ground) {
          const slide = Math.exp(-GROUND_DRAG * dt);
          pos[p + 1] = ground;
          vel[p]! *= slide;
          vel[p + 1] = 0;
          vel[p + 2]! *= slide;
        } else {
          this.turn[i]! += this.spin[i]! * dt;
        }
        const turn = this.turn[i]!;
        dummy.position.fromArray(pos, p);
        dummy.rotation.set(turn, i * 2.4, turn * 0.6);
        dummy.scale.setScalar(Math.max(1e-3, this.size[i]! * Math.min(1, (1 - age / time) / shrink)));
        count = i + 1;
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = count;
    mesh.visible = this.flying = count > 0;
    if (count > 0) uploadFirst(mesh.instanceMatrix, count, this.range);
  }

  clear(): void {
    this.age.fill(0);
    this.time.fill(0);
    this.flying = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
