import * as THREE from 'three';
import type { VehicleKind } from '../logic/vehicles.ts';
import type { BoostKind, WeaponId } from '../logic/weapons.ts';
import { colored, merge } from './instances.ts';

/**
 * The weapons, vehicles and upgrades as symbols (#28, #30, #27): flat silhouettes for gates and crates, drawn
 * into the glyph atlas of the number labels, and low-poly models that float
 * above the crates (vehicles: vehicle-models.ts).
 */

/** One character per weapon, from the private use area. `NumberLabels` draws it like any other, twice as wide as high. */
export const WEAPON_ICONS: Readonly<Record<WeaponId, string>> = {
  pistol: '\ue001',
  machineGun: '\ue002',
  shotgun: '\ue003',
  rocket: '\ue004',
  laser: '\ue005',
  mp: '\ue00b',
};

/** The same for the vehicles. */
export const VEHICLE_ICONS: Readonly<Record<VehicleKind, string>> = { tank: '\ue006', helicopter: '\ue007' };

/** The same for the upgrades from crates: double arrow, explosion, crosshair. */
export const BOOST_ICONS: Readonly<Record<BoostKind, string>> = { fireRate: '\ue008', damage: '\ue009', range: '\ue00a' };

/** What rises above the army with the percentage. */
export const BOOST_LABELS: Readonly<Record<BoostKind, string>> = { fireRate: 'FEUERRATE', damage: 'SCHADEN', range: 'REICHWEITE' };

/** Names on the crates, short enough for their front. */
export const VEHICLE_LABELS: Readonly<Record<VehicleKind, string>> = { tank: 'PANZER', helicopter: 'HELI' };

export type IconId = WeaponId | VehicleKind | BoostKind;
export const ICONS: Readonly<Record<IconId, string>> = { ...WEAPON_ICONS, ...VEHICLE_ICONS, ...BOOST_ICONS };

/** Corners x0, y0, x1, y1 …; x from 0 to 2, y from 0 (top) to 1. */
type Polygon = readonly number[];

