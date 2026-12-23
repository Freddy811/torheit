import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { colored, merge } from './instances.ts';

export const ARMY_BLUE = '#2f6bff';
export const ENEMY_RED = '#e23b3b';
export const RUNNER_ORANGE = '#ff9d1f';
export const ARCHER_VIOLET = '#9a3df0';

/**
 * Low-poly figure without a face, the same for soldiers and enemies, standing
 * or falling: body, head and two legs, merged into one geometry. Feet at y = 0.
 */
export function createFigureGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.13, 0.17, 0.42, 6).translate(0, 0.47, 0);
  const head = new THREE.IcosahedronGeometry(0.13, 0).translate(0, 0.8, 0);
  const legL = new THREE.BoxGeometry(0.09, 0.26, 0.09).translate(-0.07, 0.13, 0);
  const legR = new THREE.BoxGeometry(0.09, 0.26, 0.09).translate(0.07, 0.13, 0);
  const parts = [body, head, legL, legR].map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(parts);
  for (const g of new Set([body, head, legL, legR, ...parts])) g.dispose();
  if (!merged) throw new Error('Could not build figure geometry');
  merged.computeVertexNormals();
  return merged;
}

const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);

/**
 * A runner (#46): thin and bent far forwards in a wide stride, with two ribbons
 * streaming behind the head. Like all enemies it looks along −z; with vertex colours.
 */
export function createRunnerGeometry(): THREE.BufferGeometry {
  const orange = new THREE.Color(RUNNER_ORANGE);
  const dark = new THREE.Color('#7a2f00');
  const ribbon = new THREE.Color('#fff2a0');
  return merge([
    colored(new THREE.CylinderGeometry(0.1, 0.08, 0.46, 5).rotateX(-0.6).translate(0, 0.56, -0.1), orange),
    colored(new THREE.IcosahedronGeometry(0.12, 0).translate(0, 0.86, -0.3), orange),
    // One leg far in front, the other far behind; the arms the other way round.
    colored(box(0.08, 0.44, 0.08).rotateX(0.75).translate(-0.06, 0.22, -0.16), dark),
    colored(box(0.08, 0.5, 0.08).rotateX(-0.95).translate(0.06, 0.22, 0.2), dark),
    colored(box(0.06, 0.32, 0.06).rotateX(1.1).translate(0.15, 0.62, -0.34), orange),
    colored(box(0.06, 0.32, 0.06).rotateX(-1.1).translate(-0.15, 0.6, 0.08), orange),
    colored(box(0.08, 0.05, 0.4).rotateX(0.35).translate(-0.06, 0.84, -0.02), ribbon),
    colored(box(0.08, 0.05, 0.3).rotateX(0.55).translate(0.06, 0.82, -0.07), ribbon),
  ]);
}

/**
 * An archer (#46): a long cloak and a pointed hood, and beside it a bow as tall
 * as the figure, pale so that it stands out against the cloak. Turned like `createRunnerGeometry`.
 */
export function createArcherGeometry(): THREE.BufferGeometry {
  const violet = new THREE.Color(ARCHER_VIOLET);
  const dark = new THREE.Color('#4b1590');
  const wood = new THREE.Color('#ffb81f');
  const string = new THREE.Color('#ffffff');
  // Half a ring standing upright, bulging away from the figure and squeezed to a flat arc.
  const bow = new THREE.TorusGeometry(0.54, 0.075, 4, 7, Math.PI).rotateZ(-Math.PI / 2).scale(0.55, 1, 1).translate(0.24, 0.62, -0.26);
  return merge([
    colored(new THREE.CylinderGeometry(0.11, 0.23, 0.68, 6).translate(0, 0.34, 0), violet),
    colored(new THREE.IcosahedronGeometry(0.12, 0).translate(0, 0.78, -0.03), violet),
    colored(new THREE.ConeGeometry(0.18, 0.44, 6).rotateX(0.2).translate(0, 0.98, 0.02), dark),
    colored(box(0.3, 0.07, 0.07).rotateY(0.6).translate(0.16, 0.6, -0.16), violet),
    colored(bow, wood),
    colored(box(0.03, 1.08, 0.03).translate(0.24, 0.62, -0.26), string),
  ]);
}
