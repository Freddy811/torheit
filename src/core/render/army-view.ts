import * as THREE from 'three';
import { createArmyTrail, tailOffset, trailOffset, type ArmyTrail } from '../logic/army-trail.ts';
import { createEdgeSqueeze, createSqueezeShape, squeezeShape, type EdgeSqueeze } from '../logic/edge-squeeze.ts';
import { FORMATION_SPACING, MAX_FIGURES, formationFor, visibleFigures } from '../logic/formation.ts';
import { STAND_Y } from '../logic/falling.ts';
import { FIGURE_RADIUS, distanceFrom, obstacleRect, type Obstacle, type ObstacleState } from '../logic/obstacles.ts';
import type { TrackRect } from '../logic/collision.ts';
import { createRandom } from '../logic/random.ts';
import { closeGap, pickFront } from '../logic/ranks.ts';
import { MAX_TANKS, TANK_LENGTH, TANK_WIDTH, tankOffset } from '../logic/tanks.ts';
import { STUMBLE_PAUSE, Stumble, createStumblePose, type StumblePause } from '../logic/stumble.ts';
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

/** A running figure leans forwards this far, radians. */
const RUN_LEAN = 0.15;
/** The army counts as running from this speed on, units/s. */
const RUNNING = 0.5;

/** How fast a tank follows the ends of the formation, in 1/s: soon where the logic has it, without a jump. */
const TANK_RATE = 12;
/** Soldiers whose place is under the tanks walk beside them: nobody nearer than `ASIDE_GAP`, those up to `ASIDE_CLOSER` further out close up. */
const ASIDE_GAP = 0.16;
const ASIDE_CLOSER = 0.74;
/** Ahead of and behind a tank they get out of the way over this distance. */
const ASIDE_BLEND = 0.3;

/** Figures that drop into an abyss stay this far from its walls. */
const HOLE_MARGIN = 0.2;

/** The obstacles on the army's way and whom they took since the last frame (#32). */
export interface ArmyObstacles {
  readonly states: readonly ObstacleState[];
  /** Soldiers lost to obstacle `index`. */
  readonly hits: readonly { readonly index: number; readonly lost: number }[];
  /** Time to draw the obstacles at (`obstacleRect`). */
  readonly time: number;
}

