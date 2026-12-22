import { crateBonus } from '../../../core/logic/crates.ts';
import * as THREE from 'three';
import { BOOST_LABELS, WEAPON_ICONS } from '../../../core/render/weapon-icons.ts';
import { armyWidth } from '../../../core/logic/army.ts';
import type { EdgeSqueeze } from '../../../core/logic/edge-squeeze.ts';
import { GROUP_MAX_HALF_WIDTH, groupHalfLength, isWaiting } from '../../../core/logic/enemies.ts';
import type { TrackRect } from '../../../core/logic/collision.ts';
import { obstacleRect } from '../../../core/logic/obstacles.ts';
import { shieldsAhead, trackCrates, trackEnemies, trackObstacles } from '../logic/track.ts';
import type { LevelRun } from '../logic/level-run.ts';
import type { Shooter } from '../../../core/logic/sound-cues.ts';
import { VEHICLES, VEHICLE_KINDS, type VehicleKind } from '../../../core/logic/vehicles.ts';
import { BOOST_KINDS, WEAPONS, carriedLabel, groupLine, type CarriedWeapon, type WeaponBoost, type WeaponId } from '../../../core/logic/weapons.ts';
import { ARMY_FORMATION, FORMATION_SPACING } from '../../../core/render/army-view.ts';
import { BossView } from './boss-view.ts';
import { CratesView } from '../../../core/render/crates-view.ts';
import { CONTACT_TIME, EnemiesView } from '../../../core/render/enemies-view.ts';
import { FallingView } from '../../../core/render/falling-view.ts';
import { GatesView } from '../../../core/render/gates-view.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { ObstaclesView } from '../../../core/render/obstacles-view.ts';
import { ShotsView, meetingDistance, shotFlightTime } from '../../../core/render/shots-view.ts';
import { HELICOPTER_MUZZLE } from '../../../core/render/vehicle-models.ts';
import { VehiclesView } from '../../../core/render/vehicles-view.ts';
import { Track } from './track.ts';

/** How long a "−N" (contact, crate bounce, obstacle) stays up; the result waits for it. */
const LOSS_EFFECT_TIME = 1.1;
/** The "−N" of an obstacle that keeps taking soldiers waits here (share of its time) until it is done. */
const LOSS_EFFECT_HOLD = 0.2;
/** How long an upgrade from a crate (#27) or the weapon's new stage (#164) stays up: two lines to read. */
const BOOST_EFFECT_TIME = 1.6;
/** An army this close (track units) to an obstacle runs in plain formation, see `nearObstacle`. */
const OBSTACLE_NEAR = 4;
/** Width over which shots at a shooting gate land. */
const GATE_SHOT_SPREAD = 1;
/** The front of the boss is this far before its middle: rockets explode there. */
const BOSS_FRONT = 1;
/** A beam comes out this far behind its last hit, so it is seen to go through. Only the boss stops it. */
const BEAM_REST = 4;
/** Falling figures stay this far from the edge of the bridge. */
const FALL_MARGIN = 0.25;

