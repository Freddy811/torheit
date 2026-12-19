import * as THREE from 'three';
import {
  GROUP_MAX_FIGURES,
  GROUP_MAX_HALF_WIDTH,
  groupFigures,
  groupHalfLength,
  isWaiting,
  type EnemyGroup,
  type EnemyGroupInit,
} from '../logic/enemies.ts';
import { formationFor } from '../logic/formation.ts';
import { createRandom } from '../logic/random.ts';
import { closeGap, pickFront } from '../logic/ranks.ts';
import { FORMATION_SPACING } from './army-view.ts';
import type { FallingView } from './falling-view.ts';
import { ENEMY_RED, createFigureGeometry } from './figure.ts';
import { ImpactDelay } from './impact-delay.ts';
import type { NumberLabels } from './number-label.ts';

/**
 * Enemy groups (GDD "Mechaniken > Gegnerhorden", "Look & Feel"): red,
 * faceless figures in the same spiral formation as the army, walking towards
 * it, with their number above the group. A group is placed by its front row:
 * that is what touches the army in the logic, however many figures are shown.
 *
 * What is shown follows the visible shots, not the logic: kills are reported
 * with the tracers' flight time (`hit`), so the number counts down and the
 * figures vanish as the shots land (see `ImpactDelay`). A group killed by the
 * logic keeps walking on screen until its last shots arrive.
 *
 * Every figure that goes falls over (`FallingView`, #111), mostly near the
 * front, and those behind move up. A horde of more than `GROUP_MAX_FIGURES`
 * starts with that many figures and loses them all the way (`groupFigures`).
 * So it may be drawn shorter than the logic's, but always behind the same
 * front row.
 *
 * Contact (`contact`): the logic resolves the 1:1 fight at once; the view
 * lets both numbers fall together over `CONTACT_TIME` while the group sticks
 * to the army's front, and a "−N" rises above the army. The army's share of
 * that is `armyContactPending()`, to be added to the army's shown count.
 *
 * Draw calls: all standing figures of all groups are one InstancedMesh (hidden
 * when empty); the numbers go into the shared `NumberLabels` batch. Nothing is
 * allocated per frame apart from the label strings.
 *
 * Coordinates: the logic runs along +distance, the scene towards −z.
 */

/** Seconds the contact fight takes on screen. */
export const CONTACT_TIME = 0.6;
/** How long the "−N" of a contact stays above the army. */
const LOSS_LABEL_TIME = 1.1;
/** Groups further behind the army than this are not drawn. */
const BEHIND_CULL = 6;
/** Nor are groups further ahead than this: the fog hides them, at any camera zoom. */
const AHEAD_CULL = 100;

/** Groups keep to the bridge's width, as in the logic (enemies.ts). */
const GROUP_FORMATION = formationFor(FORMATION_SPACING, GROUP_MAX_HALF_WIDTH);

/** How fast figures close the gaps, in 1/s (like the army's). */
const CLOSE_RATE = 5;

export class EnemiesView {
  readonly mesh: THREE.InstancedMesh;

  /** Kills dealt by the logic but not yet landed, per group index. */
  private readonly impacts = new ImpactDelay();
  /** Forward position of the front row (the logic's while alive, then walks on until the last shot lands). */
  private readonly front: Float64Array;
  private readonly x: Float64Array;
  /** Enemies (and soldiers) lost in the contact fight, and seconds left of it. */
  private readonly contactLost: Int32Array;
  private readonly contactLeft: Float32Array;
  /** Seconds since the contact started (−1: none yet). */
  private readonly contactSince: Float32Array;
  /** Distance group centre − army centre when the contact started. */
  private readonly contactGap: Float32Array;
  /** Hit pulse, 1 right after a hit lands, decays to 0. */
  private readonly punch: Float32Array;
  /** Count shown per group (as of the last `update`). */
  private readonly shown: Int32Array;

  /** Figures drawn per group, and where each is: x from the group's middle, z behind its front row. */
  private readonly figures: Int32Array;
  private readonly posX: Float32Array[];
  private readonly posZ: Float32Array[];
  /** Distance front row − label, following the drawn horde's length softly. */
  private readonly middle: Float32Array;
  private readonly random = createRandom(0x6c078965);

