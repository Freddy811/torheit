import { crateBonus } from '../../../core/logic/crates.ts';
import * as THREE from 'three';
import { BOOST_LABELS, WEAPON_ICONS } from '../../../core/render/weapon-icons.ts';
import { armyWidth } from '../../../core/logic/army.ts';
import type { EdgeSqueeze } from '../../../core/logic/edge-squeeze.ts';
import { ARROW_FLIGHT, GROUP_MAX_HALF_WIDTH, groupHalfLength, isWaiting } from '../../../core/logic/enemies.ts';
import type { GatePassedEvent } from '../../../core/logic/gate-pairs.ts';
import type { TrackRect } from '../../../core/logic/collision.ts';
import { obstacleRect } from '../../../core/logic/obstacles.ts';
import { trackCrates, trackEnemies, trackObstacles } from '../logic/track.ts';
import type { LevelRun } from '../logic/level-run.ts';
import { MAX_TANKS } from '../../../core/logic/tanks.ts';
import type { Shooter } from '../../../core/logic/sound-cues.ts';
import { BOOST_KINDS, WEAPONS, carriedLabel, type CarriedWeapon, type WeaponBoost, type WeaponId } from '../../../core/logic/weapons.ts';
import { ARMY_FORMATION, FORMATION_SPACING } from '../../../core/render/army-view.ts';
import { BossView } from './boss-view.ts';
import { CratesView } from '../../../core/render/crates-view.ts';
import { CONTACT_TIME, EnemiesView } from '../../../core/render/enemies-view.ts';
import { FallingView } from '../../../core/render/falling-view.ts';
import { GatesView } from '../../../core/render/gates-view.ts';
import { Confetti } from '../../../core/render/confetti.ts';
import { gateLabel, isGoodGate } from '../../../core/logic/gates.ts';
import { ArmyTexts } from '../../../core/render/army-texts.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { ObstaclesView } from '../../../core/render/obstacles-view.ts';
import { ShotsView, meetingDistance, shellBlast, shotFlightTime } from '../../../core/render/shots-view.ts';
import { TanksView, type Muzzle } from '../../../core/render/tanks-view.ts';
import { Track } from './track.ts';

/** The text of a × gate is bigger than the others by this factor. */
const TIMES_SCALE = 1.25;
/** An army this close (track units) to an obstacle runs in plain formation, see `nearObstacle`. */
const OBSTACLE_NEAR = 4;
/** Width over which shots at a shooting gate land. */
const GATE_SHOT_SPREAD = 1;
/** The front of the boss is this far before its middle: rockets explode there. */
const BOSS_FRONT = 1;
/** How hard the camera shakes (#42), as a share of the most it can. Only these: shots and explosions never stop. */
export const JOLT_BOSS = 1;
export const JOLT_CRATE = 0.8;
export const JOLT_OBSTACLE = 0.6;
/** Falling figures stay this far from the edge of the bridge. */
const FALL_MARGIN = 0.25;

/**
 * Everything drawn for one level (bridge, gates, crates, obstacles, enemy
 * groups, shots, boss) and the rule that what is shown follows the visible shots:
 * the views delay HP, kills and bursts by the tracers' flight time, and so
 * does what the army gets from a crate: weapon stage, soldiers and tanks
 * (`carried`, `shownCount`, `tanks`). A contact fight plays out over a short moment.
 *
 * Built anew for every level; `dispose` frees its GPU resources. The army,
 * camera and number labels live across levels (runner.ts).
 */
export class LevelScene {
  readonly group = new THREE.Group();
  readonly shots = new ShotsView();
  readonly gateView: GatesView;
  readonly crateView: CratesView;
  readonly enemyView: EnemiesView;
  readonly obstacleView: ObstaclesView;
  readonly bossView: BossView;
  /** Soldiers and enemies falling over; the runner updates it once the army is placed too. */
  readonly falling: FallingView;
  /** The army's tanks; the runner updates it once the army is placed. */
  readonly tanks = new TanksView((x, z, radius) => this.shots.explosions.add(x, z, radius));
  /** What the army view needs to know about the obstacles; `time` is set in `update`. */
  readonly armyObstacles: { readonly states: LevelRun['obstacles']; readonly hits: LevelRun['obstacleHits']; time: number };
  /** The weapon as it is seen: its stage rises when the crate visibly bursts. */
  readonly carried: { weapon: WeaponId; stage: number };
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;
  /** The abyss that took someone in this frame. */
  private hole: TrackRect | null = null;
  /** Of the tanks that fired in this frame. */
  private readonly muzzles: readonly Muzzle[] = Array.from({ length: MAX_TANKS }, () => ({ x: 0, y: 0, z: 0 }));
  /** What gates, crates and losses did to the army, at its number; the result waits for the losses. */
  private readonly texts = new ArmyTexts();
  /** Shoots up at × gates (#41). */
  readonly confetti = new Confetti();
  /** The camera's zoom as of the last `update`. */
  private zoom = 1;
  /** Crates whose boost or stage has been shown. */
  private readonly boostsShown = new Set<number>();
  /** The last obstacle that took soldiers, and how many. */
  private lossIndex = -1;
  private lossSum = 0;
  /** The hardest hit not taken yet. */
  private jolt = 0;

