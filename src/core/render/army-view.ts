import * as THREE from 'three';
import { createArmyTrail, tailOffset, trailOffset, type ArmyTrail } from '../logic/army-trail.ts';
import { createEdgeSqueeze, createSqueezeShape, squeezeShape, type EdgeSqueeze } from '../logic/edge-squeeze.ts';
import { FORMATION_SPACING, MAX_FIGURES, formationFor, visibleFigures } from '../logic/formation.ts';
import { createRandom } from '../logic/random.ts';
import { closeGap, pickFront } from '../logic/ranks.ts';
import type { FallingView } from './falling-view.ts';
import { ARMY_BLUE, createFigureGeometry } from './figure.ts';

export { FORMATION_SPACING };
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
/**
 * An army of more than `MAX_FIGURES` stays at full strength on screen when it
 * loses soldiers. This many times its share of the figures fall then, so that
 * a few percent are still worth looking at, and others move in from outside.
 * Not beyond `CROWD_LOSSES_MAX` of them in one frame, unless as many really fell (a boss strike).
 */
const CROWD_LOSSES = 3;
const CROWD_LOSSES_MAX = 0.1;

const NO_SQUEEZE: Readonly<EdgeSqueeze> = createEdgeSqueeze();
const NO_TRAIL: Readonly<ArmyTrail> = createArmyTrail();

/**
 * Draws the army as one InstancedMesh (one draw call), with figures standing
 * in the army formation and bobbing as they run.
 *
 * Figures glide to their place instead of jumping: when soldiers fall, figures
 * mostly near the front topple over (`falling`, #111) and those behind move up;
 * new soldiers appear outside and move in. Pushed against the edge, the whole
 * formation is drawn squeezed, its figures keep their shape (#96); while steering, its rear trails a little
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
  /** Army size in the last `update`, and the part of a figure still to fall for its losses. */
  private size = 0;
  private unseen = 0;
  /** Scene z in the last `update` (NaN: none yet). */
  private lastZ = NaN;
  private readonly random = createRandom(0x2545f491);

  constructor() {
    const material = new THREE.MeshLambertMaterial({ color: ARMY_BLUE, flatShading: true });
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

  /** Forgets the figures, so the next `update` starts a new army instead of showing losses. */
  reset(): void {
    this.shown = 0;
    this.size = 0;
    this.unseen = 0;
    this.halfWidth = 0;
    this.halfLength = 0;
    this.lastZ = NaN;
  }

  /**
   * `edge`: no figure is drawn further sideways than ±edge on the track.
   * `falling`: shows the soldiers lost since the last call falling over.
   */
  update(
    armySize: number,
    x: number,
    z: number,
    time: number,
    dt = 1 / 60,
    squeeze = NO_SQUEEZE,
    trail = NO_TRAIL,
    edge = Infinity,
    falling?: FallingView,
  ): void {
    const n = visibleFigures(armySize);
    // Losses: those near the front fall, the ones behind close the gaps. Drawn as in the last frame.
    const speed = dt > 0 && !Number.isNaN(this.lastZ) ? (z - this.lastZ) / dt : 0;
    this.lastZ = z;
    let falls = this.shown - n;
    if (armySize < this.size && this.size > MAX_FIGURES) {
      const lost = 1 - armySize / this.size;
      this.unseen += Math.max(lost, Math.min(lost * CROWD_LOSSES, CROWD_LOSSES_MAX)) * MAX_FIGURES;
      falls = Math.max(falls, Math.min(this.shown, Math.floor(this.unseen)));
      this.unseen -= Math.floor(this.unseen);
    }
    const refill = armySize < this.size;
    this.size = armySize;
    for (; falls > 0; falls--) {
      const j = pickFront(this.posZ, this.shown, this.random);
      const fallX = x + this.shape.shiftX + this.posX[j]! * this.shape.width;
      falling?.soldier(Math.max(-edge, Math.min(edge, fallX)), z + this.posZ[j]! * this.shape.length, speed);
      closeGap(this.posX, this.posZ, this.shown--, j);
    }
    // Gains: new figures appear outside their place. Those replacing the fallen of a full army
    // come from the whole rear, or they would all queue up at the one place that is outermost.
    while (this.shown < n) {
      const i = this.shown++;
      ARMY_FORMATION.offset(i, armySize, this.target);
      if (refill) {
        this.target.x = (2 * this.random() - 1) * ARMY_FORMATION.halfWidth(armySize);
        this.target.z = ARMY_FORMATION.halfLength(armySize) / SPAWN_OUT;
      }
      this.posX[i] = Math.max(-ARMY_MAX_HALF_WIDTH, Math.min(ARMY_MAX_HALF_WIDTH, this.target.x * SPAWN_OUT));
      this.posZ[i] = this.target.z * SPAWN_OUT;
    }

    const t = 1 - Math.exp(-CLOSE_RATE * Math.max(0, dt));
    this.halfWidth += (ARMY_FORMATION.halfWidth(armySize) - this.halfWidth) * t;
    this.halfLength += (ARMY_FORMATION.halfLength(armySize) - this.halfLength) * t;
    squeezeShape(squeeze, this.halfWidth, this.shape);
    const { width, length, shiftX } = this.shape;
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
}