/**
 * Everything drawn for one level (bridge, gates, crates, obstacles, enemy
 * groups, shots, boss) and the rule that what is shown follows the visible shots:
 * the views delay HP, kills and bursts by the tracers' flight time, and so
 * does what the army gets from a crate: weapon stage, soldiers and vehicles
 * (`carried`, `shownCount`, `vehicles`). A contact fight plays out over a short moment.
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
  /** The army's tanks and helicopters; the runner updates it once the army is placed. */
  readonly vehicles = new VehiclesView((x, z, radius) => this.shots.explosions.add(x, z, radius));
  /** What the army view needs to know about the obstacles; `time` is set in `update`. */
  readonly armyObstacles: { readonly states: LevelRun['obstacles']; readonly hits: LevelRun['obstacleHits']; time: number };
  /** The weapon as it is seen: its stage rises when the crate visibly bursts. */
  readonly carried: { weapon: WeaponId; stage: number };
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;
  /** Vehicles in those crates. */
  private readonly hiddenVehicles: Record<VehicleKind, number> = { tank: 0, helicopter: 0 };
  /** The abyss that took someone in this frame. */
  private hole: TrackRect | null = null;
  private readonly muzzle = { x: 0, y: 0, z: 0 };
  /** Seconds a "−N" from a contact, bounce, obstacle or boss strike is still on screen. */
  private lossEffect = 0;
  /** "−N" of the last boss strike or obstacle and how long it has been up. */
  private lossText = '';
  private lossSince = Infinity;
  /** The upgrade the army just got, how much and of what (or the symbol of its weapon and the new stage), and how long that has been up. */
  private boostText = '';
  private boostName = '';
  private boostSince = Infinity;
  /** Crates whose boost or stage has been shown. */
  private readonly boostsShown = new Set<number>();
  /** The last obstacle that took soldiers, and how many. */
  private lossIndex = -1;
  private lossSum = 0;

  /** The laser beams of one step, collected from their hits. */
  private readonly beams = { hits: 0, shots: 0, x: 0, end: 0, spread: 0, final: false };

  constructor(
    readonly level: LevelRun,
    private readonly labels: NumberLabels,
  ) {
    const track = level.track;
    this.carried = { weapon: level.armament.weapon, stage: level.armament.stage };
    this.gateView = new GatesView(level.gatePairs, level.gates.shooting, track.width, labels, this.carried, shieldsAhead(track));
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
      this.enemyView.mesh,
      this.falling.mesh,
      this.vehicles.group,
      this.bossView.group,
      this.shots.group,
    );
  }

  /** Feeds what the last `stepLevel` reported to the views. Call once after each step. */
  handle(time: number): void {
    const { level } = this;
    const army = level.army;
    this.gateView.handle(level.gateEvents, time);
    for (const e of level.gateEvents) if (e.type === 'gate' && e.gate.op === 'weapon') this.showStage({ weapon: e.gate.weapon, stage: e.stage ?? 1 });
    const { weapon } = this.carried;
    // Tracers fly to the middle of their target; rockets and shells explode at its front and beams flash there.
    const beams = this.beams;
    beams.hits = 0;
    let blastBy: Shooter | null = null;
    let blastX = Infinity;
    let blastAt = Infinity;
    for (const e of level.hits) {
      const { target } = e;
      const shooter: Shooter = e.by ?? weapon;
      const blast = blastOf(shooter);
      const atFront = blast > 0 || shooter === 'laser';
      let at = e.z;
      let spread: number;
      /** How far a beam goes on behind `at`, and how many of its hits it makes here. */
      let depth = 0;
      let line = 1;
      switch (target.kind) {
        case 'crate': {
          const { width } = level.field.crates[target.index]!.crate;
          spread = width * 0.8;
          depth = width;
          if (atFront) at -= width / 2;
          break;
        }
        case 'enemy': {
          const group = level.field.enemies[target.index]!;
          const count = group.count + e.killed;
          const width = armyWidth(count, FORMATION_SPACING, GROUP_MAX_HALF_WIDTH);
          spread = Math.max(0.8, width * 0.8);
          line = Math.max(1, Math.min(WEAPONS.laser.pierce - beams.hits, groupLine(count)));
          depth = line * FORMATION_SPACING;
          if (atFront) at -= groupHalfLength(count, FORMATION_SPACING);
          // The group comes towards the rocket or shell.
          if (blast > 0 && !isWaiting(group, army.distance)) {
            at = army.distance + meetingDistance(shooter, Math.max(0, at - army.distance), group.speed);
          }
          break;
        }
        case 'gate':
          spread = GATE_SHOT_SPREAD;
          break;
        case 'boss':
          // Aim at the model, which stands a little short of the logic's boss z.
          at = this.bossView.distance - (atFront ? BOSS_FRONT : 0);
          spread = 2;
          break;
      }
      // Same path as the final tracer: from the army centre to the target.
      const delay = shotFlightTime(shooter, Math.hypot(e.x - army.x, at - army.distance));
      if (target.kind === 'crate') this.crateView.hit(target.index, e.damage, delay);
      else if (target.kind === 'enemy') this.enemyView.hit(target.index, e.killed, delay, e.shots);
      else if (target.kind === 'gate') this.gateView.hit(target.index, e.shots, delay);
      else this.bossView.hit(e.damage, delay);

      if (shooter === 'laser') {
        // One beam through all targets of this step: it ends at the last one.
        for (let k = 0; k < line; k++) this.shots.pierce(-at - k * FORMATION_SPACING, beams.hits + k === 0);
        if (beams.hits === 0) beams.shots = 0;
        beams.shots = Math.max(beams.shots, Math.ceil(e.shots / line));
        beams.final = e.destroyed || (beams.hits > 0 && beams.final);
        beams.hits += line;
        beams.x = e.x;
        beams.spread = spread;
        beams.end = at + depth + (target.kind === 'boss' ? 0 : BEAM_REST);
        continue;
      }
      // What the blast of the last rocket or shell reaches needs none of its own.
      if (blast > 0) {
        if (shooter === blastBy && Math.abs(e.z - blastAt) <= blast && Math.abs(e.x - blastX) <= blast) continue;
        blastBy = shooter;
        blastX = e.x;
        blastAt = e.z;
      }
      if (e.by) {
        this.vehicleShots(e.by, e.shots, e.x, -at, delay);
        continue;
      }
      this.shots.fire(e.shots, e.x, -at, spread, e.destroyed);
    }
    if (beams.hits > 0) this.shots.fire(beams.shots, beams.x, -beams.end, beams.spread, beams.final);
    for (const c of level.contacts) {
      this.enemyView.contact(c.index, c.lost, c.gap);
      if (c.lost > 0) this.lossEffect = CONTACT_PLUS_LABEL;
    }
    for (const b of level.bounces) if (b.lost > 0) this.lossEffect = LOSS_EFFECT_TIME;
    this.hole = null;
    for (const o of level.obstacleHits) {
      const { obstacle } = level.obstacles[o.index]!;
      if (obstacle.kind === 'abyss') this.hole = obstacleRect(obstacle, level.shown.time);
      // One number per obstacle, counting up while it takes more and more.
      const more = o.index === this.lossIndex;
      this.lossIndex = o.index;
      this.lossSum = more ? this.lossSum + o.lost : o.lost;
      this.showLoss(this.lossSum, more ? Math.min(this.lossSince, LOSS_EFFECT_TIME * LOSS_EFFECT_HOLD) : 0);
    }
    // Boss strike: the boss slams, the soldiers fall when its shock wave arrives.
    for (const s of level.strikes) this.bossView.strike(s.killed, army.distance);
  }

  /** Shows `shots` of one kind of vehicle, each from another one's guns to (x, z), scene coordinates. */
  private vehicleShots(kind: VehicleKind, shots: number, x: number, z: number, flightTime: number): void {
    const { vehicles, muzzle } = this;
    for (let n = Math.min(shots, vehicles.count(kind)); n > 0; n--) {
      if (!vehicles.shoot(kind, this.level.army.vehicles, muzzle)) return;
      if (kind === 'tank') this.shots.shell(muzzle, x, z, flightTime);
      else this.shots.streaks(muzzle, HELICOPTER_MUZZLE.x, x, z, flightTime);
    }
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
    let stagesInFlight = 0;
    this.hiddenBonus = 0;
    for (const kind of VEHICLE_KINDS) this.hiddenVehicles[kind] = 0;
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
      if (content.kind === 'vehicle') this.hiddenVehicles[content.vehicle]++;
    }
    const { weapon, stage } = level.armament;
    if (weapon !== this.carried.weapon || stagesInFlight === 0) this.carried.stage = stage;
    this.carried.weapon = weapon;
    if (this.boostSince < BOOST_EFFECT_TIME) {
      // Higher than a "−N", so both can be read.
      const y = 3.5 + (this.boostSince / BOOST_EFFECT_TIME) * 0.6;
      this.labels.add(this.boostText, army.x, y * labelScale, -army.distance, 0.6 * labelScale);
      this.labels.add(this.boostName, army.x, (y - 0.45) * labelScale, -army.distance, 0.34 * labelScale);
    }
    this.boostSince += dt;
    const playingOut = this.enemyView.armyContactPending() + this.bossView.armyStrikePending() > 0;
    this.vehicles.sync(level.army.vehicles, this.hiddenVehicles, playingOut, this.shownCount(), level.obstacleHits.length > 0, this.hole);
    this.shots.update(dt, this.carried.weapon, this.shownSoldiers(), army.x, -army.distance, squeeze);
  }

  /** An upgrade the army got rises above it. */
  private showBoost(boost: WeaponBoost): void {
    const kind = BOOST_KINDS.find((k) => boost[k] > 0) ?? 'fireRate';
    this.boostText = `+${boost[kind]} %`;
    this.boostName = BOOST_LABELS[kind];
    this.boostSince = 0;
  }

  /** The weapon the army has now, with its stage, rises above it (#164). */
  private showStage(weapon: CarriedWeapon): void {
    this.boostText = WEAPON_ICONS[weapon.weapon];
    this.boostName = carriedLabel(weapon);
    this.boostSince = 0;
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

  /** The soldiers among them: the number shown without the vehicles shown. */
  shownSoldiers(): number {
    return Math.max(0, this.shownCount() - this.vehicles.strength);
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

/** Radius of the explosion where a shot lands, 0 for none. */
function blastOf(shooter: Shooter): number {
  return shooter === 'tank' || shooter === 'helicopter' ? VEHICLES[shooter].gun.blastRadius : WEAPONS[shooter].blastRadius;
}

/** A contact "−N" rises after the fight itself (CONTACT_TIME) for LOSS_EFFECT_TIME. */
const CONTACT_PLUS_LABEL = CONTACT_TIME + LOSS_EFFECT_TIME;
