import { SteerInput } from '../../core/input/steer-input.ts';
import { createArmyTrail, resetArmyTrail, stepArmyTrail } from '../../core/logic/army-trail.ts';
import { createEdgeSqueeze, resetEdgeSqueeze, stepEdgeSqueeze } from '../../core/logic/edge-squeeze.ts';
import {
  STEER_RESPONSIVENESS,
  steerBy,
  stepSteering,
  type SteeringConfig,
  type SteeringState,
} from '../../core/logic/steering.ts';
import type { StumblePause } from '../../core/logic/stumble.ts';
import type { WeaponId } from '../../core/logic/weapons.ts';
import { ARMY_FORMATION, ArmyView, FORMATION_SPACING } from '../../core/render/army-view.ts';
import { NumberLabels } from '../../core/render/number-label.ts';
import type { Stage } from '../../app/render/stage.ts';
import { createLevelRun, stepLevel, type LevelRun } from './logic/level-run.ts';
import type { Level } from './logic/level-format.ts';
import { RUNNER_CONFIG } from './logic/runner-config.ts';
import { reachedStep } from './logic/stairs.ts';
import { lateralLimit } from './logic/track.ts';
import { CameraRig } from './render/camera-rig.ts';
import { LevelScene } from './render/level-scene.ts';

export interface RunnerOptions {
  /** The levels to play, in order. */
  readonly levels: readonly Level[];
  /** Army size every level starts with, or null for the level's own. */
  readonly startArmy: number | null;
  readonly startWeapon: WeaponId;
  /** Seconds of running between two stumbles of a soldier (#121); default: rarely. */
  readonly stumblePause?: StumblePause;
}

/**
 * The runner mode: steers the army down the track of one level and draws it.
 * It knows nothing about menus, pause or progress; main.ts calls `step` and
 * `draw` every frame, reads `level` for what happened and loads levels.
 */
export class Runner {
  /** The level being played: logic (LevelRun) and its views (LevelScene), built anew for every level and restart. */
  level: LevelRun;
  scene: LevelScene;

  private readonly army: ArmyView;
  private readonly labels = new NumberLabels();
  private readonly input: SteerInput;
  private readonly camera: CameraRig;
  // Formation (#14): the army centre may go as far as its formation stays on the bridge.
  private readonly steeringConfig: SteeringConfig = { halfWidth: 0, responsiveness: STEER_RESPONSIVENESS };
  private readonly steering: SteeringState = { x: 0, targetX: 0 };
  private readonly squeeze = createEdgeSqueeze(); // looks only (#96)
  private readonly trail = createArmyTrail(); // looks only (#102)
  private bestArmy: number | undefined;
  private time = 0;
  /** Steering runs inside the logic steps (#113), so its inertia is the same at any frame rate. */
  private readonly steer = (dt: number): number => {
    stepSteering(this.steering, dt, this.steeringConfig);
    return this.steering.x;
  };

  constructor(
    container: HTMLElement,
    private readonly stage: Stage,
    levelIndex: number,
    private readonly options: RunnerOptions,
  ) {
    this.army = new ArmyView(options.stumblePause);
    stage.scene.add(this.army.mesh, this.labels.mesh);
    this.level = this.createLevel(levelIndex);
    this.scene = new LevelScene(this.level, this.labels);
    stage.scene.add(this.scene.group);
    this.input = new SteerInput(container, { dragRange: this.level.track.width * 1.2, keySpeed: 9 });
    this.camera = new CameraRig(stage.camera, stage.fog, FORMATION_SPACING, this.level.army.count);
  }

  /** Replaces the current level by a fresh one. */
  load(levelIndex: number): void {
    this.scene.dispose();
    this.level = this.createLevel(levelIndex);
    this.scene = new LevelScene(this.level, this.labels);
    this.stage.scene.add(this.scene.group);
    this.steering.x = 0;
    this.steering.targetX = 0;
    resetEdgeSqueeze(this.squeeze);
    resetArmyTrail(this.trail);
    this.army.reset();
    this.camera.cancelSweep();
  }

  /**
   * Advances the game by `dt` seconds (0 while paused). Call every frame; the
   * army only runs and steers while `running`. Afterwards `level` tells
   * whether it entered the finale or the level was decided.
   */
  step(dt: number, running: boolean): void {
    const { level, scene, steering, steeringConfig } = this;
    this.time += dt;
    const steer = this.input.consume(dt);
    let cutOff = 0;
    if (running) {
      steeringConfig.halfWidth = lateralLimit(level.track, RUNNER_CONFIG.margin + ARMY_FORMATION.halfWidth(scene.shownCount()));
      cutOff = steerBy(steering, steer, steeringConfig);
      stepLevel(level, dt, this.steer);
      scene.handle(this.time);
      if (level.enteredFinale) this.camera.sweepTo(level.boss.x, scene.bossView.sceneZ); // a look at the boss and back (#17)
    }
    const tight = scene.nearObstacle(); // no squeeze and no trail there (#32)
    stepEdgeSqueeze(this.squeeze, cutOff, running && this.input.held && !tight, steering, steeringConfig.halfWidth, dt);
    stepArmyTrail(this.trail, level.shown.army.x, dt, tight);
  }

  /** True once the last shots, a contact fight or a "−N" have played out. */
  settled(): boolean {
    return this.scene.settled();
  }

  /** The multiplier of the bonus stairs for the army left after a victory (#33). */
  stairsMultiplier(): number {
    return reachedStep(this.level.army.count, this.bestArmy).multiplier;
  }

  /** True once the army has climbed the bonus stairs. They are not drawn yet (#34), so there is nothing to wait for. */
  stairsDone(): boolean {
    return true;
  }

  /** Places everything for this frame, camera included, between the last two logic steps (`level.shown`). Call once after `step`. */
  draw(dt: number): void {
    const { level, scene, army, labels, camera, squeeze, time } = this;
    // Logic runs forward along +distance; the scene runs towards −z.
    const { x: armyX, distance } = level.shown.army;
    const armyZ = -distance;
    const shownCount = scene.shownCount(); // crate bonus shows with the burst
    labels.begin(); // crates, enemies and the finale target add their numbers
    scene.update(dt, time, camera.zoom, squeeze);
    army.update(shownCount, armyX, armyZ, time, dt, squeeze, this.trail, lateralLimit(level.track, RUNNER_CONFIG.margin), scene.falling, scene.armyObstacles);
    scene.falling.update(dt); // both sides have reported who fell
    if (shownCount > 0) labels.add(String(shownCount), armyX + army.shiftX, 1.7 * camera.zoom, armyZ, 0.9 * camera.zoom);
    camera.update(dt, level.army.count, armyX, armyZ);
    labels.end(this.stage.camera);
  }

  private createLevel(index: number): LevelRun {
    const data = this.options.levels[index]!;
    this.bestArmy = data.bestArmy;
    return createLevelRun(
      data.track,
      this.options.startArmy ?? data.startArmy,
      this.options.startWeapon,
      data.boss,
      RUNNER_CONFIG,
    );
  }
}
