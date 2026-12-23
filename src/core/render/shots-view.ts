import * as THREE from 'three';
import { createEdgeSqueeze, createSqueezeShape, squeezeShape, type EdgeSqueeze } from '../logic/edge-squeeze.ts';
import { MAX_FIGURES, visibleFigures } from '../logic/formation.ts';
import type { Shooter } from '../logic/sound-cues.ts';
import { WEAPONS, type WeaponId } from '../logic/weapons.ts';
import { ARMY_FORMATION } from './army-view.ts';
import { Explosions } from './explosions.ts';
import { colored, merge } from './instances.ts';
import { Projectiles } from './projectiles.ts';

/**
 * How one weapon's shots look. Shots are pure presentation: the damage comes
 * from the logic (`stepShooting` → `HitEvent`). Only a representative number
 * of shots is drawn: it grows with the army up to `peakPerSecond` (see
 * `visibleShotRate`), however many the army really fires.
 */
interface TracerStyle {
  /** Visible shots per second of a full formation (`MAX_FIGURES` figures). */
  readonly peakPerSecond: number;
  /** Cross-section of the tracer. */
  readonly thickness: number;
  /** Length of the tracer along its flight direction. */
  readonly length: number;
  /** Flight speed in track units per second. */
  readonly speed: number;
  readonly color: THREE.Color;
}

/**
 * Pistol: fat, slower yellow bolts, loosely spaced. Submachine gun: the same
 * yellow, but smaller, faster and three times as many. Machine gun: a dense
 * stream of thin, fast orange streaks. Rocket: few, slow rockets (a model of
 * their own) that explode.
 *
 * The peaks leave room for twice the fire rate (upgrades, #36): a lone soldier
 * still shows every shot, and a big army never shows more than its peak.
 */
const STYLES: Readonly<Record<WeaponId, TracerStyle>> = {
  pistol: { peakPerSecond: 170, thickness: 0.15, length: 0.6, speed: 36, color: new THREE.Color('#ffe14d') },
  mp: { peakPerSecond: 420, thickness: 0.09, length: 0.6, speed: 46, color: new THREE.Color('#ffe14d') },
  machineGun: { peakPerSecond: 600, thickness: 0.07, length: 1.1, speed: 55, color: new THREE.Color('#ff7a1a') },
  rocket: { peakPerSecond: 62, thickness: 1, length: 1, speed: 30, color: new THREE.Color('#ffffff') },
};

/** Tank: a fat, glowing shell (a model of its own), slower than anything else. */
const SHELL_SPEED = 26;
/** Far more than are ever in flight. */
export const SHELL_POOL_SIZE = 16;
/** Radius of its explosion: far wider than a rocket's, and more so the more soldiers the shell is worth. */
const SHELL_BLAST = 1.6;
const SHELL_BLAST_GROWTH = 0.5;
const SHELL_BLAST_MAX = 3.4;

export function shellBlast(soldiers: number): number {
  return Math.min(SHELL_BLAST_MAX, SHELL_BLAST + SHELL_BLAST_GROWTH * Math.log10(Math.max(1, soldiers)));
}

function speedOf(shooter: Shooter): number {
  return shooter === 'tank' ? SHELL_SPEED : STYLES[shooter].speed;
}

/**
 * Fixed pool size: the machine gun's peak stream over the full range (about
 * 300) plus the opening volley and pistol tracers still flying after a switch.
 */
export const SHOT_POOL_SIZE = 640;
export const ROCKET_POOL_SIZE = 64;

/** Below 1 so that small armies already look busy; a lone soldier still shows every single shot. */
const RATE_GROWTH = 0.6;

/** Upper limit of visible shots per second for an army of `armyCount` soldiers. */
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
 * Seconds a tracer of `shooter` needs for a path of `distance` track units.
 * Views use it to delay what they show until the shots land (`ImpactDelay`).
 */
export function shotFlightTime(shooter: Shooter, distance: number): number {
  return Math.max(0.5, distance) / speedOf(shooter);
}

/**
 * How far away a target `distance` ahead that comes closer at `closing` units
 * per second is met by a shot of `shooter`: where a rocket or shell has to explode.
 */
export function meetingDistance(shooter: Shooter, distance: number, closing: number): number {
  return distance / (1 + closing / speedOf(shooter));
}

/** Dark green rocket with an orange nose and fins, a flame and a trail of smoke; the nose at the origin, flying along +z. */
function createRocketGeometry(): THREE.BufferGeometry {
  const body = new THREE.Color('#3d4a38');
  const accent = new THREE.Color('#ff5a1f');
  const along = (g: THREE.BufferGeometry, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  return merge([
    colored(along(new THREE.ConeGeometry(0.13, 0.26, 6), -0.13), accent),
    colored(along(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 6), -0.51), body),
    colored(new THREE.BoxGeometry(0.46, 0.04, 0.18).translate(0, 0, -0.68), accent),
    colored(new THREE.BoxGeometry(0.04, 0.46, 0.18).translate(0, 0, -0.68), accent),
    colored(along(new THREE.ConeGeometry(0.11, 0.45, 6).rotateX(Math.PI), -0.98), new THREE.Color('#ffd23c')),
    colored(along(new THREE.ConeGeometry(0.1, 1.1, 5).rotateX(Math.PI), -1.6), new THREE.Color('#f4f4f4')),
  ]);
}

