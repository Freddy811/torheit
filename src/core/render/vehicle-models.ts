import * as THREE from 'three';
import { TANK_LENGTH, TANK_WIDTH, type VehicleKind } from '../logic/vehicles.ts';
import { ARMY_BLUE } from './figure.ts';
import { colored, merge } from './instances.ts';

/**
 * Low-poly tank and helicopter in the army's blue (#30), driving towards −z
 * like the army. Few, big shapes with dark tracks and light trim, so they
 * stand out from the soldiers around them.
 */

const BLUE = new THREE.Color(ARMY_BLUE);
const DEEP_BLUE = new THREE.Color('#1746b8');
const PALE_BLUE = new THREE.Color('#7fa8ff');
const LIGHT = new THREE.Color('#dfe9ff');
const DARK = new THREE.Color('#1f2636');
const GLASS = new THREE.Color('#9fe4ff');

const box = (color: THREE.Color, w: number, h: number, d: number, x: number, y: number, z: number) =>
  colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
/** A round bar along z. */
const bar = (color: THREE.Color, r: number, length: number, x: number, y: number, z: number) =>
  colored(new THREE.CylinderGeometry(r, r, length, 6).rotateX(Math.PI / 2).translate(x, y, z), color);

/** Tip of the tank's barrel, from the middle of its ground. */
export const TANK_MUZZLE = { y: 0.86, z: -1.25 } as const;
/** The helicopter's guns, from its middle: one on each side. */
export const HELICOPTER_MUZZLE = { x: 0.36, y: -0.2, z: -0.35 } as const;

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

/** Without its rotor (`createRotorGeometry`); the middle of the cabin at the origin. */
export function createHelicopterGeometry(): THREE.BufferGeometry {
  const parts = [
    colored(new THREE.IcosahedronGeometry(0.36, 1).scale(0.85, 0.9, 1.25), BLUE),
    colored(new THREE.IcosahedronGeometry(0.27, 1).scale(0.9, 0.85, 1).translate(0, 0.06, -0.26), GLASS),
    colored(new THREE.CylinderGeometry(0.05, 0.13, 0.85, 6).rotateX(Math.PI / 2).translate(0, 0.08, 0.75), BLUE),
    box(LIGHT, 0.06, 0.36, 0.2, 0, 0.22, 1.12), // tail fin
    box(LIGHT, 0.4, 0.05, 0.14, 0, 0.08, 1.02),
    box(DARK, 0.09, 0.14, 0.09, 0, 0.36, 0), // mast
  ];
  for (const side of [-1, 1]) {
    parts.push(
      bar(DARK, 0.035, 0.95, side * 0.25, -0.42, 0), // skids
      box(DARK, 0.04, 0.16, 0.04, side * 0.23, -0.34, -0.2),
      box(DARK, 0.04, 0.16, 0.04, side * 0.23, -0.34, 0.2),
      bar(DARK, 0.06, 0.4, side * HELICOPTER_MUZZLE.x, HELICOPTER_MUZZLE.y, HELICOPTER_MUZZLE.z + 0.2),
    );
  }
  return merge(parts);
}

/** Height of the rotor above the middle of the helicopter. */
export const ROTOR_Y = 0.45;

/** Two crossed blades with light tips, turning around y at the origin. */
export function createRotorGeometry(): THREE.BufferGeometry {
  const parts = [];
  for (const turn of [0, Math.PI / 2]) {
    parts.push(colored(new THREE.BoxGeometry(1.5, 0.03, 0.12).rotateY(turn), DARK));
    for (const side of [-1, 1]) parts.push(colored(new THREE.BoxGeometry(0.2, 0.035, 0.125).translate(side * 0.68, 0, 0).rotateY(turn), LIGHT));
  }
  return merge(parts);
}

/** The whole vehicle about 1 unit long around the origin, to float above a crate. */
export function createVehicleIcon(kind: VehicleKind): THREE.BufferGeometry {
  if (kind === 'tank') return createTankGeometry().translate(0, -0.45, 0.15).scale(0.8, 0.8, 0.8);
  const body = createHelicopterGeometry();
  const rotor = createRotorGeometry().translate(0, ROTOR_Y, 0);
  return merge([body, rotor]).translate(0, 0, -0.3).scale(0.75, 0.75, 0.75);
}
