import { SteerInput } from './input/steer-input.ts';
import { LevelScene } from './level-scene.ts';
import { LEVELS, RUN_SPEED } from './levels.ts';
import { createArmyTrail, resetArmyTrail, stepArmyTrail } from './logic/army-trail.ts';
import { createEdgeSqueeze, resetEdgeSqueeze, stepEdgeSqueeze } from './logic/edge-squeeze.ts';
import { frameDt } from './logic/frame-dt.ts';
import {
  START_ARMY,
  askReset,
  cancelReset,
  createGameFlow,
  endLevel,
  enterFinale,
  gameDt,
  nextLevel,
  pause,
  resetProgress,
  resume,
  startLevel,
  storageProgressStore,
  toMenu,
  togglePause,
  updateFlow,
} from './logic/game-flow.ts';
import { createLevelRun, stepLevel, type LevelRun, type LevelRunConfig } from './logic/level-run.ts';
import { STEER_RESPONSIVENESS, steerBy, stepSteering, type SteeringConfig, type SteeringState } from './logic/steering.ts';
import { lateralLimit } from './logic/track.ts';
import { STARTING_WEAPON, type WeaponId } from './logic/weapons.ts';
import { ARMY_FORMATION, ARMY_MAX_HALF_WIDTH, ArmyView, FORMATION_SPACING } from './render/army-view.ts';
import { CameraRig } from './render/camera-rig.ts';
import { FlowOverlay } from './render/flow-overlay.ts';
import { FpsMeter } from './render/fps-meter.ts';
import { Hud } from './render/hud.ts';
import { MainMenu } from './render/main-menu.ts';
import { NumberLabels } from './render/number-label.ts';
import { ResultScreen } from './render/result-screen.ts';
import { Stage } from './render/stage.ts';

const EDGE_MARGIN = 0.25; // keeps the outer figures' bodies on the bridge
const MAX_DT = 1 / 20; // avoid huge jumps after a stalled tab
const LEVEL_CONFIG: LevelRunConfig = {
  speed: RUN_SPEED, // track units per second
  margin: EDGE_MARGIN,
  spacing: FORMATION_SPACING,
  maxHalfWidth: ARMY_MAX_HALF_WIDTH,
  enemyHoming: 2.5,
};

// Debug switches: ?army=300 start army, ?mg start with the machine gun,
// ?level=2 play that level (1-based), ?debug fps / draw-call meter.
const params = new URLSearchParams(location.search);
const START_SIZE = Math.max(0, Math.floor(Number(params.get('army')))) || START_ARMY;
const START_WEAPON: WeaponId = params.has('mg') ? 'machineGun' : STARTING_WEAPON;

const container = document.getElementById('game');
if (!container) throw new Error('#game container missing');

const stage = new Stage(container);
const army = new ArmyView();
const labels = new NumberLabels();
stage.scene.add(army.mesh, labels.mesh);

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // e.g. blocked storage: play without saving
  }
}
const flow = createGameFlow(LEVELS.length, storageProgressStore(localStorageOrNull()), START_SIZE);
const levelParam = Math.floor(Number(params.get('level')));
if (levelParam >= 1) flow.level = Math.min(levelParam, LEVELS.length) - 1;

// The level being played: logic (LevelRun) and its views (LevelScene), built
// anew for every level and restart.
function createLevel(): LevelRun {
  const data = LEVELS[flow.level]!;
  if (!params.has('army')) flow.startArmy = data.startArmy; // ?army=N overrides the level's start army
  return createLevelRun(data.track, flow.startArmy, START_WEAPON, data.boss, LEVEL_CONFIG);
}
let level = createLevel();
let scene = new LevelScene(level, labels);
stage.scene.add(scene.group);
function loadLevel(): void {
  scene.dispose();
  level = createLevel();
  scene = new LevelScene(level, labels);
  stage.scene.add(scene.group);
  steering.x = 0;
  steering.targetX = 0;
  resetEdgeSqueeze(squeeze);
  resetArmyTrail(trail);
  camera.cancelSweep();
}

