import type * as THREE from 'three';
import { CameraSweep, smoothstep } from '../logic/camera-sweep.ts';
import { createShake, resetShake, startShake, stepShake } from '../../../core/logic/shake.ts';
import { formationRadius } from '../../../core/logic/formation.ts';

/**
 * Camera that sits behind and above the army and looks down the track
 * (GDD "Steuerung und Kamera"). It zooms out as the army grows, so the
 * horde fits into the picture and the gates ahead stay visible.
 *
 * In the finale it swings briefly to the side onto the boss and back
 * (`sweepTo`, timing in logic/camera-sweep.ts).
 *
 * The math is pure (`armyZoom`, `damp`, `cameraPose`, `bossPose`,
 * `blendPose`) and tested; `CameraRig` only applies it to a Three.js
 * camera. Scene coordinates: the army runs towards −z.
 */

/** Camera offset from the army at zoom 1 (small army). */
export const BASE_HEIGHT = 7.5;
export const BASE_BACK = 8.5;
/** Point the camera looks at, ahead of the army at zoom 1. */
export const BASE_AHEAD = 6;
/** Formation radius (plus padding) that fits the picture at zoom 1. */
const FIT_RADIUS = 2.6;
const FIT_PADDING = 0.9;
/** Never zoom out further than this (above 300 figures the formation stops growing anyway). */
export const MAX_ZOOM = 3;
/** Share of the army's lateral position the camera follows. */
const FOLLOW_X = 0.4;
/** Damping rates in 1/s: zoom slowly, follow sideways quickly. */
export const ZOOM_RATE = 1.4;
export const FOLLOW_RATE = 7;

/**
 * Zoom factor for a formation of `radius`: 1 while the army fits the base
 * view, then growing linearly with the radius, capped at `MAX_ZOOM`.
 * The camera's distance to the army scales with this factor.
 */
export function armyZoom(radius: number): number {
  const zoom = (Math.max(0, radius) + FIT_PADDING) / FIT_RADIUS;
  return Math.min(MAX_ZOOM, Math.max(1, zoom));
}

/** Zoom factor for an army of `count` soldiers drawn `spacing` apart. */
export function zoomForArmy(count: number, spacing: number): number {
  return armyZoom(formationRadius(count, spacing));
}

/**
 * Moves `current` towards `target` with exponential damping: frame-rate
 * independent, never overshoots. `rate` is in 1/s (higher = faster).
 */
export function damp(current: number, target: number, rate: number, dt: number): number {
  if (dt <= 0) return current;
  return target + (current - target) * Math.exp(-rate * dt);
}

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

/** Camera position and look-at point for the army at (`x`, `armyZ`) and a zoom factor. */
export function cameraPose(x: number, armyZ: number, zoom: number, out: CameraPose): CameraPose {
  out.x = x;
  out.y = BASE_HEIGHT * zoom;
  out.z = armyZ + BASE_BACK * zoom;
  out.lookX = x;
  out.lookY = 0;
  out.lookZ = armyZ - BASE_AHEAD * zoom;
  return out;
}

/** Boss view: the camera stands this far beside the army, off the bridge … */
export const BOSS_SIDE = 7.5;
/** … this high … */
export const BOSS_HEIGHT = 4.6;
/** … level with the army's centre, so the whole boss fits with room around it (#110) … */
export const BOSS_AHEAD = 0;
/** … and looks at the HP number in front of the boss's chest: this high, this far before its middle. */
export const BOSS_LOOK_Y = 2.8;
export const BOSS_LOOK_FRONT = 1.2;

/**
 * Camera pose for the look at the boss at (`bossX`, `bossZ`): from the side,
 * low, next to the army at (`armyX`, `armyZ`), so the boss and its HP number
 * are big and wholly in the picture.
 */
export function bossPose(armyX: number, armyZ: number, bossX: number, bossZ: number, out: CameraPose): CameraPose {
  out.x = armyX + BOSS_SIDE;
  out.y = BOSS_HEIGHT;
  out.z = armyZ - BOSS_AHEAD;
  out.lookX = bossX;
  out.lookY = BOSS_LOOK_Y;
  out.lookZ = bossZ + BOSS_LOOK_FRONT;
  return out;
}

/** Stairs view (#34): the zoom at which all of the bonus stairs and their multipliers fit the picture. */
export const STAIRS_ZOOM = 2.4;
/** Seconds to swing over to it. */
const STAIRS_SWING = 0.9;

/** Camera pose for the bonus stairs around scene position (0, `y`, `z`): straight on, all steps in the picture. */
export function stairsPose(y: number, z: number, out: CameraPose): CameraPose {
  out.x = out.lookX = 0;
  out.y = y + 17;
  out.z = z + 21;
  out.lookY = y;
  out.lookZ = z;
  return out;
}

