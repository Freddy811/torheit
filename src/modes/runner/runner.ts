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
import { createSlowMotion, startSlowMotion, stepSlowMotion } from '../../core/logic/slow-motion.ts';
import type { SoundCue } from '../../core/logic/sound-cues.ts';
import type { StumblePause } from '../../core/logic/stumble.ts';
import { upgradeEffects, type UpgradeSteps } from '../../core/logic/upgrades.ts';
import type { WeaponId } from '../../core/logic/weapons.ts';
import { ARMY_FORMATION, ArmyView, FORMATION_SPACING } from '../../core/render/army-view.ts';
import { NumberLabels } from '../../core/render/number-label.ts';
import { shotFlightTime } from '../../core/render/shots-view.ts';
import type { Stage } from '../../app/render/stage.ts';
import { STEP_DEPTH, STEP_HEIGHT, climbDone, climbPose, createClimb, createClimbPose, stepClimb, type Climb } from './logic/climb.ts';
import { createLevelRun, stepLevel, type LevelRun } from './logic/level-run.ts';
import { BOSS_FALL, createLevelSounds, levelCues, resetLevelSounds } from './logic/level-sounds.ts';
import type { Level } from './logic/level-format.ts';
import { RUNNER_CONFIG } from './logic/runner-config.ts';
import { starsFor } from './logic/star-rating.ts';
import { STAIRS, reachedStep } from './logic/stairs.ts';
import { withSmallerHordes } from './logic/smaller-hordes.ts';
import { lateralLimit } from './logic/track.ts';
import { CameraRig } from './render/camera-rig.ts';
import { LevelScene } from './render/level-scene.ts';
import { StairsView } from './render/stairs-view.ts';

/** The beaten boss is gone after 1/n of the way to the bonus stairs. */
const BOSS_SHRINK = 5;
/** Height of the army's number at camera zoom 1. */
const NUMBER_Y = 1.7;
/** With tanks, the army's number comes at least this far towards the camera, so they never hide it. */
const NUMBER_FRONT = 3;
/** Unless the army is tiny, its tanks are right behind the number: it comes down by this much between these half-lengths, at this rate (1/s). */
const NUMBER_DROP = 1.05;
const NUMBER_DROP_FROM = 0.8;
const NUMBER_DROP_TO = 1.7;
const NUMBER_DROP_RATE = 6;

