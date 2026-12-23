import * as THREE from 'three';
import {
  ARCHER_RELOAD,
  ARROW_FLIGHT,
  GROUP_MAX_FIGURES,
  GROUP_MAX_HALF_WIDTH,
  STANDARD_ENEMY_HP,
  groupFigures,
  groupHalfLength,
  isWaiting,
  type EnemyGroup,
  type EnemyGroupInit,
  type EnemyType,
  shieldTier,
} from '../logic/enemies.ts';
import { FALL_POOL_SIZE } from '../logic/falling.ts';
import { formationFor } from '../logic/formation.ts';
import { createRandom } from '../logic/random.ts';
import { closeGap, pickFront, refillGap } from '../logic/ranks.ts';
import { FORMATION_SPACING } from './army-view.ts';
import type { FallingView } from './falling-view.ts';
import { ENEMY_RED, createFigureGeometry } from './figure.ts';
import { ImpactDelay } from './impact-delay.ts';
import { colored, merge, uploadFirst } from './instances.ts';
import type { NumberLabels } from './number-label.ts';
import { Projectiles } from './projectiles.ts';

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
 * front, and those behind run up. A horde of more than `GROUP_MAX_FIGURES`
 * starts with that many figures and first stays that big: new ones come
 * running from behind (#122). Later it loses more than it gets
 * (`groupFigures`), so it may be drawn shorter than the logic's, but always
 * behind the same front row.
 *
 * Contact (`contact`): the logic resolves the 1:1 fight at once; the view
 * lets both numbers fall together over `CONTACT_TIME` while the group sticks
 * to the army's front. The army's share of
 * that is `armyContactPending()`, to be added to the army's shown count.
 *
 * Enemies with more HP than the standard carry a big shield (#117). A hit that
 * kills nobody still shows: as the shots land, some at the front stagger and
 * their shields light up. Thicker shields (`shieldTier`) are bigger and of
 * another metal (#164).
 *
 * Draw calls: all standing figures of all groups are one InstancedMesh (hidden
 * when empty), all shields another one (hidden while there are none in sight);
 * the numbers go into the shared `NumberLabels` batch. Nothing is allocated
 * per frame apart from the label strings.
 *
 * Coordinates: the logic runs along +distance, the scene towards −z.
 */

/** Seconds the contact fight takes on screen. */
export const CONTACT_TIME = 0.6;
/** Groups further behind the army than this are not drawn. */
const BEHIND_CULL = 6;
/** Nor are groups further ahead than this: the fog hides them, at any camera zoom. */
const AHEAD_CULL = 100;

/** Groups keep to the bridge's width, as in the logic (enemies.ts). */
const GROUP_FORMATION = formationFor(FORMATION_SPACING, GROUP_MAX_HALF_WIDTH);

/** How fast figures close the gaps, in 1/s (like the army's), and the fastest they run for it, in units/s. */
const CLOSE_RATE = 5;
const RUN_SPEED = 9;
/** A figure this far from its place or further runs as hard as it can: it leans forwards and hops higher. */
const HURRY_WAY = 1.2;
const LEAN = 0.15;
const HURRY_LEAN = 0.3;
const HURRY_HOP = 0.1;
/** Its steps go with the way it runs, in radians per unit. */
const HURRY_STRIDE = 2;

/**
 * Of a horde with more enemies than figures, this many times its share of the
 * figures fall (like the army's `CROWD_LOSSES`), but never more than enemies
 * did. Those beyond what `groupFigures` takes away are replaced from behind.
 * Once the horde shrinks, fewer and fewer come (this power of how full it is),
 * or they would hide that it gets shorter.
 */
const CROWD_LOSSES = 3;
const REFILL_FADE = 3;
/** No replacing while more figures than this are falling: the rest of the pool is for real losses of both sides. */
const REFILL_MAX_FALLING = FALL_POOL_SIZE / 5;
/** New figures appear this far behind the rear of a full horde and grow to full size over the first part of the way. */
const RUN_UP = 3;
const GROW_WAY = 1;
/** Where they appear, measured from the front row. */
const APPEAR_Z = 2 * groupHalfLength(GROUP_MAX_FIGURES, FORMATION_SPACING) + RUN_UP;
/** They start up to this much further back, not yet visible, so they come as a stream and not in rows. */
const SCATTER = 2;

/** Steel, so it stands out from the red crowd but still can get brighter when hit. */
const SHIELD_STEEL = '#c3d2e4';
const SHIELD_RIM = '#26303f';
/** The instance colour multiplies the steel: 1 at rest, this much right after a hit (warm white). */
const SHIELD_LIT = [2.6, 2.2, 1] as const;
/** Size of a shield and what its colour multiplies the steel by, per `shieldTier`: steel, gold. */
const SHIELD_LOOKS = [
  { size: 1, tint: [1, 1, 1] },
  { size: 1, tint: [1, 1, 1] },
  { size: 1.5, tint: [1.45, 1, 0.2] },
] as const;
/** At most this many shields light up for the hits on one group that land together. */
const MAX_CLANKS = 8;
/** How fast that fades, in 1/s, how far the one hit is thrown back and how much it leans back. */
const CLANK_FADE = 5;
const CLANK_PUSH = 0.22;
const CLANK_LEAN = 0.45;

/**
 * What tells the types apart for now (#45): colour, width and height, and how
 * far they lean forwards. Silhouettes of their own follow with #46.
 */
const TYPE_LOOKS: Readonly<Record<EnemyType, { readonly color: THREE.Color; readonly width: number; readonly height: number; readonly lean: number }>> = {
  runner: { color: new THREE.Color('#ff9d1f'), width: 0.75, height: 0.95, lean: 0.3 },
  archer: { color: new THREE.Color('#9a3df0'), width: 1, height: 1.15, lean: 0 },
};
const PLAIN_LOOK = { color: new THREE.Color(ENEMY_RED), width: 1, height: 1, lean: LEAN };
/** Archers lean back while they aim, the further the closer the volley is. */
const AIM_LEAN = 0.4;

/** At most this many arrows are drawn per volley, and in all. */
const MAX_VOLLEY = 40;
const ARROW_POOL = 3 * MAX_VOLLEY;
const ARROW_Y = 1.1;

/** Dark and thick, so it can be followed against the pale bridge; the point at the origin, flying along +z. */
function createArrows(): Projectiles {
  const shaft = new THREE.BoxGeometry(0.11, 0.11, 1.5).translate(0, 0, -0.85);
  const head = new THREE.ConeGeometry(0.18, 0.45, 4).rotateX(Math.PI / 2).translate(0, 0, -0.1);
  const geometry = merge([colored(shaft, new THREE.Color('#2b1150')), colored(head, new THREE.Color('#9a3df0'))]);
  return new Projectiles(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }), ARROW_POOL);
}

/** A shield held in front of a figure (`createFigureGeometry`); the enemies are drawn turned around, so in front is −z. */
function createShieldGeometry(): THREE.BufferGeometry {
  const rim = new THREE.BoxGeometry(0.46, 0.6, 0.05).translate(0, 0.45, -0.24);
  const plate = new THREE.BoxGeometry(0.36, 0.5, 0.05).translate(0, 0.45, -0.265);
  const boss = new THREE.CylinderGeometry(0.07, 0.09, 0.06, 6).rotateX(-Math.PI / 2).translate(0, 0.45, -0.31);
  return merge([
    colored(rim, new THREE.Color(SHIELD_RIM)),
    colored(plate, new THREE.Color(SHIELD_STEEL)),
    colored(boss, new THREE.Color(SHIELD_RIM)),
  ]);
}

function createShields(capacity: number): THREE.InstancedMesh {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.InstancedMesh(createShieldGeometry(), material, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  // Creates the instance colour buffer once, up front.
  const calm = new THREE.Color(1, 1, 1);
  for (let i = 0; i < capacity; i++) mesh.setColorAt(i, calm);
  return mesh;
}

export class EnemiesView {
  readonly mesh: THREE.InstancedMesh;
  /** The shields, a child of `mesh`; null if no group has any. */
  readonly shields: THREE.InstancedMesh | null;
  /** The archers' arrows, drawn beside `mesh`; null if there are no archers. */
  readonly arrows: Projectiles | null;
  /** Some group is of a type: every figure has a colour of its own. */
  private readonly typed: boolean;

  /** Kills dealt by the logic but not yet landed, per group index. */
  private readonly impacts = new ImpactDelay();
  /** The same for all hits on groups with shields, whether they kill or not. */
  private readonly clanks = new ImpactDelay();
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
  /** Part of a figure still to be replaced for the enemies lost, per group. */
  private readonly unseen: Float32Array;

  /** Figures drawn per group, and where each is: x from the group's middle, z behind its front row. */
  private readonly figures: Int32Array;
  private readonly posX: Float32Array[];
  private readonly posZ: Float32Array[];
  /** Per figure of a group with shields: 1 right after a hit on its shield, decays to 0. Empty for other groups. */
  private readonly clank: Float32Array[];
  /** Distance front row − label, following the drawn horde's length softly. */
  private readonly middle: Float32Array;
  private readonly random = createRandom(0x6c078965);

  private readonly dummy = new THREE.Object3D();
  private readonly typeScale = new THREE.Vector3();
  private readonly offset = { x: 0, z: 0 };
  private readonly uploadRange = { start: 0, count: 0 };
  private readonly figureColorRange = { start: 0, count: 0 };
  private readonly shieldRange = { start: 0, count: 0 };
  private readonly shieldColorRange = { start: 0, count: 0 };
  private readonly color = new THREE.Color();
  private readonly onLand = (key: number): void => {
    this.punch[key] = 1;
  };
  private readonly onClank = (key: number, shots: number): void => {
    const figures = this.figures[key]!;
    if (figures === 0) return;
    this.punch[key] = 1;
    for (let i = Math.min(shots, MAX_CLANKS); i > 0; i--) this.clank[key]![pickFront(this.posZ[key]!, figures, this.random)] = 1;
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
    this.unseen = new Float32Array(n);

    this.figures = new Int32Array(n);
    this.middle = new Float32Array(n);

    // A group never grows, so its start size bounds its figures.
    const sizes = groups.map((g) => Math.min(g.count, GROUP_MAX_FIGURES));
    this.posX = sizes.map((size) => new Float32Array(size));
    this.posZ = sizes.map((size) => new Float32Array(size));
    this.clank = sizes.map((size, i) => new Float32Array((groups[i]!.hp ?? STANDARD_ENEMY_HP) > STANDARD_ENEMY_HP ? size : 0));
    const capacity = sizes.reduce((sum, size) => sum + size, 0);
    const material = new THREE.MeshLambertMaterial({ color: ENEMY_RED, flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, Math.max(1, capacity));
    this.typed = groups.some((g) => g.type !== undefined);
    if (this.typed) {
      // Creates the instance colour buffer once, up front.
      material.color.set('#ffffff');
      for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, PLAIN_LOOK.color);
    }
    this.arrows = groups.some((g) => g.type === 'archer') ? createArrows() : null;
    this.mesh.frustumCulled = false;
    const shields = this.clank.reduce((sum, { length }) => sum + length, 0);
    this.shields = shields > 0 ? createShields(shields) : null;
    if (this.shields) this.mesh.add(this.shields);
    this.reset();
  }

  /**
   * Reports a `HitEvent` on group `index`: `killed` enemies died in the
   * logic, the tracers need `delay` seconds to get there (`shotFlightTime`).
   * `shots`: how many hit, for the shields.
   */
  hit(index: number, killed: number, delay: number, shots = killed): void {
    this.impacts.report(index, killed, delay);
    if (this.clank[index]!.length > 0) this.clanks.report(index, shots, delay);
  }

  /**
   * The archers of group `index` shot `arrows` arrows (`VolleyEvent`). They fly from their
   * front row to where the army (at `armyX`, reaching `halfWidth` to each side) is when they land, `armyDistance` then.
   */
  volley(index: number, arrows: number, armyX: number, halfWidth: number, armyDistance: number): void {
    const n = this.figures[index]!;
    if (!this.arrows || n === 0) return;
    for (let i = Math.min(arrows, MAX_VOLLEY); i > 0; i--) {
      const k = pickFront(this.posZ[index]!, n, this.random);
      const x = armyX + (2 * this.random() - 1) * halfWidth;
      this.arrows.spawn(this.x[index]! + this.posX[index]![k]!, ARROW_Y, -(this.front[index]! + this.posZ[index]![k]!), x, -armyDistance, ARROW_FLIGHT);
    }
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
    time: number,
    labelScale = 1,
  ): void {
    const ls = labelScale;
    this.impacts.update(dt, this.onLand);
    this.clanks.update(dt, this.onClank);
    this.arrows?.update(dt);
    const capacity = this.mesh.instanceMatrix.count;

    const glide = 1 - Math.exp(-CLOSE_RATE * Math.max(0, dt));
    const maxStep = RUN_SPEED * Math.max(0, dt);

    let figures = 0;
    let shields = 0;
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
      const lost = this.shown[i]! - shown;
      this.shown[i] = shown;

      const front = this.front[i]!;
      if (front < armyDistance - BEHIND_CULL || front > armyDistance + AHEAD_CULL) continue;

      const posX = this.posX[i]!;
      const posZ = this.posZ[i]!;
      const gx = this.x[i]!;
      const before = this.figures[i]!;
      const start = this.groups[i]!.count;
      let n = Math.min(before, groupFigures(shown, start));
      const fighting = this.contactLost[i]!;
      const wipedOut = group.count === 0 && fighting > 0 && shown <= fighting;
      // Once the last shots have landed, nobody comes after those falling in the last fight: the figures go evenly with the number.
      if (wipedOut) n = Math.min(n, Math.ceil((groupFigures(fighting, start) * shown) / fighting));
      const speed = dt > 0 ? (frontBefore - front) / dt : 0; // towards the army: scene +z
      let refills = 0;
      if (start > GROUP_MAX_FIGURES && lost > 0 && shown > 0 && !wipedOut) {
        const gone = before - n;
        const falls = Math.min(lost, (CROWD_LOSSES * before * lost) / (shown + lost));
        this.unseen[i]! += Math.max(0, falls - gone) * Math.pow(before / GROUP_MAX_FIGURES, REFILL_FADE);
        refills = Math.floor(this.unseen[i]!);
        this.unseen[i]! -= refills;
        refills = Math.min(refills, before, REFILL_MAX_FALLING - (this.falling?.figures.active ?? 0));
      }
      for (; refills > 0; refills--) {
        const k = this.fall(i, before, speed);
        const newX = (2 * this.random() - 1) * GROUP_FORMATION.halfWidth(GROUP_MAX_FIGURES);
        refillGap(posX, posZ, before, k, newX, APPEAR_Z + this.random() * SCATTER);
      }
      for (let left = before; left > n; left--) closeGap(posX, posZ, left, this.fall(i, left, speed));
      this.figures[i] = n;
      if (n === 0) continue;

      const clank = this.clank[i]!;
      const hasShields = clank.length > 0;
      const look = SHIELD_LOOKS[shieldTier(group.hp)];
      const halfLength = groupHalfLength(n, FORMATION_SPACING);
      this.middle[i]! += (halfLength - this.middle[i]!) * glide;
      // A charging horde bounces faster; a waiting one only shifts from foot to foot.
      const waiting = isWaiting(group, armyDistance);
      const stride = waiting ? 5 : 8 + group.speed * 0.5;
      const hop = waiting || group.type === 'archer' ? 0.03 : 0.08;
      const kind = group.type ? TYPE_LOOKS[group.type] : PLAIN_LOOK;
      const lean = kind.lean - AIM_LEAN * (1 - group.reload / ARCHER_RELOAD);
      for (let k = 0; k < n && figures < capacity; k++) {
        GROUP_FORMATION.offset(k, n, this.offset);
        const wayX = this.offset.x - posX[k]!;
        const wayZ = halfLength + this.offset.z - posZ[k]!;
        const way = Math.hypot(wayX, wayZ);
        const step = way * glide > maxStep ? maxStep / way : glide;
        const px = (posX[k] = posX[k]! + wayX * step);
        const pz = (posZ[k] = posZ[k]! + wayZ * step);
        const hurry = Math.min(1, way / HURRY_WAY);
        const phase = time * stride + k * 1.7 + i - pz * HURRY_STRIDE;
        const hit = hasShields ? (clank[k] = Math.max(0, clank[k]! - dt * CLANK_FADE)) : 0;
        this.dummy.position.set(gx + px, Math.abs(Math.sin(phase)) * (hop + HURRY_HOP * hurry), -(front + pz + CLANK_PUSH * hit));
        this.dummy.rotation.set(lean + HURRY_LEAN * hurry - CLANK_LEAN * hit, Math.PI, Math.sin(phase) * 0.08);
        this.dummy.scale.setScalar(Math.max(1e-3, Math.min(1, (APPEAR_Z - pz) / GROW_WAY)));
        if (this.typed) {
          this.dummy.scale.multiply(this.typeScale.set(kind.width, kind.height, kind.width));
          this.mesh.setColorAt(figures, kind.color);
        }
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(figures++, this.dummy.matrix);
        if (!hasShields) continue;
        if (look.size !== 1) {
          this.dummy.scale.multiplyScalar(look.size);
          this.dummy.updateMatrix();
        }
        this.shields!.setMatrixAt(shields, this.dummy.matrix);
        const [red, green, blue] = SHIELD_LIT;
        const [r, g, b] = look.tint;
        this.color.setRGB(r * (1 + (red - 1) * hit), g * (1 + (green - 1) * hit), b * (1 + (blue - 1) * hit));
        this.shields!.setColorAt(shields++, this.color);
      }

      const size = (0.9 + 0.15 * this.punch[i]!) * ls;
      this.labels.add(String(shown), gx, 1.7 * ls, -(front + this.middle[i]!), size, String(start).length);
    }

    this.mesh.count = figures;
    this.mesh.visible = figures > 0;
    if (this.shields) {
      this.shields.count = shields;
      this.shields.visible = shields > 0;
      if (shields > 0) {
        uploadFirst(this.shields.instanceMatrix, shields, this.shieldRange);
        uploadFirst(this.shields.instanceColor!, shields, this.shieldColorRange);
      }
    }
    if (figures === 0) return;
    // Upload only the figures in use: the buffer holds every horde of the level.
    const matrices = this.mesh.instanceMatrix;
    this.uploadRange.count = figures * 16;
    matrices.updateRanges[0] = this.uploadRange;
    matrices.needsUpdate = true;
    if (this.typed) uploadFirst(this.mesh.instanceColor!, figures, this.figureColorRange);
  }

  /** Back to the start of a run: every group at its start, no effects. */
  reset(): void {
    this.impacts.clear();
    this.clanks.clear();
    this.arrows?.clear();
    for (const clank of this.clank) clank.fill(0);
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
    this.unseen.fill(0);
    this.punch.fill(0);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** One of the first `n` figures of group `i` falls, most likely near the front. Returns its index. */
  private fall(i: number, n: number, speed: number): number {
    const k = pickFront(this.posZ[i]!, n, this.random);
    const z = this.posZ[i]![k]!;
    // One that only just appears goes unseen.
    if (z < APPEAR_Z - GROW_WAY) this.falling?.enemy(this.x[i]! + this.posX[i]![k]!, -(this.front[i]! + z), speed);
    return k;
  }

  /** Losses of the contact fight of group `index` not yet shown (both sides alike). */
  private contactPending(index: number): number {
    const left = this.contactLeft[index]!;
    return left > 0 ? Math.ceil((this.contactLost[index]! * left) / CONTACT_TIME) : 0;
  }
}