  constructor(
    readonly level: LevelRun,
    labels: NumberLabels,
  ) {
    const track = level.track;
    this.carried = { weapon: level.armament.weapon, stage: level.armament.stage };
    this.gateView = new GatesView(level.gatePairs, level.gates.shooting, track.width, labels, this.carried);
    this.crateView = new CratesView(trackCrates(track), labels, this.carried);
    this.falling = new FallingView(track.width / 2 - FALL_MARGIN);
    this.enemyView = new EnemiesView(trackEnemies(track), labels, this.falling);
    this.armyObstacles = { states: level.obstacles, hits: level.obstacleHits, time: 0 };
    this.obstacleView = new ObstaclesView(trackObstacles(track), track.width);
    this.bossView = new BossView(level.boss, labels, track.width);
    this.group.add(
      new Track(track).group,
      this.gateView.group,
      this.crateView.group,
      this.obstacleView.group,
      this.enemyView.group,
      this.falling.mesh,
      this.tanks.mesh,
      this.bossView.group,
      this.shots.group,
      this.confetti.mesh,
    );
  }

  /** Feeds what the last `stepLevel` reported to the views. Call once after each step. */
  handle(time: number): void {
    const { level } = this;
    const army = level.army;
    this.gateView.handle(level.gateEvents, time);
    for (const e of level.gateEvents) if (e.type === 'gate') this.passGate(e);
    const { weapon } = this.carried;
    // Tracers fly to the middle of their target; rockets and shells explode at its front.
    const soldiers = this.shownCount();
    const shells = this.tanks.fired(army.tanks, this.muzzles);
    let blastBy: Shooter | null = null;
    let blastX = Infinity;
    let blastAt = Infinity;
    for (const e of level.hits) {
      const { target } = e;
      const shooter: Shooter = e.by ?? weapon;
      const blast = shooter === 'tank' ? shellBlast(soldiers) : WEAPONS[shooter].blastRadius;
      let at = e.z;
      let spread: number;
      switch (target.kind) {
        case 'crate': {
          const { width } = level.field.crates[target.index]!.crate;
          spread = width * 0.8;
          if (blast > 0) at -= width / 2;
          break;
        }
        case 'enemy': {
          const group = level.field.enemies[target.index]!;
          const count = group.count + e.killed;
          const width = armyWidth(count, FORMATION_SPACING, GROUP_MAX_HALF_WIDTH);
          spread = Math.max(0.8, width * 0.8);
          if (blast > 0) {
            at -= groupHalfLength(count, FORMATION_SPACING);
            // The group comes towards the rocket or shell.
            if (!isWaiting(group, army.distance)) at = army.distance + meetingDistance(shooter, Math.max(0, at - army.distance), group.speed);
          }
          break;
        }
        case 'gate':
          spread = GATE_SHOT_SPREAD;
          break;
        case 'boss':
          // Aim at the model, which stands a little short of the logic's boss z.
          at = this.bossView.distance - (blast > 0 ? BOSS_FRONT : 0);
          spread = 2;
          break;
      }
      // Same path as the final tracer: from the army centre to the target.
      const delay = shotFlightTime(shooter, Math.hypot(e.x - army.x, at - army.distance));
      if (target.kind === 'crate') this.crateView.hit(target.index, e.damage, delay);
      else if (target.kind === 'enemy') this.enemyView.hit(target.index, e.killed, delay, e.shots, e.damage);
      else if (target.kind === 'gate') this.gateView.hit(target.index, e.shots, delay);
      else this.bossView.hit(e.damage, delay);

      // What the blast of the last rocket or shell reaches needs none of its own.
      if (blast > 0) {
        if (shooter === blastBy && Math.abs(e.z - blastAt) <= blast && Math.abs(e.x - blastX) <= blast) continue;
        blastBy = shooter;
        blastX = e.x;
        blastAt = e.z;
      }
      if (e.by) {
        // A shell worth more than its target needs goes on to the next one: seen as one shell for each.
        for (let i = 0; i < shells; i++) this.shots.shell(this.muzzles[i]!, e.x, -at, delay);
        continue;
      }
      this.shots.fire(e.shots, e.x, -at, spread, e.destroyed);
    }
    for (const c of level.contacts) {
      this.enemyView.contact(c.index, c.lost, c.gap);
      // After the fight itself: the number still counts down until then.
      if (c.lost > 0) this.texts.loss(`−${c.lost}`, CONTACT_TIME);
    }
    if (level.volleys.length > 0) {
      const { count, x, distance } = army;
      const lands = distance + ARMY_FORMATION.halfLength(count) + (level.fight ? 0 : level.config.speed * ARROW_FLIGHT);
      for (const v of level.volleys) this.enemyView.volley(v.index, v.arrows, x, ARMY_FORMATION.halfWidth(count), lands);
    }
    for (const a of level.arrowHits) if (a.lost > 0) this.texts.loss(`−${a.lost}`);
    for (const b of level.bounces) {
      if (b.lost > 0) this.texts.loss(`−${b.lost}`);
      this.jolt = Math.max(this.jolt, JOLT_CRATE);
    }
    this.hole = null;
    for (const o of level.obstacleHits) {
      const { obstacle } = level.obstacles[o.index]!;
      if (obstacle.kind === 'abyss') this.hole = obstacleRect(obstacle, level.shown.time);
      // One number per obstacle, counting up while it takes more and more.
      const more = o.index === this.lossIndex;
      this.lossIndex = o.index;
      const before = this.lossSum;
      this.lossSum = more ? before + o.lost : o.lost;
      if (more) this.texts.raiseLoss(`−${before}`, `−${this.lossSum}`);
      else {
        this.texts.loss(`−${this.lossSum}`);
        this.jolt = Math.max(this.jolt, JOLT_OBSTACLE); // once, however long it goes on
      }
    }
    // Boss strike: the boss slams, the soldiers fall when its shock wave arrives.
    for (const s of level.strikes) this.bossView.strike(s.killed, army.distance);
  }