  private readonly dummy = new THREE.Object3D();
  private readonly offset = { x: 0, z: 0 };
  private readonly uploadRange = { start: 0, count: 0 };
  private readonly onLand = (key: number): void => {
    this.punch[key] = 1;
  };

  constructor(
    private readonly groups: readonly EnemyGroupInit[],
    private readonly labels: NumberLabels,
    private readonly falling?: FallingView,
  ) {
    const n = groups.length;
    this.front = new Float64Array(n);
    this.x = new Float64Array(n);
    this.contactLost = new Int32Array(n);
    this.contactLeft = new Float32Array(n);
    this.contactSince = new Float32Array(n);
    this.contactGap = new Float32Array(n);
    this.punch = new Float32Array(n);
    this.shown = new Int32Array(n);

    this.figures = new Int32Array(n);
    this.middle = new Float32Array(n);

    // A group never grows, so its start size bounds its figures.
    const sizes = groups.map((g) => Math.min(g.count, GROUP_MAX_FIGURES));
    this.posX = sizes.map((size) => new Float32Array(size));
    this.posZ = sizes.map((size) => new Float32Array(size));
    const capacity = sizes.reduce((sum, size) => sum + size, 0);
    const material = new THREE.MeshLambertMaterial({ color: ENEMY_RED, flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, Math.max(1, capacity));
    this.mesh.frustumCulled = false;
    this.reset();
  }

  /**
   * Reports a `HitEvent` on group `index`: `killed` enemies died in the
   * logic, the tracers need `delay` seconds to get there (`shotFlightTime`).
   */
  hit(index: number, killed: number, delay: number): void {
    this.impacts.report(index, killed, delay);
  }

  /**
   * The logic resolved the contact fight of group `index` (`resolveContact`):
   * both sides lost `lost`; `gap` is group z − army distance at that moment.
   */
  contact(index: number, lost: number, gap: number): void {
    this.contactLost[index] = lost;
    this.contactLeft[index] = lost > 0 ? CONTACT_TIME : 0;
    this.contactSince[index] = 0;
    this.contactGap[index] = gap;
  }

  /** Number shown above group `index` (as of the last `update`). */
  shownCount(index: number): number {
    return this.shown[index]!;
  }

  /** True once nothing of group `index` is on screen any more. */
  shownGone(index: number): boolean {
    return this.shown[index] === 0;
  }

  /** Soldiers the army lost in contact fights that are not on screen yet. */
  armyContactPending(): number {
    let sum = 0;
    for (let i = 0; i < this.groups.length; i++) sum += this.contactPending(i);
    return sum;
  }

  /**
   * Advances the effects and places all figures for this frame. `states` are
   * the logic's groups (same order as the level's), `armyDistance` the army's
   * forward position, `labelScale` grows the numbers with the camera zoom.
   * Adds the numbers to the labels batch, so call it between
   * `labels.begin()` and `labels.end()`.
   */
  update(
    dt: number,
    states: readonly EnemyGroup[],
    armyDistance: number,
    armyX: number,
    time: number,
    labelScale = 1,
  ): void {
    const ls = labelScale;
    this.impacts.update(dt, this.onLand);
    const capacity = this.mesh.instanceMatrix.count;

    const glide = 1 - Math.exp(-CLOSE_RATE * Math.max(0, dt));

    let figures = 0;
    for (let i = 0; i < this.groups.length; i++) {
      const group = states[i]!;
      this.punch[i] = Math.max(0, this.punch[i]! - dt * 8);
      if (this.contactSince[i]! >= 0) this.contactSince[i]! += dt;
      this.contactLeft[i] = Math.max(0, this.contactLeft[i]! - dt);

      // Position: the logic's while it is alive; afterwards it walks on until the last shot lands.
      const frontBefore = this.front[i]!;
      const inContact = this.contactLeft[i]! > 0;
      if (inContact) {
        const atContact = group.count + this.contactLost[i]!;
        this.front[i] = armyDistance + this.contactGap[i]! - groupHalfLength(atContact, FORMATION_SPACING);
      } else if (group.count > 0) {
        this.front[i] = group.z - groupHalfLength(group.count, FORMATION_SPACING);
      } else if (this.contactSince[i]! < 0) {
        this.front[i]! -= group.speed * dt;
      }
      this.x[i] = group.x;

      const shown = group.count + Math.round(this.impacts.pending(i)) + this.contactPending(i);
      this.shown[i] = shown;

      // Once the fight has played out, the army's "−N" rises above its own number
      // (not earlier: it would cover the shrinking enemy number).
      const after = this.contactSince[i]! - CONTACT_TIME;
      if (after >= 0 && after < LOSS_LABEL_TIME && this.contactLost[i]! > 0) {
        this.labels.add(`−${this.contactLost[i]}`, armyX, (2.6 + after * 1.2) * ls, -armyDistance, 0.8 * ls);
      }

      const front = this.front[i]!;
      if (front < armyDistance - BEHIND_CULL || front > armyDistance + AHEAD_CULL) continue;

      const posX = this.posX[i]!;
      const posZ = this.posZ[i]!;
      const gx = this.x[i]!;
      const n = groupFigures(shown, this.groups[i]!.count);
      const speed = dt > 0 ? (frontBefore - front) / dt : 0; // towards the army: scene +z
      for (let left = this.figures[i]!; left > n; left--) {
        const k = pickFront(posZ, left, this.random);
        this.falling?.enemy(gx + posX[k]!, -(front + posZ[k]!), speed);
        closeGap(posX, posZ, left, k);
      }
      this.figures[i] = n;
      if (n === 0) continue;

      const halfLength = groupHalfLength(n, FORMATION_SPACING);
      this.middle[i]! += (halfLength - this.middle[i]!) * glide;
      // A charging horde bounces faster; a waiting one only shifts from foot to foot.
      const waiting = isWaiting(group, armyDistance);
      const stride = waiting ? 5 : 8 + group.speed * 0.5;
      const hop = waiting ? 0.03 : 0.08;
      for (let k = 0; k < n && figures < capacity; k++) {
        GROUP_FORMATION.offset(k, n, this.offset);
        const px = (posX[k] = posX[k]! + (this.offset.x - posX[k]!) * glide);
        const pz = (posZ[k] = posZ[k]! + (halfLength + this.offset.z - posZ[k]!) * glide);
        const phase = time * stride + k * 1.7 + i;
        this.dummy.position.set(gx + px, Math.abs(Math.sin(phase)) * hop, -(front + pz));
        this.dummy.rotation.set(0.15, Math.PI, Math.sin(phase) * 0.08);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(figures++, this.dummy.matrix);
      }

      const size = (0.9 + 0.15 * this.punch[i]!) * ls;
      this.labels.add(String(shown), gx, 1.7 * ls, -(front + this.middle[i]!), size, String(this.groups[i]!.count).length);
    }

    this.mesh.count = figures;
    this.mesh.visible = figures > 0;
    if (figures === 0) return;
    // Upload only the figures in use: the buffer holds every horde of the level.
    const matrices = this.mesh.instanceMatrix;
    this.uploadRange.count = figures * 16;
    matrices.updateRanges[0] = this.uploadRange;
    matrices.needsUpdate = true;
  }

  /** Back to the start of a run: every group at its start, no effects. */
  reset(): void {
    this.impacts.clear();
    this.groups.forEach((g, i) => {
      this.front[i] = g.z - groupHalfLength(g.count, FORMATION_SPACING);
      this.x[i] = g.x ?? 0;
      this.shown[i] = g.count;
      const n = (this.figures[i] = groupFigures(g.count, g.count));
      const halfLength = (this.middle[i] = groupHalfLength(n, FORMATION_SPACING));
      for (let k = 0; k < n; k++) {
        GROUP_FORMATION.offset(k, n, this.offset);
        this.posX[i]![k] = this.offset.x;
        this.posZ[i]![k] = halfLength + this.offset.z;
      }
    });
    this.contactLost.fill(0);
    this.contactLeft.fill(0);
    this.contactSince.fill(-1);
    this.contactGap.fill(0);
    this.punch.fill(0);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Losses of the contact fight of group `index` not yet shown (both sides alike). */
  private contactPending(index: number): number {
    const left = this.contactLeft[index]!;
    return left > 0 ? Math.ceil((this.contactLost[index]! * left) / CONTACT_TIME) : 0;
  }
}
