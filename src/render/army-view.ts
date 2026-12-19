import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArmyTrail, tailOffset, trailOffset, type ArmyTrail } from '../logic/army-trail.ts';
import { createEdgeSqueeze, createSqueezeShape, squeezeShape, type EdgeSqueeze } from '../logic/edge-squeeze.ts';
import { MAX_FIGURES, formationFor, visibleFigures } from '../logic/formation.ts';

/** Distance between neighbouring figures in the formation. */
export const FORMATION_SPACING = 0.55;
/**
 * The army formation never reaches further sideways than this from its
 * centre, so a big horde still fits on the 7-wide bridge with room to steer
 * (#14). Bigger armies pack tighter and grow longer instead.
 */
export const ARMY_MAX_HALF_WIDTH = 2.2;
/** The army's layout, shared by the figures, the shots and the collision. */
export const ARMY_FORMATION = formationFor(FORMATION_SPACING, ARMY_MAX_HALF_WIDTH);

/** How fast figures glide to their place, in 1/s. */
const CLOSE_RATE = 5;
/** New figures start this much further out than their place. */
const SPAWN_OUT = 1.3;

const NO_SQUEEZE: Readonly<EdgeSqueeze> = createEdgeSqueeze();
const NO_TRAIL: Readonly<ArmyTrail> = createArmyTrail();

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
 * in the army formation and bobbing as they run.
 *
 * Figures glide to their place instead of jumping: when soldiers fall, a
 * random figure disappears and the outermost one moves in to fill its gap;
 * new soldiers appear outside and move in. Pushed against the edge, the whole
 * army is drawn squeezed (#96); while steering, its rear trails a little
 * (#102). No allocations per frame.
 */
export class ArmyView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly target = { x: 0, z: 0 };
  /** Current offset of each drawn figure from the army centre. */
  private readonly posX = new Float32Array(MAX_FIGURES);
  private readonly posZ = new Float32Array(MAX_FIGURES);
  private readonly shape = createSqueezeShape();
  /** Formation half-width, following the army size as softly as the figures do. */
  private halfWidth = 0;
  /** The same for its half-length. */
  private halfLength = 0;
  /** Figures currently drawn. */
  private shown = 0;
  private seed = 0x2545f491;

  constructor() {
    const material = new THREE.MeshLambertMaterial({ color: '#2f6bff', flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, MAX_FIGURES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Figures currently drawn (follows the army size, see `update`). */
  get figures(): number {
    return this.shown;
  }

  /** How far the drawn army's middle is off its x, because it is squeezed (#96). */
  get shiftX(): number {
    return this.shape.shiftX;
  }

  /** `edge`: no figure is drawn further sideways than ±edge on the track. */
  update(
    armySize: number,
    x: number,
    z: number,
    time: number,
    dt = 1 / 60,
    squeeze = NO_SQUEEZE,
    trail = NO_TRAIL,
    edge = Infinity,
  ): void {
    const n = visibleFigures(armySize);
    // Losses: a random figure falls, the outermost one takes over its place.
    while (this.shown > n) {
      const last = --this.shown;
      const j = Math.floor(this.random() * (last + 1));
      this.posX[j] = this.posX[last]!;
      this.posZ[j] = this.posZ[last]!;
    }
    // Gains: new figures appear outside their place.
    while (this.shown < n) {
      const i = this.shown++;
      ARMY_FORMATION.offset(i, armySize, this.target);
      this.posX[i] = Math.max(-ARMY_MAX_HALF_WIDTH, Math.min(ARMY_MAX_HALF_WIDTH, this.target.x * SPAWN_OUT));
      this.posZ[i] = this.target.z * SPAWN_OUT;
    }

    const t = 1 - Math.exp(-CLOSE_RATE * Math.max(0, dt));
    this.halfWidth += (ARMY_FORMATION.halfWidth(armySize) - this.halfWidth) * t;
    this.halfLength += (ARMY_FORMATION.halfLength(armySize) - this.halfLength) * t;
    squeezeShape(squeeze, this.halfWidth, this.shape);
    const { width, length, shiftX, figureWidth, figureHeight } = this.shape;
    this.dummy.scale.set(figureWidth, figureHeight, 1);
    const tail = tailOffset(trail, this.halfLength);
    this.mesh.count = n;
    for (let i = 0; i < n; i++) {
      ARMY_FORMATION.offset(i, armySize, this.target);
      const px = (this.posX[i] = this.posX[i]! + (this.target.x - this.posX[i]!) * t);
      const pz = (this.posZ[i] = this.posZ[i]! + (this.target.z - this.posZ[i]!) * t);
      const phase = time * 12 + i * 1.7;
      // The army runs towards −z, so the rear is at positive pz.
      const drawnX = x + shiftX + px * width + trailOffset(tail, pz, this.halfLength);
      this.dummy.position.set(Math.max(-edge, Math.min(edge, drawnX)), Math.abs(Math.sin(phase)) * 0.08, z + pz * length);
      this.dummy.rotation.set(-0.15, 0, Math.sin(phase) * 0.08);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Deterministic pseudo-random number in [0, 1) (xorshift). */
  private random(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }
}