/** Ground that is not flat, with little room (the bonus stairs, #34). */
export interface ArmyGround {
  /** Height of the ground at scene position `z`. */
  heightAt(z: number): number;
  /** The formation is packed into this room … */
  readonly halfWidth: number;
  readonly halfLength: number;
  /** … by this much: 0 not at all, 1 wholly. */
  readonly fit: number;
  /** The soldier at scene position (x, z) leaves the army here. Nobody falls. */
  leave(x: number, z: number): void;
}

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
 * (#102). Now and then one of them stumbles as they run (#121). No allocations per frame.
 *
 * Soldiers lost to an obstacle fall right there (#32). As in the logic
 * (logic/obstacles.ts) the others leave the gaps open until the whole army is
 * past it, or they would run through the saw and over the abyss unharmed.
 *
 * Tanks (#30, tanks-view.ts) take no
 * place in the formation, but nobody is drawn inside a tank (`tankRoom`).
 */
export class ArmyView {
  readonly mesh: THREE.InstancedMesh;
  /** Per tank (its slot): how much room the soldiers make for it, 0 (there is none) to 1. */
  readonly tankRoom = new Float32Array(MAX_TANKS);
  /** Per tank (its slot): how far from the army's middle it is drawn sideways. */
  readonly tankAside = new Float32Array(MAX_TANKS);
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
  /** The same for the tanks, which follow faster. */
  private tankHalfLength = 0;
  private tail = 0;
  /** Tanks stay this far from the middle at most (on a step of the stairs). */
  private tankLimit = Infinity;
  /** Places of the formation in use: the figures drawn and the gaps an obstacle left between them. */
  private shown = 0;
  /** 1 for every gap, and how many there are. Their position is infinitely far away. */
  private readonly gone = new Uint8Array(MAX_FIGURES);
  private gaps = 0;
  /** Army size in the last `update`, and the part of a figure still to fall for its losses. */
  private size = 0;
  private unseen = 0;
  /** The army's position and speed in this `update`, for those who fall. */
  private x = 0;
  private z = 0;
  private speed = 0;
  private edge = Infinity;
  /** Scene z in the last `update` (NaN: none yet). */
  private lastZ = NaN;
  private readonly random = createRandom(0x2545f491);

  private readonly stumble: Stumble;
  private readonly stumblePose = createStumblePose();

  /** `stumblePause`: seconds of running between two stumbles. */
  constructor(stumblePause: StumblePause = STUMBLE_PAUSE) {
    this.stumble = new Stumble(stumblePause);
    const material = new THREE.MeshLambertMaterial({ color: ARMY_BLUE, flatShading: true });
    this.mesh = new THREE.InstancedMesh(createFigureGeometry(), material, MAX_FIGURES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Figures currently drawn (follows the army size, see `update`). */
  get figures(): number {
    return this.shown - this.gaps;
  }

  /** How far the drawn army's middle is off its x, because it is squeezed (#96). */
  get shiftX(): number {
    return this.shape.shiftX;
  }

  /** How far the drawn army reaches ahead of and behind its middle. */
  get length(): number {
    return this.halfLength * this.shape.length;
  }

  /** Where the middle of the tanks is drawn, from the army's middle along scene z: as in the logic (`tankOffset`). */
  get tankZ(): number {
    return -Math.min(this.tankLimit, tankOffset(this.tankHalfLength) * this.shape.length);
  }

  /** The same sideways, for tank `slot`: bent like the army while it steers. */
  tankX(slot: number): number {
    return this.shape.shiftX + this.tankAside[slot]! + trailOffset(this.tail, this.tankZ, this.halfLength);
  }

  /** Forgets the figures, so the next `update` starts a new army instead of showing losses. */
  reset(): void {
    this.shown = 0;
    this.clearGaps();
    this.size = 0;
    this.unseen = 0;
    this.halfWidth = 0;
    this.halfLength = 0;
    this.tankHalfLength = 0;
    this.tankRoom.fill(0);
    this.lastZ = NaN;
    this.stumble.cancel();
  }

  /**
   * `edge`: no figure is drawn further sideways than ±edge on the track.
   * `falling`: shows the soldiers lost since the last call falling over.
   * `obstacles`: those of them who fell at an obstacle.
   * `ground`: what the army stands on, if not the flat bridge; soldiers lost there stay behind.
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
    obstacles?: ArmyObstacles,
    ground?: ArmyGround,
  ): void {
    const n = visibleFigures(armySize);
    const { stumble, stumblePose } = this;
    // Losses: those near the front fall, the ones behind close the gaps. Drawn as in the last frame.
    this.speed = dt > 0 && !Number.isNaN(this.lastZ) ? (z - this.lastZ) / dt : 0;
    this.lastZ = z;
    this.x = x;
    this.z = z;
    this.edge = edge;
    const passing = obstacles !== undefined && isBeside(obstacles.states, -z, this.halfLength * SPAWN_OUT);
    if (!passing && this.gaps > 0) this.closeGaps();
    const before = this.size;
    const atObstacles = armySize < before && obstacles ? this.fallAtObstacles(obstacles, before - armySize, falling) : 0;
    let falls = this.figures - n;
    const others = before - armySize - atObstacles;
    if (others > 0 && before > MAX_FIGURES) {
      const lost = others / before;
      this.unseen += Math.max(lost, Math.min(lost * CROWD_LOSSES, CROWD_LOSSES_MAX)) * MAX_FIGURES;
      falls = Math.max(falls, Math.min(this.figures, Math.floor(this.unseen)));
      this.unseen -= Math.floor(this.unseen);
    }
    const refill = armySize < before;
    this.size = armySize;
    for (; falls > 0; falls--) {
      let j: number;
      do j = ground ? Math.floor(this.random() * this.shown) : pickFront(this.posZ, this.shown, this.random);
      while (this.gone[j]);
      if (ground) ground.leave(this.drawnX(j), this.drawnZ(j));
      else this.fall(j, falling);
      if (passing) this.leaveGap(j);
      else stumble.figure = closeGap(this.posX, this.posZ, this.shown--, j, stumble.figure);
    }
    if (this.figures === 0) {
      this.shown = 0;
      this.clearGaps();
    }
    // Gains: new figures appear outside their place. Those replacing the fallen of a full army
    // come from the whole rear, or they would all queue up at the one place that is outermost.
    while (this.figures < n && this.shown < MAX_FIGURES) {
      const i = this.shown++;
      ARMY_FORMATION.offset(i, Math.max(this.shown, armySize), this.target);
      if (refill) {
        this.target.x = (2 * this.random() - 1) * ARMY_FORMATION.halfWidth(armySize);
        this.target.z = ARMY_FORMATION.halfLength(armySize) / SPAWN_OUT;
      }
      this.posX[i] = Math.max(-ARMY_MAX_HALF_WIDTH, Math.min(ARMY_MAX_HALF_WIDTH, this.target.x * SPAWN_OUT));
      this.posZ[i] = this.target.z * SPAWN_OUT;
    }

    // The gaps keep their places, so the formation is as big as before the obstacle.
    const size = Math.max(this.shown, armySize);
    // Nobody new stumbles while there are gaps: they could be picked.
    stumble.step(Math.max(0, dt), -this.speed > RUNNING && this.gaps === 0, this.posX, this.posZ, this.shown);
    if (stumble.figure >= 0) stumble.pose(stumblePose);

    const t = 1 - Math.exp(-CLOSE_RATE * Math.max(0, dt));
    this.halfWidth += (ARMY_FORMATION.halfWidth(size) - this.halfWidth) * t;
    this.halfLength += (ARMY_FORMATION.halfLength(size) - this.halfLength) * t;
    this.tankHalfLength += (ARMY_FORMATION.halfLength(size) - this.tankHalfLength) * (1 - Math.exp(-TANK_RATE * Math.max(0, dt)));
    squeezeShape(squeeze, this.halfWidth, this.shape);
    this.tankLimit = ground ? Math.max(0, ground.halfLength - TANK_LENGTH / 2) / Math.max(1e-3, ground.fit) : Infinity;
    if (ground) this.fitInto(ground);
    const { width, length, shiftX } = this.shape;
    const tail = (this.tail = tailOffset(trail, this.halfLength));
    let drawn = 0;
    for (let i = 0; i < this.shown; i++) {
      if (this.gone[i]) continue;
      ARMY_FORMATION.offset(i, size, this.target);
      const px = (this.posX[i] = this.posX[i]! + (this.target.x - this.posX[i]!) * t);
      const pz = (this.posZ[i] = this.posZ[i]! + (this.target.z - this.posZ[i]!) * t);
      const phase = time * 12 + i * 1.7;
      // The army runs towards −z, so the rear is at positive pz.
      const drawnX = x + shiftX + this.aside(i, px * width, pz * length) + trailOffset(tail, pz, this.halfLength);
      let figureX = drawnX;
      let y = Math.abs(Math.sin(phase)) * 0.08;
      let figureZ = z + pz * length;
      let lean = RUN_LEAN;
      let roll = Math.sin(phase) * 0.08;
      if (i === stumble.figure) {
        figureX += stumblePose.x;
        y = y * stumblePose.bob + stumblePose.y;
        figureZ += stumblePose.z;
        lean += stumblePose.lean;
        roll = roll * stumblePose.bob + stumblePose.roll;
      }
      if (ground) y += ground.heightAt(figureZ);
      this.dummy.position.set(Math.max(-edge, Math.min(edge, figureX)), y, figureZ);
      this.dummy.rotation.set(-lean, 0, roll);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(drawn++, this.dummy.matrix);
    }
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Packs the formation into the room there is: shorter, and wider as far as that goes. */
  private fitInto(ground: ArmyGround): void {
    if (this.halfLength <= ground.halfLength) return;
    const length = ground.halfLength / this.halfLength;
    const width = Math.max(1, Math.min(1 / length, ground.halfWidth / this.halfWidth));
    this.shape.length *= 1 + (length - 1) * ground.fit;
    this.shape.width *= 1 + (width - 1) * ground.fit;
  }

  /**
   * Lets those fall whom the obstacles took: as many figures as their share of
   * the army, always the ones deepest inside. Returns how many soldiers they
   * stand for, at most `lost`.
   */
  private fallAtObstacles(obstacles: ArmyObstacles, lost: number, falling?: FallingView): number {
    let left = this.size;
    let hit = 0;
    for (const h of obstacles.hits) {
      const soldiers = Math.min(h.lost, lost - hit);
      if (soldiers <= 0) break;
      const { obstacle } = obstacles.states[h.index]!;
      const rect = obstacleRect(obstacle, obstacles.time);
      // The logic takes whole places of the formation, so this is a whole number up to its rounding.
      let falls = Math.round((this.figures * soldiers) / left);
      for (; falls > 0; falls--) {
        const j = this.deepest(rect);
        this.fall(j, falling, obstacle, rect);
        this.leaveGap(j);
      }
      left -= soldiers;
      hit += soldiers;
    }
    return hit;
  }

  /** The figure deepest inside `rect`, or the nearest to it. */
  private deepest(rect: TrackRect): number {
    let best = 0;
    let nearest = Infinity;
    for (let i = 0; i < this.shown; i++) {
      if (this.gone[i]) continue;
      const d = distanceFrom(rect, this.drawnX(i), -this.drawnZ(i));
      if (d >= nearest) continue;
      nearest = d;
      best = i;
    }
    return best;
  }

  private drawnX(i: number): number {
    return Math.max(-this.edge, Math.min(this.edge, this.freeX(i)));
  }

  /** Before the edge of the bridge has its say. */
  private freeX(i: number): number {
    return this.x + this.shape.shiftX + this.aside(i, this.posX[i]! * this.shape.width, this.posZ[i]! * this.shape.length);
  }

  /** Sideways offset of figure `i` whose place is at (x, z) from the army's middle: beside the tanks, if there are any. */
  private aside(i: number, x: number, z: number): number {
    let room = 0;
    let left = Infinity;
    let right = -Infinity;
    for (let slot = 0; slot < MAX_TANKS; slot++) {
      const wanted = this.tankRoom[slot]!;
      if (wanted === 0) continue;
      room = Math.max(room, wanted);
      left = Math.min(left, this.tankAside[slot]! - TANK_WIDTH / 2);
      right = Math.max(right, this.tankAside[slot]! + TANK_WIDTH / 2);
    }
    if (room === 0) return x;
    const away = Math.abs(z - this.tankZ) - TANK_LENGTH / 2 - FIGURE_RADIUS;
    room *= Math.max(0, Math.min(1, 1 - away / ASIDE_BLEND));
    const nearest = (right - left) / 2 + ASIDE_GAP;
    const furthest = nearest + ASIDE_CLOSER;
    const off = x - (left + right) / 2;
    if (room === 0 || Math.abs(off) >= furthest) return x;
    const side = off === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(off);
    const beside = nearest + (Math.abs(off) * ASIDE_CLOSER) / furthest;
    return x + (side * beside - off) * room;
  }

  private drawnZ(i: number): number {
    return this.z + this.posZ[i]! * this.shape.length;
  }

  /** Figure `j` falls over, or the way `obstacle` (covering `rect`) has it. It stays in the formation until its place is taken. */
  private fall(j: number, falling?: FallingView, obstacle?: Obstacle, rect?: TrackRect): void {
    if (!falling) return;
    const { speed, edge, stumblePose } = this;
    const fallX = this.drawnX(j);
    const fallZ = this.drawnZ(j);
    if (rect && obstacle?.kind === 'abyss') {
      const half = Math.max(0, rect.width / 2 - HOLE_MARGIN);
      const inX = Math.max(rect.x - half, Math.min(rect.x + half, fallX));
      falling.soldierDrops(fallX, fallZ, speed, inX, -rect.distance - rect.depth / 2 + HOLE_MARGIN);
    } else if (rect && obstacle?.kind === 'hammer') {
      // Right below the head it is crushed; whoever runs into the head bounces off it.
      if (distanceFrom(rect, fallX, -fallZ) < 0) falling.soldierCrushed(fallX, fallZ);
      else falling.soldier(fallX, fallZ, 0);
    } else if (j === this.stumble.figure) {
      // He falls from the position he was drawn in.
      const lean = RUN_LEAN + stumblePose.lean;
      const upright = Math.cos(stumblePose.roll);
      const upX = -Math.sin(stumblePose.roll);
      const upZ = -upright * Math.sin(lean);
      const free = this.freeX(j);
      const middleX = Math.max(-edge, Math.min(edge, free + stumblePose.x)) + upX * STAND_Y;
      const middleZ = fallZ + stumblePose.z + upZ * STAND_Y;
      falling.soldier(middleX, middleZ, speed, stumblePose.y + upright * Math.cos(lean) * STAND_Y, upX, upZ);
    } else {
      falling.soldier(fallX, fallZ, speed);
    }
  }

  private leaveGap(j: number): void {
    this.gone[j] = 1;
    this.gaps++;
    this.posX[j] = this.posZ[j] = Infinity;
    if (this.stumble.figure === j) this.stumble.figure = -1;
  }

  /** Past the obstacle: the others move up. From the last gap on, so the outermost place is always taken. */
  private closeGaps(): void {
    const { posX, posZ, target, stumble } = this;
    const size = Math.max(this.shown, this.size);
    for (let j = this.shown - 1; j >= 0; j--) {
      if (!this.gone[j]) continue;
      ARMY_FORMATION.offset(j, size, target);
      posX[j] = target.x;
      posZ[j] = target.z;
      stumble.figure = closeGap(posX, posZ, this.shown--, j, stumble.figure);
    }
    this.clearGaps();
  }

  private clearGaps(): void {
    this.gone.fill(0);
    this.gaps = 0;
  }
}

/**
 * True while the army is beside an obstacle. A little longer than in the logic:
 * those who replace the fallen appear up to `behind` the army's middle, and not over the abyss.
 */
function isBeside(states: readonly ObstacleState[], distance: number, behind: number): boolean {
  for (const { status, reach } of states) {
    if (status === 'passing') return true;
    if (status === 'passed' && distance - behind <= reach.distance + reach.depth / 2 + FIGURE_RADIUS) return true;
  }
  return false;
}
