import { frameDt } from './app/logic/frame-dt.ts';
import {
  START_ARMY,
  askReset,
  backToLevels,
  buyUpgrade,
  cancelReset,
  chooseLevel,
  closeLevels,
  closeShop,
  createGameFlow,
  endLevel,
  enterFinale,
  finishStairs,
  gameDt,
  helpPercent,
  jumpToLevel,
  nextLevel,
  openLevels,
  openShop,
  pause,
  resetProgress,
  resume,
  startLevel,
  toMenu,
  togglePause,
  turnLevelPage,
  updateFlow,
} from './app/logic/game-flow.ts';
import { createHint, resetHint, updateHint } from './app/logic/hint.ts';
import { memoryProgressStore, storageProgressStore } from './app/logic/save.ts';
import { isAudible, phaseCue } from './app/logic/sound.ts';
import { FlowOverlay } from './app/render/flow-overlay.ts';
import { FpsMeter } from './app/render/fps-meter.ts';
import { HintText } from './app/render/hint-text.ts';
import { Hud } from './app/render/hud.ts';
import { LevelSelect } from './app/render/level-select.ts';
import { MainMenu } from './app/render/main-menu.ts';
import { ResultScreen } from './app/render/result-screen.ts';
import { Shop } from './app/render/shop.ts';
import { SoundButton } from './app/render/sound-button.ts';
import { Stage } from './app/render/stage.ts';
import { AudioOutput } from './core/audio/audio-output.ts';
import { SoundPlayer } from './core/audio/sound-player.ts';
import { STUMBLE_PAUSE, STUMBLE_PAUSE_OFTEN } from './core/logic/stumble.ts';
import { isWeaponId, type WeaponId } from './core/logic/weapons.ts';
import { BOOSTS_LEVEL } from './modes/runner/logic/boosts-level.ts';
import { ENEMIES_LEVEL } from './modes/runner/logic/enemies-level.ts';
import { GATES_LEVEL } from './modes/runner/logic/gates-level.ts';
import { LEVELS } from './modes/runner/logic/levels.ts';
import { MOVING_LEVEL } from './modes/runner/logic/moving-level.ts';
import { shootingGateInRange } from './modes/runner/logic/shoot-hint.ts';
import { OBSTACLES_LEVEL } from './modes/runner/logic/obstacles-level.ts';
import { STRESS_LEVEL } from './modes/runner/logic/stress-level.ts';
import { TANKS_LEVEL } from './modes/runner/logic/tanks-level.ts';
import { WEAPONS_LEVEL } from './modes/runner/logic/weapons-level.ts';
import { Runner } from './modes/runner/runner.ts';

const MAX_DT = 1 / 20; // avoid huge jumps after a stalled tab

// Debug switches: ?army=300 start army, ?mg start with the machine gun,
// ?level=2 play that level (1-based), ?debug fps / draw-call meter,
// ?stress measure the frame rate in a scene with full load (#22),
// ?gates try out shooting gates in a small test level (#24),
// ?obstacles the same for obstacles (#32),
// ?moving the same for gliding gates (#25),
// ?stumble a soldier stumbles every other second (#121),
// ?weapons all weapons from weapon gates and crates in a test level (#26),
// ?boosts upgrades from crates in a test level (#27),
// ?tanks the same for tanks (#30),
// ?enemies the same for runners and archers (#45),
// ?weapon=rocket start with that weapon (pistol, mp, machineGun, rocket).
const params = new URLSearchParams(location.search);
const START_SIZE = Math.max(0, Math.floor(Number(params.get('army')))) || START_ARMY;
const STRESS = params.has('stress');
/** A level outside of LEVELS to play instead of them. */
const TEST_LEVEL = STRESS
  ? STRESS_LEVEL
  : params.has('gates')
    ? GATES_LEVEL
    : params.has('obstacles')
      ? OBSTACLES_LEVEL
      : params.has('weapons')
        ? WEAPONS_LEVEL
        : params.has('moving')
          ? MOVING_LEVEL
          : params.has('tanks')
            ? TANKS_LEVEL
            : params.has('boosts')
              ? BOOSTS_LEVEL
              : params.has('enemies')
                ? ENEMIES_LEVEL
                : null;
const weaponParam = params.get('weapon');
/** Null: the weapon from the upgrades, at first the pistol. */
const START_WEAPON: WeaponId | null = isWeaponId(weaponParam)
  ? weaponParam
  : params.has('mg') || STRESS
    ? 'machineGun'
    : null;

const container = document.getElementById('game');
if (!container) throw new Error('#game container missing');

const stage = new Stage(container);

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // e.g. blocked storage: play without saving
  }
}
const levels = TEST_LEVEL ? [TEST_LEVEL] : LEVELS;
const savedStore = storageProgressStore(localStorageOrNull());
// Test levels must not touch what is saved; they only begin as silent as the game was left.
const store = TEST_LEVEL ? memoryProgressStore({}, savedStore.soundOn()) : savedStore;
const audio = new AudioOutput();
const sounds = new SoundPlayer(audio);
let soundOn = store.soundOn();
const flow = createGameFlow(levels.length, store, START_SIZE);
const levelParam = Math.floor(Number(params.get('level')));
if (levelParam >= 1) jumpToLevel(flow, levelParam - 1);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const runner = new Runner(container, stage, flow.level, {
  levels,
  startArmy: params.has('army') ? START_SIZE : null, // ?army=N overrides the level's start army
  startWeapon: START_WEAPON,
  upgrades: () => flow.upgrades,
  hordeCut: () => helpPercent(flow),
  stumblePause: params.has('stumble') ? STUMBLE_PAUSE_OFTEN : STUMBLE_PAUSE,
  mayShake: () => !reducedMotion.matches,
  play: (cue) => sounds.play(cue),
});
flow.startArmy = runner.level.army.count;
const shootHint = createHint('shootingGate', store); // at the first shooting gate ever met (#129)
function loadLevel(): void {
  resetHint(shootHint);
  runner.load(flow.level);
  flow.startArmy = runner.level.army.count;
}

