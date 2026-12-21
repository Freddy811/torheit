import * as THREE from 'three';
import { createEdgeSqueeze, createSqueezeShape, squeezeShape, type EdgeSqueeze } from '../logic/edge-squeeze.ts';
import { MAX_FIGURES, visibleFigures } from '../logic/formation.ts';
import type { WeaponId } from '../logic/weapons.ts';
import { ARMY_FORMATION } from './army-view.ts';

/**
 * How one weapon's shots look. Shots are pure presentation: the damage comes
 * from the logic (`stepShooting` → `HitEvent`). Only a representative number
 * of shots is drawn: it grows with the army up to `peakPerSecond` (see
 * `visibleShotRate`), however many the army really fires.
 */
interface TracerStyle {
  /** Visible tracers per second of a full formation (`MAX_FIGURES` figures). */
  readonly peakPerSecond: number;
  /** Cross-section of the tracer. */
  readonly thickness: number;
  /** Length of the tracer along its flight direction. */
  readonly length: number;
  /** Flight speed in track units per second. */
  readonly speed: number;
  readonly color: THREE.Color;
}

/** Pistol: fat, slower yellow bolts, loosely spaced. Machine gun: a dense stream of thin, fast orange streaks. */
const PISTOL: TracerStyle = { peakPerSecond: 170, thickness: 0.15, length: 0.6, speed: 36, color: new THREE.Color('#ffe14d') };
const MACHINE_GUN: TracerStyle = { peakPerSecond: 600, thickness: 0.07, length: 1.1, speed: 55, color: new THREE.Color('#ff7a1a') };

/** Shotgun, rocket launcher and laser shoot like these two until they get looks of their own (#28). */
const STYLES: Readonly<Record<WeaponId, TracerStyle>> = {
  pistol: PISTOL,
  machineGun: MACHINE_GUN,
  shotgun: PISTOL,
  rocket: PISTOL,
  laser: MACHINE_GUN,
};

/**
 * Fixed pool size: the machine gun's peak stream over the full range (about
 * 300) plus the opening volley and pistol tracers still flying after a switch.
 */
export const SHOT_POOL_SIZE = 640;

/** Below 1 so that small armies already look busy; a lone soldier still shows every single shot. */
const RATE_GROWTH = 0.6;

/** Upper limit of visible tracers per second for an army of `armyCount` soldiers. */
export function visibleShotRate(weapon: WeaponId, armyCount: number): number {
  return STYLES[weapon].peakPerSecond * Math.pow(visibleFigures(armyCount) / MAX_FIGURES, RATE_GROWTH);
}

/** An army that has not fired for a moment opens with a volley worth this many seconds of its rate. */
const VOLLEY_TIME = 0.06;
/** Shots kept for the next frame when the visible rate is used up. */
const MAX_BACKLOG = 3;
/** Targets that can be shot at in one frame (shots spill over from a destroyed target to the next). */
const MAX_TARGETS = 8;

/**
 * Seconds a tracer of `weapon` needs for a path of `distance` track units.
 * Views use it to delay what they show until the shots land (`ImpactDelay`).
 */
export function shotFlightTime(weapon: WeaponId, distance: number): number {
  return Math.max(0.5, distance) / STYLES[weapon].speed;
}

const NO_SQUEEZE: Readonly<EdgeSqueeze> = createEdgeSqueeze();

/** Height at which shots leave the figures and hit the target. */
const MUZZLE_Y = 0.55;
/** In a crowd shots leave just above the heads instead, so those from the rear are not hidden by the figures in front. */
const CROWD_MUZZLE_Y = 1;
/** From this many figures on the army counts as a crowd (in between the height blends over). */
const CROWD_FIGURES = 20;
/** Share of the aim that follows the figure's own side (left shoots left) instead of chance. Keeps the stream wide. */
const AIM_BY_SIDE = 0.7;
const TARGET_Y = 0.6;

/**
 * Visible shots from the army to its target: a fixed pool drawn as one
 * InstancedMesh (one draw call). All state lives in preallocated typed
 * arrays; nothing is allocated per frame, and only the slots in use are
 * uploaded to the GPU.
 *
 * Coordinates are scene coordinates (the army runs towards −z).
 */
export class ShotsView {
  readonly mesh: THREE.InstancedMesh;

