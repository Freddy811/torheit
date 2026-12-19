import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ARMY_BLUE = '#2f6bff';
export const ENEMY_RED = '#e23b3b';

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
