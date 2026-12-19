import * as THREE from 'three';
import { armyWidth } from '../../../core/logic/army.ts';
import type { EdgeSqueeze } from '../../../core/logic/edge-squeeze.ts';
import { GROUP_MAX_HALF_WIDTH } from '../../../core/logic/enemies.ts';
import { trackCrates, trackEnemies, trackObstacles } from '../logic/track.ts';
import type { LevelRun } from '../logic/level-run.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import { ARMY_FORMATION, FORMATION_SPACING } from '../../../core/render/army-view.ts';
import { BossView } from './boss-view.ts';
import { CratesView } from '../../../core/render/crates-view.ts';
import { CONTACT_TIME, EnemiesView } from '../../../core/render/enemies-view.ts';
import { FallingView } from '../../../core/render/falling-view.ts';
import { GatesView } from '../../../core/render/gates-view.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { ObstaclesView } from '../../../core/render/obstacles-view.ts';
import { ShotsView, shotFlightTime } from '../../../core/render/shots-view.ts';
import { Track } from './track.ts';

/** How long a "−N" (contact, crate bounce, obstacle) stays up; the result waits for it. */
const LOSS_EFFECT_TIME = 1.1;
/** The "−N" of an obstacle that keeps taking soldiers waits here (share of its time) until it is done. */
const LOSS_EFFECT_HOLD = 0.2;
/** An army this close (track units) to an obstacle runs in plain formation, see `nearObstacle`. */
const OBSTACLE_NEAR = 4;
/** Width over which shots at a shooting gate land. */
const GATE_SHOT_SPREAD = 1;
/** Falling figures stay this far from the edge of the bridge. */
const FALL_MARGIN = 0.25;