/** The hardest shake (#42) moves the picture by this share of the distance the camera looks: about 7 of 874 px. */
export const SHAKE_REACH = 0.008;

/** Linear blend of two poses (`w` 0 = `a`, 1 = `b`) into `out` (may be `a`). */
export function blendPose(a: CameraPose, b: CameraPose, w: number, out: CameraPose): CameraPose {
  out.x = a.x + (b.x - a.x) * w;
  out.y = a.y + (b.y - a.y) * w;
  out.z = a.z + (b.z - a.z) * w;
  out.lookX = a.lookX + (b.lookX - a.lookX) * w;
  out.lookY = a.lookY + (b.lookY - a.lookY) * w;
  out.lookZ = a.lookZ + (b.lookZ - a.lookZ) * w;
  return out;
}

/** Distance from the camera to the army at zoom 1. */
export const BASE_DISTANCE = Math.hypot(BASE_HEIGHT, BASE_BACK);

export class CameraRig {
  /** Current (smoothed) zoom factor; read it to scale things that should stay readable. */
  zoom: number;
  private x = 0;
  private readonly fogNear: number;
  private readonly fogFar: number;
  private readonly pose: CameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };
  private readonly bossView: CameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };
  private readonly sweep = new CameraSweep();
  private readonly stairsView: CameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };
  /** Seconds since the swing to the stairs began, −1 while there are none. */
  private sinceStairs = -1;
  private readonly shaking = createShake();
  private bossX = 0;
  private bossZ = 0;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly fog: THREE.Fog | null,
    private readonly spacing: number,
    armyCount: number,
  ) {
    this.zoom = zoomForArmy(armyCount, spacing);
    this.fogNear = fog?.near ?? 0;
    this.fogFar = fog?.far ?? 0;
  }

  /** Swings over to the boss at scene position (`x`, `z`) and back (finale entry). */
  sweepTo(x: number, z: number): void {
    this.bossX = x;
    this.bossZ = z;
    this.sweep.start();
  }

  /** Swings over to the bonus stairs around (0, `y`, `z`) and stays there. */
  showStairs(y: number, z: number): void {
    stairsPose(y, z, this.stairsView);
    this.sinceStairs = 0;
  }

  /** Something hit with `strength` (0 … 1): a short shake, throttled (core/logic/shake.ts). */
  shake(strength: number): void {
    startShake(this.shaking, strength);
  }

  /** Back to the army at once (level change). */
  cancelSweep(): void {
    resetShake(this.shaking);
    this.sweep.cancel();
    this.sinceStairs = -1;
  }

  /** Call once per frame after the army moved. `realDt`: a shake takes no part in slow motion. */
  update(dt: number, armyCount: number, armyX: number, armyZ: number, realDt = dt): void {
    const stairs = this.sinceStairs >= 0;
    this.zoom = damp(this.zoom, stairs ? STAIRS_ZOOM : zoomForArmy(armyCount, this.spacing), ZOOM_RATE, dt);
    this.x = damp(this.x, armyX * FOLLOW_X, FOLLOW_RATE, dt);
    const p = cameraPose(this.x, armyZ, this.zoom, this.pose);
    const w = this.sweep.step(dt);
    if (w > 0) blendPose(p, bossPose(this.x, armyZ, this.bossX, this.bossZ, this.bossView), w, p);
    if (stairs) {
      this.sinceStairs += dt;
      const w = this.sinceStairs / STAIRS_SWING;
      // Up first: after a very short fight the camera is still down beside the boss, where the stairs rise.
      const y = p.y + (this.stairsView.y - p.y) * smoothstep(2 * w);
      blendPose(p, this.stairsView, smoothstep(w), p);
      p.y = y;
    }
    // Position and target alike: the picture shifts a little, but never turns.
    stepShake(this.shaking, realDt);
    const reach = SHAKE_REACH * Math.hypot(p.x - p.lookX, p.y - p.lookY, p.z - p.lookZ);
    const dx = this.shaking.x * reach;
    const dy = this.shaking.y * reach;
    this.camera.position.set(p.x + dx, p.y + dy, p.z);
    this.camera.lookAt(p.lookX + dx, p.lookY + dy, p.lookZ);
    // Push the fog back by the extra distance, so the view ahead stays as clear.
    if (this.fog) {
      const extra = BASE_DISTANCE * (this.zoom - 1);
      this.fog.near = this.fogNear + extra;
      this.fog.far = this.fogFar + extra;
    }
  }
}
