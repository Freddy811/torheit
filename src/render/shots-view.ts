import * as THREE from 'three';
import { formationOffset, visibleFigures } from '../logic/formation.ts';
import type { WeaponId } from '../logic/weapons.ts';
import { FORMATION_SPACING } from './army-view.ts';

/**
 * How one weapon's shots look. Shots are pure presentation: the damage comes
 * from the logic (`stepShooting` → `HitEvent`). Only a representative number
 * of shots is drawn: at most `maxPerSecond`, however many the army fires.
 */
interface TracerStyle {
  /** Upper limit of visible tracers per second. */
  readonly maxPerSecond: number;
  /** Cross-section of the tracer. */
  readonly thickness: number;
  /** Length of the tracer along its flight direction. */
  readonly length: number;
  /** Flight speed in track units per second. */
  readonly speed: number;
  readonly color: THREE.Color;
}

/** Pistol: few, fat, slow yellow bolts. Machine gun: a dense stream of thin, fast orange streaks. */
const STYLES: Readonly<Record<WeaponId, TracerStyle>> = {
  pistol: { maxPerSecond: 8, thickness: 0.14, length: 0.45, speed: 24, color: new THREE.Color('#ffe14d') },
  machineGun: { maxPerSecond: 45, thickness: 0.06, length: 1.1, speed: 42, color: new THREE.Color('#ff7a1a') },
};

/** Fixed pool size: enough for the machine gun's stream over the full range. */
export const SHOT_POOL_SIZE = 64;

/**
 * Seconds a tracer of `weapon` needs for a path of `distance` track units.
 * Views use it to delay what they show until the shots land (`ImpactDelay`).
 */
export function shotFlightTime(weapon: WeaponId, distance: number): number {
  return Math.max(0.5, distance) / STYLES[weapon].speed;
}

/** Height at which shots leave the figures and hit the target. */
const MUZZLE_Y = 0.55;
const TARGET_Y = 0.6;

/**
 * Visible shots from the army to its target: a fixed pool drawn as one
 * InstancedMesh (one draw call). All state lives in preallocated typed
 * arrays; nothing is allocated per frame.
 *
 * Coordinates are scene coordinates (the army runs towards −z).
 */
export class ShotsView {
  readonly mesh: THREE.InstancedMesh;

  // Per active tracer, packed into [0, active).
  private readonly fromX = new Float32Array(SHOT_POOL_SIZE);
  private readonly fromZ = new Float32Array(SHOT_POOL_SIZE);
  private readonly toX = new Float32Array(SHOT_POOL_SIZE);
  private readonly toZ = new Float32Array(SHOT_POOL_SIZE);
  /** Progress along the path, 0 at the muzzle, 1 at the target. */
  private readonly progress = new Float32Array(SHOT_POOL_SIZE);
  /** Progress per second (speed ÷ path length). */
  private readonly rate = new Float32Array(SHOT_POOL_SIZE);
  private readonly style = new Uint8Array(SHOT_POOL_SIZE); // 0 pistol, 1 machine gun
  private active = 0;

  /** Shots reported by the logic but not yet shown. */
  private pending = 0;
  /** Seconds until the next tracer may be shown. */
  private cooldown = 0;
  private seed = 1;
  /** Where the latest reported shots went (scene coordinates) and the target's width. */
  private targetX = 0;
  private targetZ = 0;
  private targetSpread = 0;
  /** A final shot waits to be spawned (see `fire`), and where it goes. */
  private finalPending = false;
  private finalX = 0;
  private finalZ = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly offset = { x: 0, z: 0 };

  constructor() {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.mesh = new THREE.InstancedMesh(geometry, material, SHOT_POOL_SIZE);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Creates the instance colour buffer once, up front.
    for (let i = 0; i < SHOT_POOL_SIZE; i++) this.mesh.setColorAt(i, STYLES.pistol.color);
  }

  /**
   * Reports shots the logic fired this step at a target (from a `HitEvent`):
   * scene position `x`/`z`, lateral `spread` of the target.
   *
   * `final` marks the shots that destroyed the target: one tracer is then
   * spawned in the next `update` regardless of the visible rate, from the
   * army centre straight at (x, z), so it lands exactly after
   * `shotFlightTime(weapon, distance from army centre)`, when the views show
   * the target bursting. No further tracers go to that target.
   */
  fire(shots: number, targetX: number, targetZ: number, spread: number, final = false): void {
    if (final) {
      this.finalPending = true;
      this.finalX = targetX;
      this.finalZ = targetZ;
      this.pending = 0;
      return;
    }
    // A small backlog only: once the target is gone, just a few more tracers fly.
    this.pending = Math.min(this.pending + shots, 3);
    this.targetX = targetX;
    this.targetZ = targetZ;
    this.targetSpread = spread;
  }