function start(): void {
  if (startLevel(flow) && STRESS) fps?.startMeasuring();
}

// Flow controls: the main menu or a tap on the overlay to start / continue, pause by button, P / Esc
// or when the tab is hidden.
function proceed(): void {
  if (flow.phase === 'menu' || flow.phase === 'start') start();
  else if (flow.phase === 'paused') resume(flow);
  else if (flow.phase === 'shop') leaveShop();
  else if (resultScreen.ready && nextLevel(flow)) loadLevel();
}
/** Builds the level anew: it has to start with what was bought. */
function leaveShop(): void {
  if (closeShop(flow)) loadLevel();
}
/** From the pause, the result or the shop. */
function leaveForMenu(): void {
  if (!toMenu(flow)) return;
  sounds.stop(); // the pause only held them
  loadLevel();
}
const hud = new Hud(container, () => pause(flow)); // level number + pause button (#8)
const hintText = new HintText(container, 'Draufschießen!');
const overlay = new FlowOverlay(container, proceed, leaveForMenu);
const mainMenu = new MainMenu(container, {
  play: proceed,
  levels: () => openLevels(flow),
  shop: () => openShop(flow),
  askReset: () => askReset(flow),
  cancelReset: () => cancelReset(flow),
  reset: () => {
    if (resetProgress(flow)) loadLevel();
  },
});
const resultScreen = new ResultScreen(
  container,
  proceed,
  () => openShop(flow),
  () => {
    if (backToLevels(flow)) loadLevel();
  },
  leaveForMenu,
);
const levelSelect = new LevelSelect(container, {
  choose: (level) => {
    if (!chooseLevel(flow, level)) return;
    loadLevel();
    start();
  },
  turnPage: (by) => turnLevelPage(flow, by),
  back: () => closeLevels(flow),
});
const shop = new Shop(
  container,
  (id) => {
    const bought = buyUpgrade(flow, id);
    if (bought) sounds.play({ sound: 'coin' });
    return bought;
  },
  leaveShop,
  leaveForMenu,
);
const soundButton = new SoundButton(container, () => {
  soundOn = !soundOn;
  store.saveSoundOn(soundOn);
  if (!soundOn) sounds.stop();
  syncAudio();
});
/** Every frame, and at once when the page is hidden: then there are no more frames. */
function syncAudio(): void {
  audio.setRunning(isAudible(flow.phase, document.hidden, soundOn));
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && (cancelReset(flow) || closeLevels(flow))) return;
  if (e.code === 'Escape' && !e.repeat && flow.phase === 'shop') return leaveShop();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
    togglePause(flow);
  } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
    e.preventDefault(); // no button click or page scroll on top
    proceed();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(flow);
  syncAudio();
});

// Dev server only: inspect the flow from the console (`__torheit.flow`).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__torheit = { flow, level: () => runner.level, scene: () => runner.scene };
}

const showFps = import.meta.env.DEV || params.has('debug') || STRESS;
const fps = showFps ? new FpsMeter(container, stage.renderer) : null;

if (STRESS) start(); // no menu: the measurement begins at once

let last = performance.now();
let lastPhase = flow.phase;

function frame(now: number): void {
  const rawDt = frameDt(now, last, Infinity);
  last = now;
  const t0 = performance.now();
  const running = flow.phase === 'run' || flow.phase === 'finale';
  const dt = runner.step(gameDt(flow, rawDt, MAX_DT), running); // less in slow motion (#42)
  const t1 = performance.now();
  if (running) {
    const { enteredFinale, outcome, army } = runner.level;
    if (enteredFinale) enterFinale(flow);
    if (outcome !== null) endLevel(flow, outcome, army.count, runner.stairsMultiplier(), runner.stars());
    updateHint(shootHint, dt, shootingGateInRange(runner.level));
    updateFlow(flow, dt, runner.settled()); // the result waits until the last effects have played out
  }
  if (flow.phase === 'stairs') {
    runner.climbStairs(dt);
    if (runner.stairsDone()) finishStairs(flow);
  }
  runner.draw(dt);

  sounds.prepare();
  sounds.advance(dt);
  syncAudio();
  const cue = phaseCue(lastPhase, flow);
  if (cue) sounds.play(cue);
  lastPhase = flow.phase;

  hud.sync(flow);
  hintText.sync(running && shootHint.left > 0);
  overlay.sync(flow);
  mainMenu.sync(flow);
  resultScreen.sync(flow, rawDt); // real time: the tap guard is about the player, not the game clock
  levelSelect.sync(flow, rawDt);
  shop.sync(flow, rawDt);
  soundButton.sync(flow.phase, soundOn);

  const t2 = performance.now();
  stage.render();
  if (fps) {
    const cost = { logic: t1 - t0, scene: t2 - t1, render: performance.now() - t2 };
    fps.tick(rawDt, cost);
    if (flow.phase === 'run') fps.measure(rawDt, cost);
    else if (flow.phase !== 'paused') fps.finishMeasuring(); // the boss fight is no full load
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