  // Per active tracer, packed into [0, active).
  private readonly fromX = new Float32Array(SHOT_POOL_SIZE);
  private readonly fromY = new Float32Array(SHOT_POOL_SIZE);
  private readonly fromZ = new Float32Array(SHOT_POOL_SIZE);
  private readonly toX = new Float32Array(SHOT_POOL_SIZE);
  private readonly toZ = new Float32Array(SHOT_POOL_SIZE);
  /** Progress along the path, 0 at the muzzle, 1 at the target. */
  private readonly progress = new Float32Array(SHOT_POOL_SIZE);
  /** Progress per second (speed ÷ path length). */
  private readonly rate = new Float32Array(SHOT_POOL_SIZE);
  private active = 0;

  /** Targets reported since the last `update`, packed into [0, targets). Scene coordinates. */
  private readonly targetX = new Float32Array(MAX_TARGETS);
  private readonly targetZ = new Float32Array(MAX_TARGETS);
  private readonly targetSpread = new Float32Array(MAX_TARGETS);
  /** Shots reported for the target but not shown. */
  private readonly targetShots = new Float32Array(MAX_TARGETS);
  private readonly targetFinal = new Uint8Array(MAX_TARGETS);
  private targets = 0;

  /** Tracers that may be shown now; refills at the visible rate. */
  private budget = 1;
  private seed = 1;

  private readonly matrixRange = { start: 0, count: 0 };
  private readonly colorRange = { start: 0, count: 0 };
  private readonly dummy = new THREE.Object3D();
  private readonly shape = createSqueezeShape();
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
   * `final` marks the shots that destroyed the target: at least one tracer is
   * then spawned in the next `update` regardless of the visible rate, from
   * the army centre straight at (x, z). No further tracers go to that target.
   *
   * Every tracer lands `shotFlightTime(weapon, distance from army centre)`
   * after it was spawned, whichever figure it came from. So the tracers land
   * together with the numbers of their `HitEvent`, and none is still under way
   * when the views show the target bursting.
   */
  fire(shots: number, targetX: number, targetZ: number, spread: number, final = false): void {
    // Shots left over from the last frame go along to the current target.
    const open = this.targets > 0 && this.targetFinal[this.targets - 1] === 0;
    if (!open) {
      if (this.targets === MAX_TARGETS) return;
      this.targetShots[this.targets++] = 0;
    }
    const i = this.targets - 1;
    this.targetShots[i]! += shots;
    this.targetX[i] = targetX;
    this.targetZ[i] = targetZ;
    this.targetSpread[i] = spread;
    this.targetFinal[i] = final ? 1 : 0;
  }

  /**
   * Advances tracers by `dt` and spawns new ones for the reported shots, at
   * most the army's visible rate. `armyX`/`armyZ` are the army centre in scene
   * coordinates, `armyCount` the soldiers (shots start at a random figure,
   * also while the army is drawn squeezed against the edge, #96).
   */
  update(dt: number, weapon: WeaponId, armyCount: number, armyX: number, armyZ: number, squeeze = NO_SQUEEZE): void {
    const rate = visibleShotRate(weapon, armyCount);
    this.budget = Math.min(this.budget + rate * dt, 1 + rate * Math.max(dt, VOLLEY_TIME));
    const activeBefore = this.active;
    squeezeShape(squeeze, ARMY_FORMATION.halfWidth(armyCount), this.shape);
    this.spawnReported(weapon, armyCount, armyX, armyZ);
    let colorsChanged = this.active !== activeBefore;

    let i = 0;
    while (i < this.active) {
      this.progress[i]! += this.rate[i]! * dt;
      if (this.progress[i]! >= 1) {
        this.remove(i);
        colorsChanged = true;
        continue; // slot i now holds the former last tracer
      }
      this.place(i);
      i++;
    }
    this.mesh.count = this.active;
    if (this.active === 0) return;
    uploadFirst(this.mesh.instanceMatrix, this.active, this.matrixRange);
    if (colorsChanged) uploadFirst(this.mesh.instanceColor!, this.active, this.colorRange);
  }

  /** Removes every tracer, e.g. on a restart. */
  clear(): void {
    this.active = 0;
    this.targets = 0;
    this.budget = 1;
    this.mesh.count = 0;
  }