  /**
   * Advances tracers by `dt` and spawns new ones for pending shots, at most
   * the weapon's visible rate. `armyX`/`armyZ` are the army centre in scene
   * coordinates, `armyCount` the soldiers (shots start at a random figure).
   */
  update(dt: number, weapon: WeaponId, armyCount: number, armyX: number, armyZ: number): void {
    const style = STYLES[weapon];
    const interval = 1 / style.maxPerSecond;

    this.cooldown = Math.max(this.cooldown - dt, -interval);
    const figures = visibleFigures(armyCount);
    if (this.finalPending && figures > 0) {
      this.finalPending = false;
      this.spawn(weapon, armyX, armyZ, this.finalX, this.finalZ);
    }
    while (this.pending >= 1 && this.cooldown <= 0 && figures > 0) {
      this.pending -= 1;
      this.cooldown += interval;
      formationOffset(Math.floor(this.random() * figures), FORMATION_SPACING, this.offset);
      const tx = this.targetX + (this.random() - 0.5) * this.targetSpread;
      this.spawn(weapon, armyX + this.offset.x, armyZ + this.offset.z, tx, this.targetZ);
    }
    if (figures === 0) {
      this.pending = 0;
      this.finalPending = false;
    }

    let i = 0;
    while (i < this.active) {
      this.progress[i]! += this.rate[i]! * dt;
      if (this.progress[i]! >= 1) {
        this.remove(i);
        continue; // slot i now holds the former last tracer
      }
      this.place(i);
      i++;
    }
    this.mesh.count = this.active;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Removes every tracer, e.g. on a restart. */
  clear(): void {
    this.active = 0;
    this.pending = 0;
    this.finalPending = false;
    this.cooldown = 0;
    this.mesh.count = 0;
  }

  /** Starts a tracer from (fx, fz) to (tx, tz), scene coordinates. */
  private spawn(weapon: WeaponId, fx: number, fz: number, tx: number, tz: number): void {
    if (this.active === SHOT_POOL_SIZE) return; // pool full: shot stays invisible, damage is unaffected
    const i = this.active++;
    this.fromX[i] = fx;
    this.fromZ[i] = fz;
    this.toX[i] = tx;
    this.toZ[i] = tz;
    this.progress[i] = 0;
    const style = STYLES[weapon];
    this.rate[i] = 1 / shotFlightTime(weapon, Math.hypot(tx - fx, tz - fz));
    this.style[i] = weapon === 'pistol' ? 0 : 1;
    this.mesh.setColorAt(i, style.color);
  }

  private place(i: number): void {
    const style = this.style[i] === 0 ? STYLES.pistol : STYLES.machineGun;
    const t = this.progress[i]!;
    const dx = this.toX[i]! - this.fromX[i]!;
    const dz = this.toZ[i]! - this.fromZ[i]!;
    this.dummy.position.set(this.fromX[i]! + dx * t, MUZZLE_Y + (TARGET_Y - MUZZLE_Y) * t, this.fromZ[i]! + dz * t);
    this.dummy.rotation.set(0, Math.atan2(dx, dz), 0);
    this.dummy.scale.set(style.thickness, style.thickness, style.length);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
  }

  /** Swaps the last active tracer into slot `i`. */
  private remove(i: number): void {
    const last = --this.active;
    if (i === last) return;
    this.fromX[i] = this.fromX[last]!;
    this.fromZ[i] = this.fromZ[last]!;
    this.toX[i] = this.toX[last]!;
    this.toZ[i] = this.toZ[last]!;
    this.progress[i] = this.progress[last]!;
    this.rate[i] = this.rate[last]!;
    this.style[i] = this.style[last]!;
    this.mesh.setColorAt(i, this.style[i] === 0 ? STYLES.pistol.color : STYLES.machineGun.color);
  }

  /** Small deterministic PRNG (mulberry32-style), allocation-free. */
  private random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
