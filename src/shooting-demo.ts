import * as THREE from 'three';
import { armyDepth, armyWidth } from './logic/army.ts';
import { contactCrate, createCrateState, touchesCrate, type Crate, type CrateState } from './logic/crates.ts';
import {
  createEnemyGroup,
  isInContact,
  moveEnemyGroup,
  resolveContact,
  type EnemyGroup,
  type EnemyGroupInit,
} from './logic/enemies.ts';
import type { TrackRun } from './logic/track.ts';
import { WEAPONS, createArmament, stepShooting, type Armament, type Battlefield, type WeaponId } from './logic/weapons.ts';
import { ARMY_MAX_HALF_WIDTH, FORMATION_SPACING } from './render/army-view.ts';
import { CratesView } from './render/crates-view.ts';
import { EnemiesView } from './render/enemies-view.ts';
import type { NumberLabels } from './render/number-label.ts';
import { ShotsView, shotFlightTime } from './render/shots-view.ts';

/** Lateral speed (units/s) at which a group in range closes in on the army. */
const ENEMY_HOMING = 2.5;

/**
 * Wires auto-shooting, the crates and the enemy groups into the placeholder
 * level: crates and groups are targets of the same `stepShooting`. Damage,
 * kills, crate content and the contact fight come from the logic
 * (`stepShooting`, `contactCrate`, `resolveContact`) at once; what is shown
 * waits for the visible shots: the crate and enemy views delay HP, kills and
 * burst by the tracers' flight time, and so does the army's new weapon and
 * soldier bonus from a crate (see `shownWeapon`, `shownCount`). A contact
 * fight is played out over a short moment on both numbers.
 * Replaced by the real run state once the game loop owns a Battlefield (#19).
 */
export class ShootingDemo {
  readonly group = new THREE.Group();
  readonly shots = new ShotsView();
  readonly crateView: CratesView;
  readonly enemyView: EnemiesView;
  private readonly field: Battlefield = { crates: [], enemies: [] };
  private armament: Armament;
  private run: TrackRun | null = null;
  /** Weapon the tracers show: switches when the crate visibly bursts. */
  private shownWeapon: WeaponId;
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;
  /** 1 once a group has had its contact fight (it stops walking). */
  private readonly fought: Uint8Array;

  constructor(
    private readonly crates: readonly Crate[],
    private readonly enemies: readonly EnemyGroupInit[],
    private readonly startWeapon: WeaponId,
    labels: NumberLabels,
  ) {
    this.armament = createArmament(startWeapon);
    this.shownWeapon = startWeapon;
    this.crateView = new CratesView(crates, labels);
    this.enemyView = new EnemiesView(enemies, labels);
    this.fought = new Uint8Array(enemies.length);
    this.group.add(this.crateView.group, this.enemyView.mesh, this.shots.mesh);
  }

