import * as THREE from 'three';
import { armyWidth } from './logic/army.ts';
import { contactCrate, createCrateState, touchesCrate, type Crate } from './logic/crates.ts';
import type { TrackRun } from './logic/track.ts';
import { createArmament, stepShooting, type Armament, type Battlefield, type WeaponId } from './logic/weapons.ts';
import { FORMATION_SPACING } from './render/army-view.ts';
import { ShotsView } from './render/shots-view.ts';

/**
 * Wires auto-shooting into the placeholder level so the shots (#10) can be
 * seen: crates are plain cubes without a number until the real crate view
 * (#12). Damage comes from `stepShooting`; the shots are only presentation.
 * Replaced by the real run state once the game loop owns a Battlefield (#19).
 */
export class ShootingDemo {
  readonly group = new THREE.Group();
  readonly shots = new ShotsView();
  private readonly crateMeshes: THREE.Mesh[];
  private readonly field: Battlefield = { crates: [], enemies: [] };
  private armament: Armament;
  private run: TrackRun | null = null;

  constructor(
    private readonly crates: readonly Crate[],
    private readonly startWeapon: WeaponId,
  ) {
    this.armament = createArmament(startWeapon);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({ color: '#b07a3c', flatShading: true });
    this.crateMeshes = crates.map((c) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.scale.setScalar(c.width);
      mesh.position.set(c.x, c.width / 2, -c.z);
      this.group.add(mesh);
      return mesh;
    });
    this.group.add(this.shots.mesh);
  }

  /** Call once per frame after the run moved. A new run object resets the targets. */
  update(dt: number, run: TrackRun): void {
    if (run !== this.run) this.reset(run);
    const army = run.army;

    const events = stepShooting(this.armament, army, this.field, dt);
    for (const e of events) {
      const width = e.target.kind === 'crate' ? this.field.crates[e.target.index]!.crate.width : 1;
      this.shots.fire(e.shots, e.x, -e.z, width * 0.8);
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
    for (let i = 0; i < crates.length; i++) this.crateMeshes[i]!.visible = crates[i]!.status === 'standing';
    this.shots.update(dt, this.armament.weapon, army.count, army.x, -army.distance);
  }

  private reset(run: TrackRun): void {
    this.run = run;
    this.armament = createArmament(this.startWeapon);
    this.field.crates = this.crates.map(createCrateState);
    this.shots.clear();
  }
}
