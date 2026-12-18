import * as THREE from 'three';
import { armyWidth } from './logic/army.ts';
import { contactCrate, createCrateState, touchesCrate, type Crate, type CrateState } from './logic/crates.ts';
import type { TrackRun } from './logic/track.ts';
import { createArmament, stepShooting, type Armament, type Battlefield, type WeaponId } from './logic/weapons.ts';
import { FORMATION_SPACING } from './render/army-view.ts';
import { CratesView } from './render/crates-view.ts';
import type { NumberLabels } from './render/number-label.ts';
import { ShotsView, shotFlightTime } from './render/shots-view.ts';

/**
 * Wires auto-shooting and the crates into the placeholder level. Damage and
 * crate content come from the logic (`stepShooting`, `contactCrate`) at once;
 * what is shown waits for the visible shots: the crate view delays HP and
 * burst by the tracers' flight time, and so does the army's new weapon and
 * soldier bonus from a crate (see `shownWeapon`, `shownCount`).
 * Replaced by the real run state once the game loop owns a Battlefield (#19).
 */
export class ShootingDemo {
  readonly group = new THREE.Group();
  readonly shots = new ShotsView();
  readonly crateView: CratesView;
  private readonly field: Battlefield = { crates: [], enemies: [] };
  private armament: Armament;
  private run: TrackRun | null = null;
  /** Weapon the tracers show: switches when the crate visibly bursts. */
  private shownWeapon: WeaponId;
  /** Soldiers from crates that burst in the logic but not yet on screen. */
  private hiddenBonus = 0;

  constructor(
    private readonly crates: readonly Crate[],
    private readonly startWeapon: WeaponId,
    labels: NumberLabels,
  ) {
    this.armament = createArmament(startWeapon);
    this.shownWeapon = startWeapon;
    this.crateView = new CratesView(crates, labels);
    this.group.add(this.crateView.group, this.shots.mesh);
  }

  /**
   * Call once per frame after the run moved, between `labels.begin()` and
   * `labels.end()` (adds the crate numbers, scaled by `labelScale`). A new
   * run object resets the targets.
   */
  update(dt: number, run: TrackRun, time: number, labelScale = 1): void {
    if (run !== this.run) this.reset(run);
    const army = run.army;
    const armyZ = -army.distance;

    const events = stepShooting(this.armament, army, this.field, dt);
    for (const e of events) {
      if (e.target.kind !== 'crate') continue;
      const width = this.field.crates[e.target.index]!.crate.width;
      // Same path as the final tracer: from the army centre to the crate.
      const delay = shotFlightTime(this.shownWeapon, Math.hypot(e.x - army.x, e.z - army.distance));
      this.crateView.hit(e.target.index, e.damage, delay);
      this.shots.fire(e.shots, e.x, -e.z, width * 0.8, e.destroyed);
    }

    // Running into a crate with HP left: bounce off and lose soldiers.
    const width = armyWidth(army.count, FORMATION_SPACING);
    const crates = this.field.crates;
    for (let i = 0; i < crates.length; i++) {
      if (!touchesCrate(crates[i]!, army, width)) continue;
      const result = contactCrate(crates[i]!, { count: army.count, weapon: this.armament.weapon });
      crates[i] = result.state;
      army.count = result.army.count;
    }

    this.shots.update(dt, this.shownWeapon, this.shownCount(army.count), army.x, armyZ);
    this.crateView.update(dt, crates, army.distance, time, labelScale);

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
  }

  /** The logic's crate states of the current run. */
  get crateStates(): readonly CrateState[] {
    return this.field.crates;
  }

  /** Army size to show: the logic's count without crate bonuses still in flight. */
  shownCount(count: number): number {
    return Math.max(0, count - this.hiddenBonus);
  }

  private reset(run: TrackRun): void {
    this.run = run;
    this.armament = createArmament(this.startWeapon);
    this.shownWeapon = this.startWeapon;
    this.hiddenBonus = 0;
    this.field.crates = this.crates.map(createCrateState);
    this.shots.clear();
    this.crateView.reset();
  }
}
