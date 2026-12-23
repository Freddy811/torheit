import * as THREE from 'three';
import { EFFECT_ORDER, colored, merge, uploadFirst } from './instances.ts';

/** Drawn at once; more would only be a blur. */
export const EXPLOSION_POOL_SIZE = 32;
/** Seconds an explosion is on screen: short, so the target stays visible under steady fire. */
export const EXPLOSION_TIME = 0.36;
/** Share of that time in which it grows to its full radius. */
const GROW = 0.35;

/** Size at `t` (0 … 1 of its time) as a share of its radius: bursts open, then collapses. Never above 1. */
export function explosionSize(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  if (t < GROW) return 1 - (1 - t / GROW) ** 3;
  return 1 - ((t - GROW) / (1 - GROW)) ** 3;
}

/** Radius 1, centre on the ground: a see-through orange dome with a bright core, and a ring on the ground that marks the radius. */
function createExplosionGeometry(): THREE.BufferGeometry {
  const parts = [
    colored(new THREE.RingGeometry(0.84, 1, 20).rotateX(-Math.PI / 2).translate(0, 0.06, 0), new THREE.Color('#fff3c4'), 0.95),
    colored(new THREE.IcosahedronGeometry(0.42, 0).translate(0, 0.45, 0), new THREE.Color('#fff0a0'), 0.95),
    colored(new THREE.IcosahedronGeometry(0.92, 1).scale(1, 0.85, 1).translate(0, 0.2, 0), new THREE.Color('#ff7a1a'), 0.5),
  ];
  return merge(parts);
}

/**
 * The blasts of rockets, as big as the real blast radius, and of shells. A fixed pool in one
 * draw call (none while nothing explodes), nothing allocated per frame.
 */
export class Explosions {
  readonly mesh: THREE.InstancedMesh;
  private readonly x = new Float32Array(EXPLOSION_POOL_SIZE);
  private readonly z = new Float32Array(EXPLOSION_POOL_SIZE);
  private readonly radius = new Float32Array(EXPLOSION_POOL_SIZE);
  private readonly age = new Float32Array(EXPLOSION_POOL_SIZE);
  private active = 0;
  private readonly range = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();

  constructor() {
    // Custom blending on a material that is not `transparent`: drawn with the
    // solid objects (see EFFECT_ORDER) instead of after the labels.
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.CustomBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(createExplosionGeometry(), material, EXPLOSION_POOL_SIZE);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EFFECT_ORDER;
    this.mesh.count = 0;
  }

  /** An explosion of `radius` on the ground at (x, z), scene coordinates. If the pool is full, the oldest makes way. */
  add(x: number, z: number, radius: number): void {
    let i = this.active;
    if (i === EXPLOSION_POOL_SIZE) {
      i = 0;
      for (let k = 1; k < this.active; k++) if (this.age[k]! > this.age[i]!) i = k;
    } else {
      this.active++;
    }
    this.x[i] = x;
    this.z[i] = z;
    this.radius[i] = radius;
    this.age[i] = 0;
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.active) {
      this.age[i]! += dt;
      if (this.age[i]! >= EXPLOSION_TIME) {
        const last = --this.active;
        this.x[i] = this.x[last]!;
        this.z[i] = this.z[last]!;
        this.radius[i] = this.radius[last]!;
        this.age[i] = this.age[last]!;
        continue;
      }
      this.dummy.position.set(this.x[i]!, 0, this.z[i]!);
      this.dummy.rotation.y = this.x[i]! * 7 + this.z[i]!; // not all alike
      this.dummy.scale.setScalar(Math.max(1e-3, this.radius[i]! * explosionSize(this.age[i]! / EXPLOSION_TIME)));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      i++;
    }
    this.mesh.count = this.active;
    if (this.active > 0) uploadFirst(this.mesh.instanceMatrix, this.active, this.range);
  }

  clear(): void {
    this.active = 0;
    this.mesh.count = 0;
  }
}
