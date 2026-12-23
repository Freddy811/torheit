import * as THREE from 'three';
import { TANK_LENGTH, TANK_WIDTH } from '../logic/tanks.ts';
import { ARMY_BLUE } from './figure.ts';
import { colored, merge } from './instances.ts';

/**
 * Low-poly tank in the army's blue (#30), driving towards −z
 * like the army. Few, big shapes with dark tracks and light trim, so it
 * stands out from the soldiers around it.
 */

const BLUE = new THREE.Color(ARMY_BLUE);
const DEEP_BLUE = new THREE.Color('#1746b8');
const PALE_BLUE = new THREE.Color('#7fa8ff');
const LIGHT = new THREE.Color('#dfe9ff');
const DARK = new THREE.Color('#1f2636');

const box = (color: THREE.Color, w: number, h: number, d: number, x: number, y: number, z: number) =>
  colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
/** A round bar along z. */
const bar = (color: THREE.Color, r: number, length: number, x: number, y: number, z: number) =>
  colored(new THREE.CylinderGeometry(r, r, length, 6).rotateX(Math.PI / 2).translate(x, y, z), color);

/** Tip of the tank's barrel, from the middle of its ground. */
export const TANK_MUZZLE = { y: 0.86, z: -1.25 } as const;
/** Hull and tracks cover exactly the ground the logic has it on (`TANK_WIDTH` × `TANK_LENGTH`); only the barrel reaches further. */
export function createTankGeometry(): THREE.BufferGeometry {
  const w = TANK_WIDTH;
  const l = TANK_LENGTH;
  const track = 0.26;
  const parts = [
    box(DEEP_BLUE, w - 2 * track + 0.1, 0.34, l - 0.08, 0, 0.42, 0),
    box(BLUE, w, 0.08, l - 0.1, 0, 0.5, 0), // guards over the tracks
    colored(new THREE.CylinderGeometry(0.27, 0.38, 0.32, 8).translate(0, 0.74, 0.06), PALE_BLUE),
    colored(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8).translate(0, 0.94, 0.12), LIGHT), // hatch
    bar(DARK, 0.08, 1.05, 0, TANK_MUZZLE.y - 0.06, -0.72),
    bar(LIGHT, 0.11, 0.16, 0, TANK_MUZZLE.y - 0.06, TANK_MUZZLE.z + 0.08),
  ];
  for (const side of [-1, 1]) {
    const x = (side * (w - track)) / 2;
    parts.push(box(DARK, track, 0.3, l, x, 0.27, 0), box(DARK, track, 0.14, l - 0.3, x, 0.07, 0));
  }
  return merge(parts);
}

/** The whole tank about 1 unit long around the origin, to float above a crate. */
export function createTankIcon(): THREE.BufferGeometry {
  return createTankGeometry().translate(0, -0.45, 0.15).scale(0.8, 0.8, 0.8);
}