  /**
   * Advances the effects and places everything for this frame (dt 0 while
   * paused), where `level.shown` says. Call between `labels.begin()` and
   * `labels.end()`.
   */
  update(dt: number, time: number, labelScale = 1, squeeze?: Readonly<EdgeSqueeze>): void {
    const { level } = this;
    const { army, enemies, lag } = level.shown;
    const crates = level.field.crates;
    this.gateView.update(dt, army.distance, time, level.shown.time);
    this.crateView.update(dt, crates, army.distance, time, labelScale);
    this.enemyView.update(dt, enemies, army.distance, time, labelScale);
    this.armyObstacles.time = level.shown.time;
    this.obstacleView.update(level.shown.time, army.distance, labelScale);
    const fight = level.fight;
    this.bossView.update(dt, army.distance, fight?.status === 'fighting' ? fight.nextStrikeIn + lag : Infinity, labelScale, this.enemiesGone());
    this.zoom = labelScale;
    this.texts.update(dt);
    this.confetti.update(dt);

    if (this.bossView.takeSlam()) this.jolt = Math.max(this.jolt, JOLT_BOSS);

    // The strike's shock wave reached the army: its soldiers fall, a "−N" pops up.
    const struck = this.bossView.takeArrival();
    if (struck > 0) this.texts.loss(`−${struck}`);

    // Crate content shows once the crate visibly bursts.
    let stagesInFlight = 0;
    this.hiddenBonus = 0;
    let hiddenTanks = 0;
    for (let i = 0; i < crates.length; i++) {
      const { boost, stage } = crates[i]!;
      if (!this.crateView.burstInFlight(i, crates[i]!)) {
        if ((boost || stage) && !this.boostsShown.has(i)) {
          this.boostsShown.add(i);
          if (boost) this.showBoost(boost);
          else this.showStage(level.armament);
        }
        continue;
      }
      const content = crates[i]!.crate.content;
      if (content.kind === 'weapon') stagesInFlight++;
      else this.hiddenBonus += crateBonus(content);
      if (content.kind === 'tank') hiddenTanks++;
    }
    const { weapon, stage } = level.armament;
    if (weapon !== this.carried.weapon || stagesInFlight === 0) this.carried.stage = stage;
    this.carried.weapon = weapon;
    this.tanks.sync(level.army.tanks, hiddenTanks, this.shownCount() > 0, this.hole);
    this.shots.update(dt, this.carried.weapon, this.shownCount(), army.x, -army.distance, squeeze);
  }

