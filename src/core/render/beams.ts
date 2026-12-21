import * as THREE from 'three';
import { TARGET_Y } from './projectiles.ts';
import { EFFECT_ORDER, uploadFirst } from './instances.ts';

export const BEAM_POOL_SIZE = 40;
/** Seconds a beam stands before it has faded to nothing. */
export const BEAM_TIME = 0.2;
/** Targets of one beam that get a flash. */
export const MAX_FLASHES = 4;
/** Boxes per beam: glow, white core and the flashes. */
const BOXES = 2 + MAX_FLASHES;

const GLOW = new THREE.Color('#12e05a');
const FLASH = new THREE.Color('#5dffa0');
const CORE = new THREE.Color('#eafff0');
const GLOW_WIDTH = 0.13;
const CORE_WIDTH = 0.05;
const FLASH_SIZE = 0.28;

/**
 * Laser beams: there at once in their full length, right through all their
 * targets, with a flash at every hit. They start at the
 * army and move along with it while they fade. A fixed pool in one draw call
 * (none without beams), nothing allocated per frame.
 */
export class Beams {
  readonly mesh: THREE.InstancedMesh;
  /** Start relative to the army, end in scene coordinates. */
  private readonly offsetX = new Float32Array(BEAM_POOL_SIZE);
  private readonly offsetZ = new Float32Array(BEAM_POOL_SIZE);
  private readonly fromY = new Float32Array(BEAM_POOL_SIZE);
  private readonly toX = new Float32Array(BEAM_POOL_SIZE);
  private readonly toZ = new Float32Array(BEAM_POOL_SIZE);
  private readonly age = new Float32Array(BEAM_POOL_SIZE);
  /** Scene z of the flashes, `MAX_FLASHES` per beam. */
  private readonly flashZ = new Float32Array(BEAM_POOL_SIZE * MAX_FLASHES);
  private readonly flashes = new Uint8Array(BEAM_POOL_SIZE);
  private active = 0;

  private readonly matrixRange = { start: 0, count: 0 };
  private readonly colorRange = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();

  constructor() {
    const capacity = BEAM_POOL_SIZE * BOXES;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }), capacity);
    this.mesh.frustumCulled = false;
    // Shines through its targets, so it is seen to go through them; the numbers still come on top.
    this.mesh.renderOrder = EFFECT_ORDER;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, GLOW);
    this.dummy.rotation.order = 'YXZ';
  }

  /**
   * A beam from the place (offsetX, offsetZ) in the army at height `fromY` to
   * (toX, toZ). It flashes at the first `flashes` scene positions in `flashZ`.
   */
  add(offsetX: number, fromY: number, offsetZ: number, toX: number, toZ: number, flashZ: Readonly<Float32Array>, flashes: number): void {
    if (this.active === BEAM_POOL_SIZE) return;
    const i = this.active++;
    this.offsetX[i] = offsetX;
    this.fromY[i] = fromY;
    this.offsetZ[i] = offsetZ;
    this.toX[i] = toX;
    this.toZ[i] = toZ;
    this.age[i] = 0;
    this.flashes[i] = Math.min(MAX_FLASHES, flashes);
    for (let k = 0; k < this.flashes[i]!; k++) this.flashZ[i * MAX_FLASHES + k] = flashZ[k]!;
  }

  /** Advances the beams; `armyX`/`armyZ` are the army centre in scene coordinates. */
  update(dt: number, armyX: number, armyZ: number): void {
    let boxes = 0;
    let i = 0;
    while (i < this.active) {
      const t = this.age[i]! / BEAM_TIME;
      this.age[i]! += dt; // afterwards: every beam is seen in full strength for one frame
      if (t >= 1) {
        this.remove(i);
        continue;
      }
      const fade = 1 - t * t;
      const x = armyX + this.offsetX[i]!;
      const y = this.fromY[i]!;
      const z = armyZ + this.offsetZ[i]!;
      const dx = this.toX[i]! - x;
      const dy = TARGET_Y - y;
      const dz = this.toZ[i]! - z;
      const length = Math.hypot(dx, dy, dz);
      const { dummy } = this;
      const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
      const yaw = Math.atan2(dx, dz);
      dummy.rotation.set(pitch, yaw, 0);
      dummy.position.set(x + dx / 2, y + dy / 2, z + dz / 2);
      dummy.scale.set(GLOW_WIDTH * fade, GLOW_WIDTH * fade, length);
      this.box(boxes++, GLOW);
      for (let k = 0; k < this.flashes[i]!; k++) {
        const at = this.flashZ[i * MAX_FLASHES + k]!;
        const along = dz === 0 ? 1 : (at - z) / dz;
        if (along < 0) continue; // the army has run past it
        dummy.position.set(x + dx * along, y + dy * along, at);
        dummy.rotation.set(0, 0, Math.PI / 4 + t);
        dummy.scale.set(FLASH_SIZE * fade, FLASH_SIZE * fade, 0.04);
        this.box(boxes++, FLASH);
      }
      dummy.rotation.set(pitch, yaw, 0);
      dummy.position.set(x + dx / 2, y + dy / 2, z + dz / 2);
      dummy.scale.set(CORE_WIDTH * fade, CORE_WIDTH * fade, length);
      this.box(boxes++, CORE);
      i++;
    }
    this.mesh.count = boxes;
    if (boxes === 0) return;
    uploadFirst(this.mesh.instanceMatrix, boxes, this.matrixRange);
    uploadFirst(this.mesh.instanceColor!, boxes, this.colorRange);
  }

  clear(): void {
    this.active = 0;
    this.mesh.count = 0;
  }

  private box(index: number, color: THREE.Color): void {
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(index, this.dummy.matrix);
    this.mesh.setColorAt(index, color);
  }

  private remove(i: number): void {
    const last = --this.active;
    if (i === last) return;
    for (const a of this.moved) a[i] = a[last]!;
    this.flashZ.copyWithin(i * MAX_FLASHES, last * MAX_FLASHES, (last + 1) * MAX_FLASHES);
  }

  private readonly moved = [this.offsetX, this.offsetZ, this.fromY, this.toX, this.toZ, this.age, this.flashes];
}