/** Dark round with a glowing band and a long, hot tail; the nose at the origin, flying along +z. */
function createShellGeometry(): THREE.BufferGeometry {
  const along = (g: THREE.BufferGeometry, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  return merge([
    colored(new THREE.IcosahedronGeometry(0.24, 1).scale(1, 1, 1.3).translate(0, 0, -0.3), new THREE.Color('#1f2636')),
    colored(along(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 8), -0.42), new THREE.Color('#ffd23c')),
    colored(along(new THREE.ConeGeometry(0.2, 1.1, 6).rotateX(Math.PI), -1.05), new THREE.Color('#ffae1a')),
  ]);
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

/**
 * Visible shots from the army to its target, all from fixed pools; nothing
 * is allocated per frame. One draw call for the tracers, two for rockets and
 * explosions, one for the shells of tanks, whose explosions share the others';
 * a pool with nothing to show costs none.
 *
 * Coordinates are scene coordinates (the army runs towards −z).
 */
export class ShotsView {
  readonly group = new THREE.Group();
  readonly tracers = new Projectiles(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), SHOT_POOL_SIZE, true);
  readonly rockets = new Projectiles(
    createRocketGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    ROCKET_POOL_SIZE,
  );
  readonly shells = new Projectiles(createShellGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), SHELL_POOL_SIZE);
  readonly explosions = new Explosions();
  private readonly explode = (x: number, z: number): void => this.explosions.add(x, z, WEAPONS.rocket.blastRadius);
  private readonly explodeShell = (x: number, z: number): void => this.explosions.add(x, z, this.shellRadius);
  private shellRadius = SHELL_BLAST;

  /** Targets reported since the last `update`, packed into [0, targets). Scene coordinates. */
  private readonly targetX = new Float32Array(MAX_TARGETS);
  private readonly targetZ = new Float32Array(MAX_TARGETS);
  private readonly targetSpread = new Float32Array(MAX_TARGETS);
  /** Shots reported for the target but not shown. */
  private readonly targetShots = new Float32Array(MAX_TARGETS);
  private readonly targetFinal = new Uint8Array(MAX_TARGETS);
  private targets = 0;
  /** Shots that may be shown now; refills at the visible rate. */
  private budget = 1;
  private seed = 1;

  private readonly shape = createSqueezeShape();
  private readonly offset = { x: 0, z: 0 };

  constructor() {
    this.group.add(this.tracers.mesh, this.rockets.mesh, this.shells.mesh, this.explosions.mesh);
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

  /** A tank's shell from its muzzle (scene coordinates) to (tx, tz), where it explodes after `flightTime`. */
  shell(from: Readonly<THREE.Vector3Like>, tx: number, tz: number, flightTime: number): void {
    this.shells.spawn(from.x, from.y, from.z, tx, tz, flightTime);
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
    squeezeShape(squeeze, ARMY_FORMATION.halfWidth(armyCount), this.shape);
    this.spawnReported(weapon, armyCount, armyX, armyZ);
    this.tracers.update(dt);
    this.rockets.update(dt, this.explode);
    this.shellRadius = shellBlast(armyCount);
    this.shells.update(dt, this.explodeShell);
    this.explosions.update(dt);
  }

  /** Removes every shot, e.g. on a restart. */
  clear(): void {
    this.targets = 0;
    this.budget = 1;
    this.tracers.clear();
    this.rockets.clear();
    this.shells.clear();
    this.explosions.clear();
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
      const distance = Math.hypot(x - armyX, z - armyZ);
      const flightTime = shotFlightTime(weapon, distance);
      let shots = this.targetShots[k]!;
      const final = this.targetFinal[k] === 1;
      if (final) {
        this.launch(weapon, armyX, armyZ, shiftX, muzzleY, 0, x, z, flightTime);
        shots--;
      }
      while (shots >= 1 && this.budget >= 1) {
        shots--;
        this.budget -= 1;
        ARMY_FORMATION.offset(Math.floor(this.random() * figures), armyCount, this.offset);
        const side = halfWidth > 0 ? (this.offset.x / halfWidth) * 0.5 : 0; // −0.5 … 0.5
        const aim = side * AIM_BY_SIDE + (this.random() - 0.5) * (1 - AIM_BY_SIDE);
        const tx = x + aim * this.targetSpread[k]!;
        this.launch(weapon, armyX, armyZ, shiftX + this.offset.x * width, muzzleY, this.offset.z * length, tx, z, flightTime);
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

  /** Shows one shot from the place (ox, oz) in the army to (tx, tz), scene coordinates. */
  private launch(weapon: WeaponId, armyX: number, armyZ: number, ox: number, y: number, oz: number, tx: number, tz: number, flightTime: number): void {
    const x = armyX + ox;
    const z = armyZ + oz;
    if (weapon === 'rocket') {
      this.rockets.spawn(x, y, z, tx, tz, flightTime);
      return;
    }
    const { thickness, length, color } = STYLES[weapon];
    this.tracers.spawn(x, y, z, tx, tz, flightTime, thickness, length, color);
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