/** Corners of a star with `points` tips around (1, 0.5). */
function star(points: number, outer: number, inner: number): number[] {
  return Array.from({ length: 2 * points }, (_, i) => {
    const a = (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    return [1 + r * Math.sin(a), 0.5 - r * Math.cos(a)];
  }).flat();
}

/** A ring around (1, 0.5) in quarters that overlap a little, so no seam shows. */
function ring(outer: number, inner: number): number[][] {
  const steps = 6;
  const arc = (from: number, r: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + (i / steps) * (Math.PI / 2 + 0.05);
      return [1 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
    });
  return [0, 1, 2, 3].map((q) => [...arc((q * Math.PI) / 2, outer), ...arc((q * Math.PI) / 2, inner).reverse()].flat());
}

/** The weapons and vehicles point to the right. Few, thick shapes: on a phone a gate far away is only some 40 px wide. */
const SHAPES: Readonly<Record<IconId, readonly Polygon[]>> = {
  // A slide over a short, slanted grip.
  pistol: [
    [0.5, 0.2, 1.55, 0.2, 1.55, 0.46, 1.08, 0.46, 1.02, 0.62, 0.86, 0.62, 0.78, 0.9, 0.46, 0.9, 0.58, 0.46, 0.5, 0.46],
  ],
  // Compact: a short body and barrel, a long straight magazine in front of the grip.
  mp: [
    [0.42, 0.22, 1.3, 0.22, 1.3, 0.3, 1.62, 0.3, 1.62, 0.42, 1.3, 0.42, 1.3, 0.5, 0.42, 0.5],
    [0.96, 0.5, 1.18, 0.5, 1.18, 0.96, 0.96, 0.96],
    [0.52, 0.5, 0.74, 0.5, 0.68, 0.8, 0.46, 0.8],
  ],
  // Stock, body, thin barrel, a curved magazine and a sight.
  machineGun: [
    [0.12, 0.34, 0.5, 0.3, 1.25, 0.3, 1.25, 0.38, 1.88, 0.38, 1.88, 0.5, 1.25, 0.5, 1.25, 0.56, 0.5, 0.56, 0.12, 0.68],
    [0.88, 0.56, 1.14, 0.56, 1.24, 0.92, 0.98, 0.92],
    [0.54, 0.56, 0.72, 0.56, 0.64, 0.84, 0.46, 0.84],
    [0.8, 0.16, 1.02, 0.16, 1.02, 0.3, 0.8, 0.3],
  ],
  // Bent stock, two long barrels one above the other, a fat pump.
  shotgun: [
    [0.12, 0.56, 0.56, 0.28, 0.8, 0.28, 0.8, 0.52, 0.62, 0.54, 0.22, 0.84, 0.12, 0.84],
    [0.8, 0.27, 1.88, 0.27, 1.88, 0.37, 0.8, 0.37],
    [0.8, 0.42, 1.88, 0.42, 1.88, 0.52, 0.8, 0.52],
    [1.08, 0.52, 1.5, 0.52, 1.5, 0.68, 1.08, 0.68],
  ],
  // The rocket itself: nose, body, fins and flame.
  rocket: [
    [0.62, 0.34, 1.36, 0.34, 1.62, 0.4, 1.82, 0.5, 1.62, 0.6, 1.36, 0.66, 0.62, 0.66],
    [0.62, 0.34, 0.52, 0.1, 0.72, 0.1, 0.98, 0.34],
    [0.62, 0.66, 0.52, 0.9, 0.72, 0.9, 0.98, 0.66],
    [0.5, 0.38, 0.12, 0.5, 0.5, 0.62],
  ],
  // A stubby ray gun, its beam and the flash where it hits.
  laser: [
    [0.14, 0.26, 0.74, 0.26, 0.92, 0.38, 0.92, 0.5, 0.74, 0.6, 0.46, 0.6, 0.4, 0.88, 0.14, 0.88, 0.22, 0.6, 0.14, 0.6],
    [1.02, 0.39, 1.5, 0.39, 1.5, 0.49, 1.02, 0.49],
    [1.62, 0.08, 1.69, 0.33, 1.92, 0.44, 1.69, 0.55, 1.62, 0.8, 1.55, 0.55, 1.32, 0.44, 1.55, 0.33],
  ],
  // Tracks, turret and a long barrel.
  tank: [
    [0.1, 0.64, 0.3, 0.52, 1.6, 0.52, 1.82, 0.64, 1.66, 0.88, 0.26, 0.88],
    [0.46, 0.52, 0.56, 0.22, 1.08, 0.22, 1.2, 0.52],
    [1.08, 0.29, 1.92, 0.29, 1.92, 0.41, 1.08, 0.41],
  ],
  // Rotor and mast over a round cabin with a long tail, skids below.
  helicopter: [
    [0.92, 0.36, 1.38, 0.36, 1.74, 0.58, 1.6, 0.76, 0.96, 0.76, 0.78, 0.58],
    [0.95, 0.4, 0.2, 0.42, 0.2, 0.52, 0.85, 0.62],
    [0.1, 0.24, 0.26, 0.24, 0.34, 0.5, 0.2, 0.54],
    [1.1, 0.16, 1.24, 0.16, 1.24, 0.4, 1.1, 0.4],
    [0.46, 0.08, 1.88, 0.08, 1.88, 0.19, 0.46, 0.19],
    [0.84, 0.84, 1.66, 0.84, 1.66, 0.93, 0.84, 0.93],
  ],
  // Points up, so its turning model never points back.
  fireRate: [
    [1, 0.05, 1.5, 0.35, 1.5, 0.57, 1, 0.27, 0.5, 0.57, 0.5, 0.35],
    [1, 0.43, 1.5, 0.73, 1.5, 0.95, 1, 0.65, 0.5, 0.95, 0.5, 0.73],
  ],
  damage: [star(8, 0.45, 0.24)],
  range: [
    ...ring(0.33, 0.23),
    [0.95, 0.04, 1.05, 0.04, 1.05, 0.38, 0.95, 0.38],
    [0.95, 0.62, 1.05, 0.62, 1.05, 0.96, 0.95, 0.96],
    [0.54, 0.45, 0.88, 0.45, 0.88, 0.55, 0.54, 0.55],
    [1.12, 0.45, 1.46, 0.45, 1.46, 0.55, 1.12, 0.55],
  ],
};

/** Draws the silhouette into a cell twice as wide as high, its top left corner at (left, top): `fill` with a dark `outline`. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  icon: IconId,
  left: number,
  top: number,
  height: number,
  fill: string,
  outline: string,
  outlineWidth: number,
): void {
  // First all outlines, then all fillings: the parts become one shape.
  for (const pass of ['outline', 'fill'] as const) {
    ctx.strokeStyle = outline;
    ctx.fillStyle = fill;
    ctx.lineWidth = outlineWidth;
    for (const shape of SHAPES[icon]) {
      ctx.beginPath();
      for (let i = 0; i < shape.length; i += 2) {
        const x = left + shape[i]! * height;
        const y = top + shape[i + 1]! * height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      if (pass === 'outline') ctx.stroke();
      else ctx.fill();
    }
  }
}

const DARK = new THREE.Color('#2b2f38');
const ORANGE = new THREE.Color('#ff7a1a');
const YELLOW = new THREE.Color('#ffd23c');
const WOOD = new THREE.Color('#a5562a');
const OLIVE = new THREE.Color('#5f7a4a');
const WHITE = new THREE.Color('#f2f4f8');
const GREEN = new THREE.Color('#12e05a');
const TURQUOISE = new THREE.Color('#12c4b4');

const box = (color: THREE.Color, w: number, h: number, d: number, x: number, y: number, tilt = 0) =>
  colored(new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, 0), color);
/** A round bar along x. */
const rod = (color: THREE.Color, r: number, length: number, x: number, y: number, rEnd = r) =>
  colored(new THREE.CylinderGeometry(rEnd, r, length, 6).rotateZ(-Math.PI / 2).translate(x, y, 0), color);

/** The parts of the models: about 1 unit long along x, centred on the origin. */
const MODELS: Readonly<Record<WeaponId | BoostKind, () => THREE.BufferGeometry[]>> = {
  pistol: () => [
    box(DARK, 0.7, 0.2, 0.16, 0.05, 0.08),
    box(YELLOW, 0.2, 0.36, 0.14, -0.2, -0.16, -0.25),
    box(DARK, 0.14, 0.1, 0.06, -0.02, -0.06),
  ],
  mp: () => [
    box(DARK, 0.52, 0.22, 0.16, 0, 0.06),
    rod(DARK, 0.055, 0.24, 0.36, 0.08),
    box(YELLOW, 0.12, 0.42, 0.1, 0.1, -0.22), // magazine
    box(DARK, 0.12, 0.26, 0.12, -0.18, -0.15, -0.2), // grip
  ],
  machineGun: () => [
    box(DARK, 0.5, 0.2, 0.16, -0.05, 0),
    rod(DARK, 0.05, 0.55, 0.45, 0.03),
    rod(ORANGE, 0.085, 0.24, 0.3, 0.03),
    box(DARK, 0.3, 0.14, 0.12, -0.42, -0.02), // stock
    box(DARK, 0.09, 0.22, 0.1, -0.12, -0.18, -0.3), // grip
    box(ORANGE, 0.12, 0.26, 0.1, 0.08, -0.2), // magazine
  ],
  shotgun: () => [
    box(WOOD, 0.42, 0.18, 0.13, -0.42, -0.07, 0.35), // stock
    box(DARK, 0.26, 0.2, 0.16, -0.12, 0.02),
    rod(DARK, 0.06, 0.72, 0.36, 0.08),
    rod(DARK, 0.06, 0.72, 0.36, -0.03),
    box(WOOD, 0.26, 0.14, 0.2, 0.28, -0.08), // pump
  ],
  rocket: () => [
    rod(OLIVE, 0.14, 0.85, -0.12, 0),
    rod(ORANGE, 0.17, 0.28, 0.44, 0, 0.01), // the rocket's nose
    rod(DARK, 0.2, 0.12, -0.55, 0, 0.14),
    box(DARK, 0.09, 0.24, 0.1, -0.02, -0.24),
  ],
  laser: () => [
    box(WHITE, 0.5, 0.24, 0.2, -0.2, 0.02),
    box(WHITE, 0.13, 0.28, 0.13, -0.3, -0.2, -0.25),
    rod(GREEN, 0.07, 0.42, 0.24, 0.02),
    rod(WHITE, 0.13, 0.05, 0.16, 0.02),
    rod(WHITE, 0.11, 0.05, 0.3, 0.02),
    colored(new THREE.IcosahedronGeometry(0.11, 0).translate(0.5, 0.02, 0), GREEN),
  ],
  fireRate: () =>
    [-0.2, 0.16].flatMap((y) => [
      box(YELLOW, 0.5, 0.17, 0.2, -0.17, y, Math.PI / 5),
      box(YELLOW, 0.5, 0.17, 0.2, 0.17, y, -Math.PI / 5),
    ]),
  damage: () => [
    colored(new THREE.IcosahedronGeometry(0.27, 0), YELLOW),
    ...Array.from({ length: 8 }, (_, i) =>
      colored(new THREE.ConeGeometry(0.12, 0.3, 4).translate(0, 0.37, 0).rotateZ((i * Math.PI) / 4), ORANGE),
    ),
    ...[1, -1].map((side) => colored(new THREE.ConeGeometry(0.12, 0.3, 4).translate(0, 0.37, 0).rotateX((side * Math.PI) / 2), ORANGE)),
  ],
  range: () => [
    colored(new THREE.TorusGeometry(0.34, 0.07, 4, 16), TURQUOISE),
    box(DARK, 0.1, 0.3, 0.1, 0, 0.36),
    box(DARK, 0.1, 0.3, 0.1, 0, -0.36),
    box(DARK, 0.3, 0.1, 0.1, 0.36, 0),
    box(DARK, 0.3, 0.1, 0.1, -0.36, 0),
    colored(new THREE.IcosahedronGeometry(0.09, 0), ORANGE),
  ],
};

/** The model of a weapon or an upgrade. */
export function createIconModel(id: WeaponId | BoostKind): THREE.BufferGeometry {
  return merge(MODELS[id]());
}