  /** How hard something hit since the last call (0: nothing did), for the camera. */
  takeJolt(): number {
    const { jolt } = this;
    this.jolt = 0;
    return jolt;
  }

  /** An upgrade the army got rises above it. */
  private showBoost(boost: WeaponBoost): void {
    const kind = BOOST_KINDS.find((k) => boost[k] > 0) ?? 'fireRate';
    this.texts.title(`+${boost[kind]} %`, BOOST_LABELS[kind]);
  }

  /** The weapon the army has now, with its stage, rises above it (#164). */
  private showStage(weapon: CarriedWeapon): void {
    this.texts.title(WEAPON_ICONS[weapon.weapon], carriedLabel(weapon));
  }

  /** The army went through a gate: what it did pops up, a × gate throws confetti (#41). */
  private passGate({ gate, stage, pairIndex, side }: GatePassedEvent): void {
    if (gate.op === 'weapon') {
      this.showStage({ weapon: gate.weapon, stage: stage ?? 1 });
      return;
    }
    if (!isGoodGate(gate)) {
      this.texts.loss(gateLabel(gate));
      return;
    }
    const times = gate.op === 'mul';
    this.texts.gain(gateLabel(gate), times ? TIMES_SCALE : 1);
    if (!times) return;
    const { level } = this;
    const [x0, x1] = this.gateView.posts(pairIndex, side, level.shown.time);
    const z = -level.gatePairs[pairIndex]!.distance;
    this.confetti.burst((x0 + x1) / 2, z, x1 - x0, level.fight ? 0 : level.config.speed, this.zoom);
  }

  /** Adds what `ArmyTexts` shows for an army number at height `y`, or `gainY` without room for tanks; `front` as for that number. Call after `update`. */
  drawTexts(labels: NumberLabels, x: number, y: number, gainY: number, z: number, front: number): void {
    this.texts.draw(labels, x, y, gainY, z, this.zoom, front);
  }

  /**
   * True from shortly before an obstacle until the army is past it. The army is
   * then drawn without squeeze and trail: whoever is seen beside the saw is
   * beside it, and only those seen in it fall.
   */
  nearObstacle(): boolean {
    const { army, obstacles } = this.level;
    const front = army.distance + ARMY_FORMATION.halfLength(army.count);
    for (const o of obstacles) {
      if (o.status === 'passing') return true;
      if (o.status === 'ahead' && front > o.reach.distance - o.reach.depth / 2 - OBSTACLE_NEAR) return true;
    }
    return false;
  }

  /**
   * Army size to show: the logic's count without crate bonuses still in
   * flight, plus soldiers whose contact loss is still being played out or
   * whom a boss strike's shock wave has not reached yet.
   */
  shownCount(): number {
    return (
      Math.max(0, this.level.army.count - this.hiddenBonus) +
      this.enemyView.armyContactPending() +
      this.bossView.armyStrikePending()
    );
  }

  /** True once every enemy group is off the screen, also the figures whose last shots are in flight. */
  private enemiesGone(): boolean {
    for (let i = 0; i < this.level.field.enemies.length; i++) if (!this.enemyView.shownGone(i)) return false;
    return true;
  }

  /**
   * True once the screen shows what the logic decided: no army loss, crate
   * bonus or boss damage in flight and no "−N" still up.
   */
  settled(): boolean {
    return (
      this.hiddenBonus === 0 &&
      this.enemyView.armyContactPending() === 0 &&
      this.bossView.armyStrikePending() === 0 &&
      !this.texts.showsLoss &&
      (this.level.boss.hp > 0 || this.bossView.shownGone)
    );
  }

  /** Frees the geometries and materials of this level (not the shared labels). */
  dispose(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of materials) m.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.group.removeFromParent();
  }
}
