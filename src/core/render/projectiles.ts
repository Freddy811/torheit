import * as THREE from 'three';
import { uploadFirst } from './instances.ts';

/** Height at which everything in flight lands. */
export const TARGET_Y = 0.6;

/**
 * A fixed pool of things that fly in a straight line and are gone when they
 * land, drawn as one InstancedMesh (one draw call, none while nothing flies).
 * All state lives in preallocated typed arrays; nothing is allocated per
 * frame, and only the slots in use are uploaded to the GPU.
 *
 * Coordinates are scene coordinates (the army runs towards −z). The geometry
 * points along +z.
 */
export class Projectiles {
  readonly mesh: THREE.InstancedMesh;
  /** In flight now, packed into [0, active). */
  active = 0;

  private readonly fromX: Float32Array;
  private readonly fromY: Float32Array;
  private readonly fromZ: Float32Array;
  private readonly toX: Float32Array;
  private readonly toZ: Float32Array;
  /** Progress along the path, 0 at the muzzle, 1 at the target. */
  private readonly progress: Float32Array;
  /** Progress per second (speed ÷ path length). */
  private readonly rate: Float32Array;
  /** Something started or landed since the last upload of the colours. */
  private colorsChanged = false;

  private readonly matrixRange = { start: 0, count: 0 };
  private readonly colorRange = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();

  /** `tinted`: every projectile gets a colour of its own in `spawn`. */
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number, tinted = false) {
    this.fromX = new Float32Array(capacity);
    this.fromY = new Float32Array(capacity);
    this.fromZ = new Float32Array(capacity);
    this.toX = new Float32Array(capacity);
    this.toZ = new Float32Array(capacity);
    this.progress = new Float32Array(capacity);
    this.rate = new Float32Array(capacity);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Creates the instance colour buffer once, up front.
    if (tinted) this.mesh.setColorAt(0, new THREE.Color('#ffffff'));
  }

  /**
   * Starts one from (fx, fy, fz) to (tx, tz), where it lands after
   * `flightTime` seconds. If the pool is full it stays invisible.
   */
  spawn(fx: number, fy: number, fz: number, tx: number, tz: number, flightTime: number, thickness = 1, length = 1, color?: THREE.Color): void {
    if (this.active === this.capacity) return;
    const i = this.active++;
    this.fromX[i] = fx;
    this.fromY[i] = fy;
    this.fromZ[i] = fz;
    this.toX[i] = tx;
    this.toZ[i] = tz;
    this.progress[i] = 0;
    this.rate[i] = 1 / flightTime;
    // Size and direction never change in flight; `place` only moves it.
    this.dummy.rotation.set(Math.atan2(fy - TARGET_Y, Math.hypot(tx - fx, tz - fz)), Math.atan2(tx - fx, tz - fz), 0, 'YXZ');
    this.dummy.scale.set(thickness, thickness, length);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    if (color) this.mesh.setColorAt(i, color);
    this.colorsChanged = true;
  }

  /** Advances everything by `dt`; `onLand` is called with the place where one lands. */
  update(dt: number, onLand?: (x: number, z: number) => void): void {
    let i = 0;
    while (i < this.active) {
      this.progress[i]! += this.rate[i]! * dt;
      if (this.progress[i]! >= 1) {
        onLand?.(this.toX[i]!, this.toZ[i]!);
        this.remove(i);
        continue; // slot i now holds the former last one
      }
      this.place(i);
      i++;
    }
    this.mesh.count = this.active;
    if (this.active === 0) return;
    uploadFirst(this.mesh.instanceMatrix, this.active, this.matrixRange);
    if (this.colorsChanged && this.mesh.instanceColor) uploadFirst(this.mesh.instanceColor, this.active, this.colorRange);
    this.colorsChanged = false;
  }

  clear(): void {
    this.active = 0;
    this.mesh.count = 0;
  }

  /** Writes the position of `i` into its instance matrix. */
  private place(i: number): void {
    const t = this.progress[i]!;
    const m = this.mesh.instanceMatrix.array;
    const o = i * 16 + 12; // translation column
    m[o] = this.fromX[i]! + (this.toX[i]! - this.fromX[i]!) * t;
    m[o + 1] = this.fromY[i]! + (TARGET_Y - this.fromY[i]!) * t;
    m[o + 2] = this.fromZ[i]! + (this.toZ[i]! - this.fromZ[i]!) * t;
  }

  /** Swaps the last one into slot `i`. */
  private remove(i: number): void {
    this.colorsChanged = true;
    const last = --this.active;
    if (i === last) return;
    this.fromX[i] = this.fromX[last]!;
    this.fromY[i] = this.fromY[last]!;
    this.fromZ[i] = this.fromZ[last]!;
    this.toX[i] = this.toX[last]!;
    this.toZ[i] = this.toZ[last]!;
    this.progress[i] = this.progress[last]!;
    this.rate[i] = this.rate[last]!;
    this.mesh.instanceMatrix.array.copyWithin(i * 16, last * 16, last * 16 + 16);
    this.mesh.instanceColor?.array.copyWithin(i * 3, last * 3, last * 3 + 3);
  }
}
