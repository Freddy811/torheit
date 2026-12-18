import type * as THREE from 'three';
import { formationRadius } from '../logic/formation.ts';

/**
 * Camera that sits behind and above the army and looks down the track
 * (GDD "Steuerung und Kamera"). It zooms out as the army grows, so the
 * horde fits into the picture and the gates ahead stay visible.
 *
 * The math is pure (`armyZoom`, `damp`, `cameraPose`) and tested; `CameraRig`
 * only applies it to a Three.js camera. Scene coordinates: the army runs
 * towards −z.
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

/** Distance from the camera to the army at zoom 1. */
export const BASE_DISTANCE = Math.hypot(BASE_HEIGHT, BASE_BACK);

export class CameraRig {
  /** Current (smoothed) zoom factor; read it to scale things that should stay readable. */
  zoom: number;
  private x = 0;
  private readonly fogNear: number;
  private readonly fogFar: number;
  private readonly pose: CameraPose = { x: 0, y: 0, z: 0, lookX: 0, lookY: 0, lookZ: 0 };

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

  /** Call once per frame after the army moved. */
  update(dt: number, armyCount: number, armyX: number, armyZ: number): void {
    this.zoom = damp(this.zoom, zoomForArmy(armyCount, this.spacing), ZOOM_RATE, dt);
    this.x = damp(this.x, armyX * FOLLOW_X, FOLLOW_RATE, dt);
    const p = cameraPose(this.x, armyZ, this.zoom, this.pose);
    this.camera.position.set(p.x, p.y, p.z);
    this.camera.lookAt(p.lookX, p.lookY, p.lookZ);
    // Push the fog back by the extra distance, so the view ahead stays as clear.
    if (this.fog) {
      const extra = BASE_DISTANCE * (this.zoom - 1);
      this.fog.near = this.fogNear + extra;
      this.fog.far = this.fogFar + extra;
    }
  }
}
