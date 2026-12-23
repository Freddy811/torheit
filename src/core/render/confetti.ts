import * as THREE from 'three';
import { EFFECT_ORDER, uploadFirst } from './instances.ts';

/** Pieces of one burst, half of them from each post of the gate. */
export const CONFETTI_PER_BURST = 80;
/** Room for two bursts at once; a third takes the pieces of the oldest. */
export const CONFETTI_POOL_SIZE = 2 * CONFETTI_PER_BURST;
/** Seconds a piece flies at most. */
export const CONFETTI_TIME = 1.3;

const COLORS = ['#ffd60a', '#ff4d8d', '#35d07f', '#ffffff', '#b06bff', '#ff8a1f'].map((c) => new THREE.Color(c));
/** Speeds at scale 1: up, inwards, sideways and along the track. */
const UP = 7;
const UP_SPREAD = 4;
const INWARDS = 1.2;
const SPREAD = 1.6;
const GRAVITY = 13;
/** Paper soon falls no faster than this. */
const MAX_FALL = 3.2;
/** Share of its time in which a piece shrinks away. */
const SHRINK = 0.3;
const WIDTH = 0.2;
const LENGTH = 0.3;

/**
 * Confetti for a × gate (#41): shoots up from both posts, tumbles and flutters
 * down. A fixed pool in one draw call (none without confetti), nothing
 * allocated per frame. Like the explosions it never covers a number.
 */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  /** Per piece: x, y, z and their speeds. */
  private readonly pos = new Float32Array(3 * CONFETTI_POOL_SIZE);
  private readonly vel = new Float32Array(3 * CONFETTI_POOL_SIZE);
  private readonly age = new Float32Array(CONFETTI_POOL_SIZE).fill(CONFETTI_TIME);
  /** Its own share of `CONFETTI_TIME`, how fast it tumbles and its size. */
  private readonly time = new Float32Array(CONFETTI_POOL_SIZE);
  private readonly spin = new Float32Array(CONFETTI_POOL_SIZE);
  private readonly size = new Float32Array(CONFETTI_POOL_SIZE);
  private next = 0;
  private flying = false;
  private readonly range = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly random: () => number = Math.random) {
    // Not `transparent`, but writing no depth: drawn before the labels, which then lie over it.
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(WIDTH, LENGTH), material, CONFETTI_POOL_SIZE);
    // A place keeps its colour, so colours are uploaded only once.
    for (let i = 0; i < CONFETTI_POOL_SIZE; i++) this.mesh.setColorAt(i, COLORS[i % COLORS.length]!);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EFFECT_ORDER;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /**
   * A burst from the posts of a gate `width` wide around (x, z), scene
   * coordinates. `speed`: how fast the army runs along −z; the pieces fly along
   * for a while. `scale`: the camera's zoom, so it looks alike with a big army.
   */
  burst(x: number, z: number, width: number, speed: number, scale = 1): void {
    const { pos, vel, random } = this;
    this.flying = true;
    for (let n = 0; n < CONFETTI_PER_BURST; n++) {
      const i = this.next;
      this.next = (this.next + 1) % CONFETTI_POOL_SIZE;
      const side = n < CONFETTI_PER_BURST / 2 ? -1 : 1;
      const p = 3 * i;
      pos[p] = x + (side * width) / 2;
      pos[p + 1] = 0.6 + random() * 1.4;
      pos[p + 2] = z;
      vel[p] = (-side * INWARDS + (2 * random() - 1) * SPREAD) * scale;
      vel[p + 1] = (UP + random() * UP_SPREAD) * Math.sqrt(scale);
      vel[p + 2] = -speed * (0.7 + 0.6 * random()) + (2 * random() - 1) * SPREAD;
      this.age[i] = 0;
      this.time[i] = CONFETTI_TIME * (0.65 + 0.35 * random());
      this.spin[i] = (random() < 0.5 ? -1 : 1) * (6 + 8 * random());
      this.size[i] = (0.75 + 0.5 * random()) * Math.sqrt(scale);
    }
  }

  update(dt: number): void {
    if (!this.flying) return;
    const { mesh, dummy, pos, vel } = this;
    // Up to the last piece in the air; those in between that are gone have size 0.
    let count = 0;
    for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
      const time = this.time[i]!;
      if (this.age[i]! < time) this.age[i]! += dt;
      const age = this.age[i]!;
      if (age >= time) {
        dummy.scale.setScalar(0);
      } else {
        const p = 3 * i;
        vel[p + 1] = Math.max(-MAX_FALL, vel[p + 1]! - GRAVITY * dt);
        for (let a = 0; a < 3; a++) pos[p + a]! += vel[p + a]! * dt;
        dummy.position.fromArray(pos, p);
        const turn = i + this.spin[i]! * age;
        dummy.rotation.set(turn, i * 2.4, turn * 0.6);
        dummy.scale.setScalar(Math.max(1e-3, this.size[i]! * Math.min(1, (1 - age / time) / SHRINK)));
        count = i + 1;
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = count;
    mesh.visible = this.flying = count > 0;
    if (count > 0) uploadFirst(mesh.instanceMatrix, count, this.range);
  }
}