  /** Spawns tracers for the targets reported since the last frame. */
  private spawnReported(weapon: WeaponId, armyCount: number, armyX: number, armyZ: number): void {
    const figures = visibleFigures(armyCount);
    const { width, length, shiftX } = this.shape;
    const halfWidth = ARMY_FORMATION.halfWidth(armyCount);
    const muzzleY = MUZZLE_Y + (CROWD_MUZZLE_Y - MUZZLE_Y) * Math.min(1, (figures - 1) / (CROWD_FIGURES - 1));
    let backlog = 0;
    for (let k = 0; k < this.targets && figures > 0; k++) {
      const x = this.targetX[k]!;
      const z = this.targetZ[k]!;
      const flightTime = shotFlightTime(weapon, Math.hypot(x - armyX, z - armyZ));
      let shots = this.targetShots[k]!;
      const final = this.targetFinal[k] === 1;
      if (final) {
        this.spawn(weapon, armyX + shiftX, muzzleY, armyZ, x, z, flightTime);
        shots -= 1;
      }
      while (shots >= 1 && this.budget >= 1) {
        shots -= 1;
        this.budget -= 1;
        ARMY_FORMATION.offset(Math.floor(this.random() * figures), armyCount, this.offset);
        const side = halfWidth > 0 ? (this.offset.x / halfWidth) * 0.5 : 0; // −0.5 … 0.5
        const aim = side * AIM_BY_SIDE + (this.random() - 0.5) * (1 - AIM_BY_SIDE);
        const tx = x + aim * this.targetSpread[k]!;
        this.spawn(weapon, armyX + shiftX + this.offset.x * width, muzzleY, armyZ + this.offset.z * length, tx, z, flightTime);
      }
      if (!final) backlog = Math.min(shots, MAX_BACKLOG);
    }
    // Only the last target can still be standing. A small backlog only: if it
    // drops out of sight, just a few more tracers fly.
    if (backlog > 0) {
      const last = this.targets - 1;
      this.targetX[0] = this.targetX[last]!;
      this.targetZ[0] = this.targetZ[last]!;
      this.targetSpread[0] = this.targetSpread[last]!;
      this.targetShots[0] = backlog;
      this.targetFinal[0] = 0;
      this.targets = 1;
    } else {
      this.targets = 0;
    }
  }

  /** Starts a tracer from (fx, fy, fz) to (tx, tz), scene coordinates. */
  private spawn(weapon: WeaponId, fx: number, fy: number, fz: number, tx: number, tz: number, flightTime: number): void {
    if (this.active === SHOT_POOL_SIZE) return; // pool full: shot stays invisible, damage is unaffected
    const i = this.active++;
    this.fromX[i] = fx;
    this.fromY[i] = fy;
    this.fromZ[i] = fz;
    this.toX[i] = tx;
    this.toZ[i] = tz;
    this.progress[i] = 0;
    this.rate[i] = 1 / flightTime;
    // Size and direction never change in flight; `place` only moves the tracer.
    const style = STYLES[weapon];
    this.dummy.rotation.set(0, Math.atan2(tx - fx, tz - fz), 0);
    this.dummy.scale.set(style.thickness, style.thickness, style.length);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.setColorAt(i, style.color);
  }

  /** Writes the position of tracer `i` into its instance matrix. */
  private place(i: number): void {
    const t = this.progress[i]!;
    const m = this.mesh.instanceMatrix.array;
    const o = i * 16 + 12; // translation column
    m[o] = this.fromX[i]! + (this.toX[i]! - this.fromX[i]!) * t;
    m[o + 1] = this.fromY[i]! + (TARGET_Y - this.fromY[i]!) * t;
    m[o + 2] = this.fromZ[i]! + (this.toZ[i]! - this.fromZ[i]!) * t;
  }

  /** Swaps the last active tracer into slot `i`. */
  private remove(i: number): void {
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
    this.mesh.instanceColor!.array.copyWithin(i * 3, last * 3, last * 3 + 3);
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

/**
 * Marks only the first `count` instances for upload instead of the whole
 * pool. `range` is reused; `addUpdateRange` would allocate one per call.
 */
function uploadFirst(attribute: THREE.InstancedBufferAttribute, count: number, range: { start: number; count: number }): void {
  range.count = count * attribute.itemSize;
  attribute.clearUpdateRanges();
  attribute.updateRanges.push(range);
  attribute.needsUpdate = true;
}