  /**
   * Call once per frame after the run moved, between `labels.begin()` and
   * `labels.end()` (adds the crate and enemy numbers, scaled by
   * `labelScale`). A new run object resets the targets.
   */
  update(dt: number, run: TrackRun, time: number, labelScale = 1): void {
    if (run !== this.run) this.reset(run);
    const army = run.army;
    const armyZ = -army.distance;
    const enemies = this.field.enemies;
    const range = WEAPONS[this.armament.weapon].range;

    // Enemy groups walk towards the army; in range they close in sideways.
    for (let i = 0; i < enemies.length; i++) {
      const g = enemies[i]!;
      if (this.fought[i] || g.count === 0) continue;
      moveEnemyGroup(g, dt);
      if (g.z - army.distance <= range) {
        const step = ENEMY_HOMING * dt;
        g.x += Math.max(-step, Math.min(step, army.x - g.x));
      }
    }

    const events = stepShooting(this.armament, army, this.field, dt);
    for (const e of events) {
      if (e.target.kind === 'boss') continue;
      // Same path as the final tracer: from the army centre to the target.
      const delay = shotFlightTime(this.shownWeapon, Math.hypot(e.x - army.x, e.z - army.distance));
      if (e.target.kind === 'crate') {
        const width = this.field.crates[e.target.index]!.crate.width;
        this.crateView.hit(e.target.index, e.damage, delay);
        this.shots.fire(e.shots, e.x, -e.z, width * 0.8, e.destroyed);
      } else {
        const width = armyWidth(enemies[e.target.index]!.count + e.killed, FORMATION_SPACING);
        this.enemyView.hit(e.target.index, e.killed, delay);
        this.shots.fire(e.shots, e.x, -e.z, Math.max(0.8, width * 0.8), e.destroyed);
      }
    }

    // Contact: once both formations touch, both sides fall 1:1. The army's
    // front reaches half its (width-bounded, longer) formation ahead (#14).
    const armyRadius = armyDepth(army.count, FORMATION_SPACING, ARMY_MAX_HALF_WIDTH) / 2;
    for (let i = 0; i < enemies.length; i++) {
      const g = enemies[i]!;
      if (this.fought[i] || army.count === 0) continue;
      const reach = armyRadius + armyWidth(g.count, FORMATION_SPACING) / 2;
      if (!isInContact(g, army.distance, reach)) continue;
      const result = resolveContact(army.count, g.count);
      army.count = result.army;
      g.count = result.enemies;
      g.frontDamage = 0;
      this.fought[i] = 1;
      this.enemyView.contact(i, result.lost, g.z - army.distance);
    }

    // Running into a crate with HP left: bounce off and lose soldiers.
    const width = armyWidth(army.count, FORMATION_SPACING, ARMY_MAX_HALF_WIDTH);
    const depth = armyDepth(army.count, FORMATION_SPACING, ARMY_MAX_HALF_WIDTH);
    const crates = this.field.crates;
    for (let i = 0; i < crates.length; i++) {
      if (!touchesCrate(crates[i]!, army, width, depth)) continue;
      const result = contactCrate(crates[i]!, { count: army.count, weapon: this.armament.weapon });
      crates[i] = result.state;
      army.count = result.army.count;
    }

    this.crateView.update(dt, crates, army.distance, time, labelScale);
    this.enemyView.update(dt, enemies, army.distance, army.x, time, labelScale);

    // Crate content shows once the crate visibly bursts.
    let weaponInFlight = false;
    this.hiddenBonus = 0;
    for (let i = 0; i < crates.length; i++) {
      if (!this.crateView.burstInFlight(i, crates[i]!)) continue;
      const content = crates[i]!.crate.content;
      if (content.kind === 'weapon') weaponInFlight = true;
      else this.hiddenBonus += content.amount;
    }
    if (!weaponInFlight) this.shownWeapon = this.armament.weapon;
    this.shots.update(dt, this.shownWeapon, this.shownCount(army.count), army.x, armyZ);
  }

  /** The logic's crate states of the current run. */
  get crateStates(): readonly CrateState[] {
    return this.field.crates;
  }

  /** The logic's enemy groups of the current run. */
  get enemyStates(): readonly EnemyGroup[] {
    return this.field.enemies;
  }

  /**
   * Army size to show: the logic's count without crate bonuses still in
   * flight, plus soldiers whose contact loss is still being played out.
   */
  shownCount(count: number): number {
    return Math.max(0, count - this.hiddenBonus) + this.enemyView.armyContactPending();
  }

  private reset(run: TrackRun): void {
    this.run = run;
    this.armament = createArmament(this.startWeapon);
    this.shownWeapon = this.startWeapon;
    this.hiddenBonus = 0;
    this.field.crates = this.crates.map(createCrateState);
    this.field.enemies = this.enemies.map(createEnemyGroup);
    this.fought.fill(0);
    this.shots.clear();
    this.crateView.reset();
    this.enemyView.reset();
  }
}
