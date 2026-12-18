import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_FIGURES, formationOffset, visibleFigures } from '../logic/formation.ts';

/** Distance between neighbouring figures in the formation. */
export const FORMATION_SPACING = 0.55;

/** Low-poly figure without a face: body, head and two legs, merged into one geometry. */
function createFigureGeometry(): THREE.BufferGeometry {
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

/**
 * Draws the army as one InstancedMesh (one draw call), with figures standing
 * in a spiral formation and bobbing as they run.
 */
export class ArmyView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly offset = { x: 0, z: 0 };

  constructor() {
    const material = new THREE.MeshLambertMaterial({ color: '#2f6bff', flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, MAX_FIGURES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(armySize: number, x: number, z: number, time: number): void {
    const n = visibleFigures(armySize);
    this.mesh.count = n;
    for (let i = 0; i < n; i++) {
      formationOffset(i, FORMATION_SPACING, this.offset);
      const phase = time * 12 + i * 1.7;
      this.dummy.position.set(x + this.offset.x, Math.abs(Math.sin(phase)) * 0.08, z + this.offset.z);
      this.dummy.rotation.set(-0.15, 0, Math.sin(phase) * 0.08);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