// Formation (#14): the army centre may go as far as its formation stays on the bridge.
const steeringConfig: SteeringConfig = { halfWidth: 0, responsiveness: STEER_RESPONSIVENESS };
const steering: SteeringState = { x: 0, targetX: 0 };
const squeeze = createEdgeSqueeze(); // looks only (#96)
const trail = createArmyTrail(); // looks only (#102)
const steerLimit = (count: number) => lateralLimit(level.track, EDGE_MARGIN + ARMY_FORMATION.halfWidth(count));
const input = new SteerInput(container, { dragRange: level.track.width * 1.2, keySpeed: 9 });
const camera = new CameraRig(stage.camera, stage.fog, FORMATION_SPACING, level.army.count);

// Flow controls: the main menu or a tap on the overlay to start / continue, pause by button, P / Esc
// or when the tab is hidden.
function proceed(): void {
  if (flow.phase === 'menu' || flow.phase === 'start') startLevel(flow);
  else if (flow.phase === 'paused') resume(flow);
  else if (resultScreen.ready && nextLevel(flow)) loadLevel();
}
const hud = new Hud(container, () => pause(flow)); // level number + pause button (#8)
const overlay = new FlowOverlay(container, proceed, () => {
  if (toMenu(flow)) loadLevel();
});
const mainMenu = new MainMenu(container, {
  play: proceed,
  askReset: () => askReset(flow),
  cancelReset: () => cancelReset(flow),
  reset: () => {
    if (resetProgress(flow)) loadLevel();
  },
});
const resultScreen = new ResultScreen(container, proceed);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && cancelReset(flow)) return;
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
    togglePause(flow);
  } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
    e.preventDefault(); // no button click or page scroll on top
    proceed();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(flow);
});

// Dev server only: inspect the flow from the console (`__torheit.flow`).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__torheit = { flow, level: () => level, scene: () => scene };
}

const showFps = import.meta.env.DEV || params.has('debug');
const fps = showFps ? new FpsMeter(container, stage.renderer) : null;

let time = 0;
let last = performance.now();

function frame(now: number): void {
  const rawDt = frameDt(now, last, Infinity);
  last = now;
  const dt = gameDt(flow, rawDt, MAX_DT);
  time += dt;

  const steer = input.consume(dt);
  const steerable = flow.phase === 'run' || flow.phase === 'finale';
  let cutOff = 0;
  if (steerable) {
    steeringConfig.halfWidth = steerLimit(scene.shownCount());
    cutOff = steerBy(steering, steer, steeringConfig);
    stepSteering(steering, dt, steeringConfig);
    stepLevel(level, dt, steering.x);
    scene.handle(time);
    if (level.enteredFinale) {
      enterFinale(flow);
      camera.sweepTo(level.boss.x, scene.bossView.sceneZ); // a look at the boss and back (#17)
    }
    if (level.outcome !== null) endLevel(flow, level.outcome, level.army.count);
    // The result waits until the last shots, a contact fight or a "−N" have played out.
    updateFlow(flow, dt, scene.settled());
  }

  stepEdgeSqueeze(squeeze, cutOff, steerable && input.held, steering, steeringConfig.halfWidth, dt);
  stepArmyTrail(trail, level.army.x, dt);

  // Logic runs forward along +distance; the scene runs towards −z.
  const armyZ = -level.army.distance;
  const shownCount = scene.shownCount(); // crate bonus shows with the burst
  labels.begin(); // crates, enemies and the finale target add their numbers
  scene.update(dt, time, camera.zoom, squeeze);
  army.update(shownCount, level.army.x, armyZ, time, dt, squeeze, trail, lateralLimit(level.track, EDGE_MARGIN));
  if (shownCount > 0) labels.add(String(shownCount), level.army.x + army.shiftX, 1.7 * camera.zoom, armyZ, 0.9 * camera.zoom);
  labels.end();

  camera.update(dt, level.army.count, level.army.x, armyZ);
  hud.sync(flow);
  overlay.sync(flow);
  mainMenu.sync(flow);
  resultScreen.sync(flow, rawDt); // real time: the tap guard is about the player, not the game clock

  stage.render();
  fps?.tick(rawDt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