export interface RunnerOptions {
  /** The levels to play, in order. */
  readonly levels: readonly Level[];
  /** Army size every level starts with, or null for the level's own plus the upgrades. */
  readonly startArmy: number | null;
  /** Weapon every level starts with, or null for the one from the upgrades. */
  readonly startWeapon: WeaponId | null;
  /** The upgrades bought so far; asked whenever a level is built. */
  readonly upgrades: () => UpgradeSteps;
  /** Percent by which the hordes of a level are smaller (#40); asked whenever a level is built. */
  readonly hordeCut: (levelIndex: number) => number;
  /** Seconds of running between two stumbles of a soldier (#121); default: rarely. */
  readonly stumblePause?: StumblePause;
  /** Whether the camera may shake (#42); asked at every hit. Default: yes. */
  readonly mayShake?: () => boolean;
  /** Something in the level is to be heard (#43). */
  readonly play?: (cue: SoundCue) => void;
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
  private readonly sounds = createLevelSounds();
  private bestArmy: number | undefined;
  /** The climb up the bonus stairs (#34), from a victory until the next level. */
  private climb: Climb | null = null;
  private readonly climbPose = createClimbPose();
  private readonly stairs = new StairsView();
  /** From the last hit on the boss on (#42). */
  private readonly slowMotion = createSlowMotion();
  private realDt = 0;
  private time = 0;
  /** How far the army's number has come down for the tanks. */
  private numberDrop = 0;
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
    stage.scene.add(this.army.mesh, this.labels.mesh, this.stairs.group);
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
    resetLevelSounds(this.sounds);
    this.army.reset();
    this.numberDrop = 0;
    this.slowMotion.since = null;
    this.camera.cancelSweep();
    this.climb = null;
    this.stairs.reset();
  }

  /**
   * Advances the game by a frame of `realDt` seconds (0 while paused). Call
   * every frame; the army only runs and steers while `running`. Afterwards
   * `level` tells whether it entered the finale or the level was decided.
   * Returns the game time played, which is less in slow motion: everything
   * else that belongs to the game goes by it, too.
   */
  step(realDt: number, running: boolean): number {
    const { level, scene, steering, steeringConfig } = this;
    if (running && level.outcome === 'victory' && scene.bossView.shownGone && startSlowMotion(this.slowMotion)) this.options.play?.(BOSS_FALL);
    const dt = stepSlowMotion(this.slowMotion, realDt);
    this.realDt = realDt;
    this.time += dt;
    const steer = this.input.consume(dt);
    let cutOff = 0;
    if (running) {
      steeringConfig.halfWidth = lateralLimit(level.track, RUNNER_CONFIG.margin + ARMY_FORMATION.halfWidth(scene.shownCount()));
      cutOff = steerBy(steering, steer, steeringConfig);
      stepLevel(level, dt, this.steer);
      scene.handle(this.time);
      const { play } = this.options;
      if (play) for (const cue of levelCues(this.sounds, level, scene.carried.weapon, dt, shotFlightTime)) play(cue);
      if (level.enteredFinale) this.camera.sweepTo(level.boss.x, scene.bossView.sceneZ); // a look at the boss and back (#17)
    }
    const tight = scene.nearObstacle(); // no squeeze and no trail there (#32)
    stepEdgeSqueeze(this.squeeze, cutOff, running && this.input.held && !tight, steering, steeringConfig.halfWidth, dt);
    stepArmyTrail(this.trail, level.shown.army.x, dt, tight);
    return dt;
  }

  /** True once the last shots, a contact fight or a "−N" have played out. */
  settled(): boolean {
    return this.scene.settled();
  }

  /** The multiplier of the bonus stairs for the army left after a victory (#33). */
  stairsMultiplier(): number {
    return reachedStep(this.level.army.count, this.bestArmy).multiplier;
  }

  /** The stars a victory with the army left is worth (#49). */
  stars(): number {
    return starsFor(this.level.army.count, this.bestArmy);
  }

  /** The army climbs the bonus stairs. Call every frame after a victory until `stairsDone`. */
  climbStairs(dt: number): void {
    if (!this.climb) {
      const { army, shown } = this.level;
      this.climb = createClimb(army.count, this.bestArmy, shown.army.x, shown.army.distance);
      this.stairs.start(this.climb);
      this.camera.showStairs((STAIRS.length / 2) * STEP_HEIGHT, -this.climb.base - (STAIRS.length / 2) * STEP_DEPTH);
    }
    stepClimb(this.climb, dt);
  }

  /** True once the army has stood on its step for a moment. */
  stairsDone(): boolean {
    return this.climb !== null && climbDone(this.climb);
  }

  /** Places everything for this frame, camera included, between the last two logic steps (`level.shown`). Call once after `step` with the time it returned. */
  draw(dt: number): void {
    const { level, scene, army, labels, camera, squeeze, time } = this;
    // Logic runs forward along +distance; the scene runs towards −z.
    const climb = this.climb ? climbPose(this.climb, this.climbPose) : null;
    const { x: armyX, distance } = climb ?? level.shown.army;
    const armyZ = -distance;
    const shownCount = climb?.count ?? scene.shownCount(); // crate bonus shows with the burst
    const ground = climb ? this.stairs : undefined;
    const edge = climb ? Infinity : lateralLimit(level.track, RUNNER_CONFIG.margin);
    if (climb) scene.bossView.size = Math.max(0, 1 - climb.approach * BOSS_SHRINK);
    labels.begin(); // crates, enemies and the finale target add their numbers
    scene.update(dt, time, camera.zoom, squeeze);
    ground?.update(labels);
    army.update(shownCount, armyX, armyZ, time, dt, squeeze, this.trail, edge, scene.falling, scene.armyObstacles, ground);
    scene.tanks.update(dt, army, armyX, armyZ, ground);
    ground?.updateStaying(time);
    scene.falling.update(dt); // both sides have reported who fell
    const drop = scene.tanks.count > 0 ? NUMBER_DROP * Math.min(1, Math.max(0, army.length - NUMBER_DROP_FROM) / (NUMBER_DROP_TO - NUMBER_DROP_FROM)) : 0;
    this.numberDrop += (drop - this.numberDrop) * (1 - Math.exp(-NUMBER_DROP_RATE * dt));
    // On the stairs the army takes up less room, so its number comes down to it.
    const labelY = ground ? ground.heightAt(armyZ) + (NUMBER_Y - 0.6 * ground.fit) * camera.zoom : (NUMBER_Y - this.numberDrop) * camera.zoom;
    const front = scene.tanks.count > 0 ? Math.max(NUMBER_FRONT, army.length + 1) : 0;
    if (shownCount > 0) labels.add(String(shownCount), armyX + army.shiftX, labelY, armyZ, 0.9 * camera.zoom, 0, Infinity, front);
    // A "−N" is down in the crowd: seen as if it stood before it.
    scene.drawTexts(labels, armyX + army.shiftX, labelY, ground ? labelY : NUMBER_Y * camera.zoom, armyZ, Math.max(NUMBER_FRONT, army.length + 1));
    const jolt = scene.takeJolt();
    if (jolt > 0 && (this.options.mayShake?.() ?? true)) camera.shake(jolt);
    camera.update(dt, level.army.count, armyX, armyZ, this.realDt);
    labels.end(this.stage.camera);
  }

  private createLevel(index: number): LevelRun {
    const data = this.options.levels[index]!;
    this.bestArmy = data.bestArmy; // stays the measure without upgrades (#33) and help (#40)
    const { extraSoldiers, startWeapon, boost } = upgradeEffects(this.options.upgrades());
    return createLevelRun(
      withSmallerHordes(data.track, this.options.hordeCut(index)),
      this.options.startArmy ?? data.startArmy + extraSoldiers,
      this.options.startWeapon ?? startWeapon,
      data.boss,
      RUNNER_CONFIG,
      boost,
    );
  }
}