/**
 * Everything drawn for one level (bridge, gates, crates, obstacles, enemy
 * groups, shots, boss) and the rule that what is shown follows the visible shots:
 * the views delay HP, kills and bursts by the tracers' flight time, and so
 * does the army's new weapon and soldier bonus from a crate (`shownWeapon`,
 * `shownCount`). A contact fight plays out over a short moment.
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
  /** What the army view needs to know about the obstacles; `time` is set in `update`. */
  readonly armyObstacles: { readonly states: LevelRun['obstacles']; readonly hits: LevelRun['obstacleHits']; time: number };
  /** Weapon the tracers show: switches when the crate visibly bursts. */
  private shownWeapon: WeaponId;
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;
  /** Seconds a "−N" from a contact, bounce, obstacle or boss strike is still on screen. */
  private lossEffect = 0;
  /** "−N" of the last boss strike or obstacle and how long it has been up. */
  private lossText = '';
  private lossSince = Infinity;
  /** The last obstacle that took soldiers, and how many. */
  private lossIndex = -1;
  private lossSum = 0;

  constructor(
    readonly level: LevelRun,
    private readonly labels: NumberLabels,
  ) {
    const track = level.track;
    this.shownWeapon = level.armament.weapon;
    this.gateView = new GatesView(level.gatePairs, level.gates.shooting, track.width, labels);
    this.crateView = new CratesView(trackCrates(track), labels);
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
      this.enemyView.mesh,
      this.falling.mesh,
      this.bossView.group,
      this.shots.mesh,
    );
  }

  /** Feeds what the last `stepLevel` reported to the views. Call once after each step. */
  handle(time: number): void {
    const { level } = this;
    const army = level.army;
    this.gateView.handle(level.gateEvents, time);
    for (const e of level.hits) {
      // Same path as the final tracer: from the army centre to the target.
      const delay = shotFlightTime(this.shownWeapon, Math.hypot(e.x - army.x, e.z - army.distance));
      switch (e.target.kind) {
        case 'crate': {
          const width = level.field.crates[e.target.index]!.crate.width;
          this.crateView.hit(e.target.index, e.damage, delay);
          this.shots.fire(e.shots, e.x, -e.z, width * 0.8, e.destroyed);
          break;
        }
        case 'enemy': {
          const count = level.field.enemies[e.target.index]!.count + e.killed;
          const width = armyWidth(count, FORMATION_SPACING, GROUP_MAX_HALF_WIDTH);
          this.enemyView.hit(e.target.index, e.killed, delay);
          this.shots.fire(e.shots, e.x, -e.z, Math.max(0.8, width * 0.8), e.destroyed);
          break;
        }
        case 'gate': {
          this.gateView.hit(e.target.index, e.shots, delay);
          this.shots.fire(e.shots, e.x, -e.z, GATE_SHOT_SPREAD, e.destroyed);
          break;
        }
        case 'boss': {
          // Aim at the model, which stands a little short of the logic's boss z.
          const bossDelay = shotFlightTime(this.shownWeapon, Math.hypot(e.x - army.x, this.bossView.distance - army.distance));
          this.bossView.hit(e.damage, bossDelay);
          this.shots.fire(e.shots, e.x, this.bossView.sceneZ, 2, e.destroyed);
          break;
        }
      }
    }
    for (const c of level.contacts) {
      this.enemyView.contact(c.index, c.lost, c.gap);
      if (c.lost > 0) this.lossEffect = CONTACT_PLUS_LABEL;
    }
    for (const b of level.bounces) if (b.lost > 0) this.lossEffect = LOSS_EFFECT_TIME;
    for (const o of level.obstacleHits) {
      // One number per obstacle, counting up while it takes more and more.
      const more = o.index === this.lossIndex;
      this.lossIndex = o.index;
      this.lossSum = more ? this.lossSum + o.lost : o.lost;
      this.showLoss(this.lossSum, more ? Math.min(this.lossSince, LOSS_EFFECT_TIME * LOSS_EFFECT_HOLD) : 0);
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
    this.gateView.update(dt, army.distance, time);
    this.crateView.update(dt, crates, army.distance, time, labelScale);
    this.enemyView.update(dt, enemies, army.distance, army.x, time, labelScale);
    this.armyObstacles.time = level.shown.time;
    this.obstacleView.update(level.shown.time, army.distance, labelScale);
    const fight = level.fight;
    this.bossView.update(dt, army.distance, fight?.status === 'fighting' ? fight.nextStrikeIn + lag : Infinity, labelScale, this.enemiesGone());
    this.lossEffect = Math.max(0, this.lossEffect - dt);

    // The strike's shock wave reached the army: its soldiers fall, a "−N" rises.
    const struck = this.bossView.takeArrival();
    if (struck > 0) {
      this.showLoss(struck, 0);
    }
    this.lossSince += dt;
    if (this.lossSince < LOSS_EFFECT_TIME) {
      const k = this.lossSince / LOSS_EFFECT_TIME;
      this.labels.add(this.lossText, army.x, (2.6 + k * 1.2) * labelScale, -army.distance, 0.8 * labelScale);
    }

    // Crate content shows once the crate visibly bursts.
    let weaponInFlight = false;
    this.hiddenBonus = 0;
    for (let i = 0; i < crates.length; i++) {
      if (!this.crateView.burstInFlight(i, crates[i]!)) continue;
      const content = crates[i]!.crate.content;
      if (content.kind === 'weapon') weaponInFlight = true;
      else this.hiddenBonus += content.amount;
    }
    if (!weaponInFlight) this.shownWeapon = level.armament.weapon;
    this.shots.update(dt, this.shownWeapon, this.shownCount(), army.x, -army.distance, squeeze);
  }

  /** A "−N" above the army, rising since `since` seconds. */
  private showLoss(soldiers: number, since: number): void {
    this.lossText = `−${soldiers}`;
    this.lossSince = since;
    this.lossEffect = LOSS_EFFECT_TIME - since;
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
   * bonus or boss damage in flight and no "−N" still rising.
   */
  settled(): boolean {
    return (
      this.hiddenBonus === 0 &&
      this.enemyView.armyContactPending() === 0 &&
      this.bossView.armyStrikePending() === 0 &&
      this.lossEffect === 0 &&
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

/** A contact "−N" rises after the fight itself (CONTACT_TIME) for LOSS_EFFECT_TIME. */
const CONTACT_PLUS_LABEL = CONTACT_TIME + LOSS_EFFECT_TIME;
