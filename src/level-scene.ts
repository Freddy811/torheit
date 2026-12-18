import * as THREE from 'three';
import { armyWidth } from './logic/army.ts';
import { trackCrates, trackEnemies } from './logic/track.ts';
import type { LevelRun } from './logic/level-run.ts';
import type { WeaponId } from './logic/weapons.ts';
import { FORMATION_SPACING } from './render/army-view.ts';
import { CratesView } from './render/crates-view.ts';
import { CONTACT_TIME, EnemiesView } from './render/enemies-view.ts';
import { FinaleTargetView } from './render/finale-target-view.ts';
import { GatesView } from './render/gates-view.ts';
import type { NumberLabels } from './render/number-label.ts';
import { ShotsView, shotFlightTime } from './render/shots-view.ts';
import { Track } from './render/track.ts';

/** How long a "−N" (contact or crate bounce) stays up; the result waits for it. */
const LOSS_EFFECT_TIME = 1.1;

/**
 * Everything drawn for one level (bridge, gates, crates, enemy groups, shots,
 * boss) and the rule that what is shown follows the visible shots:
 * the views delay HP, kills and bursts by the tracers' flight time, and so
 * does the army's new weapon and soldier bonus from a crate (`shownWeapon`,
 * `shownCount`). A contact fight plays out over a short moment.
 *
 * Built anew for every level; `dispose` frees its GPU resources. The army,
 * camera and number labels live across levels (main.ts).
 */
export class LevelScene {
  readonly group = new THREE.Group();
  readonly shots = new ShotsView();
  readonly gateView: GatesView;
  readonly crateView: CratesView;
  readonly enemyView: EnemiesView;
  readonly targetView: FinaleTargetView;
  /** Weapon the tracers show: switches when the crate visibly bursts. */
  private shownWeapon: WeaponId;
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;
  /** Seconds a "−N" from a contact, bounce or boss strike is still on screen. */
  private lossEffect = 0;
  /** "−N" of the last boss strike and how long it has been up. */
  private strikeText = '';
  private strikeSince = Infinity;

  constructor(
    readonly level: LevelRun,
    private readonly labels: NumberLabels,
  ) {
    const track = level.track;
    this.shownWeapon = level.armament.weapon;
    this.gateView = new GatesView(level.gatePairs, track.width, labels);
    this.crateView = new CratesView(trackCrates(track), labels);
    this.enemyView = new EnemiesView(trackEnemies(track), labels);
    this.targetView = new FinaleTargetView(level.boss, labels);
    this.group.add(
      new Track(track).group,
      this.gateView.group,
      this.crateView.group,
      this.enemyView.mesh,
      this.targetView.mesh,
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
          const width = armyWidth(level.field.enemies[e.target.index]!.count + e.killed, FORMATION_SPACING);
          this.enemyView.hit(e.target.index, e.killed, delay);
          this.shots.fire(e.shots, e.x, -e.z, Math.max(0.8, width * 0.8), e.destroyed);
          break;
        }
        case 'boss':
          this.targetView.hit(e.damage, delay);
          this.shots.fire(e.shots, e.x, -e.z, 2, e.destroyed);
          break;
      }
    }
    for (const c of level.contacts) {
      this.enemyView.contact(c.index, c.lost, c.gap);
      if (c.lost > 0) this.lossEffect = CONTACT_PLUS_LABEL;
    }
    for (const b of level.bounces) if (b.lost > 0) this.lossEffect = LOSS_EFFECT_TIME;
    for (const s of level.strikes) {
      if (s.killed === 0) continue;
      this.strikeText = `−${s.killed}`;
      this.strikeSince = 0;
      this.lossEffect = LOSS_EFFECT_TIME;
    }
  }

  /**
   * Advances the effects and places everything for this frame (dt 0 while
   * paused). Call between `labels.begin()` and `labels.end()`.
   */
  update(dt: number, time: number, labelScale = 1): void {
    const { level } = this;
    const army = level.army;
    const crates = level.field.crates;
    this.gateView.update(army.distance, time);
    this.crateView.update(dt, crates, army.distance, time, labelScale);
    this.enemyView.update(dt, level.field.enemies, army.distance, army.x, time, labelScale);
    this.targetView.update(dt, army.distance, labelScale);
    this.lossEffect = Math.max(0, this.lossEffect - dt);

    // Boss strike: the soldiers fall at once, a "−N" rises above the army
    // (placeholder until the boss view with its slam, #17).
    this.strikeSince += dt;
    if (this.strikeSince < LOSS_EFFECT_TIME) {
      const k = this.strikeSince / LOSS_EFFECT_TIME;
      this.labels.add(this.strikeText, army.x, (2.6 + k * 1.2) * labelScale, -army.distance, 0.8 * labelScale);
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
    this.shots.update(dt, this.shownWeapon, this.shownCount(), army.x, -army.distance);
  }

  /**
   * Army size to show: the logic's count without crate bonuses still in
   * flight, plus soldiers whose contact loss is still being played out.
   */
  shownCount(): number {
    return Math.max(0, this.level.army.count - this.hiddenBonus) + this.enemyView.armyContactPending();
  }

  /**
   * True once the screen shows what the logic decided: no army loss, crate
   * bonus or boss damage in flight and no "−N" still rising.
   */
  settled(): boolean {
    return (
      this.hiddenBonus === 0 &&
      this.enemyView.armyContactPending() === 0 &&
      this.lossEffect === 0 &&
      (this.level.boss.hp > 0 || this.targetView.shownGone)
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
