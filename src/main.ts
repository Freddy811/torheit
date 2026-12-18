import { createArmy } from './logic/army.ts';
import type { Crate } from './logic/crates.ts';
import type { EnemyGroupInit } from './logic/enemies.ts';
import { stepSteering, type SteeringConfig, type SteeringState } from './logic/steering.ts';
import { createTrackRun, lateralLimit, steerArmy, trackCrates, trackEnemies, updateTrackRun, type Track as TrackData } from './logic/track.ts';
import { createGateRun, updateGatePairs, type GatePair } from './logic/gate-pairs.ts';
import { SteerInput } from './input/steer-input.ts';
import { ARMY_FORMATION, ArmyView, FORMATION_SPACING } from './render/army-view.ts';
import { CameraRig } from './render/camera-rig.ts';
import { FpsMeter } from './render/fps-meter.ts';
import { GatesView } from './render/gates-view.ts';
import { NumberLabels } from './render/number-label.ts';
import { Stage } from './render/stage.ts';
import { Track } from './render/track.ts';
import { ShootingDemo } from './shooting-demo.ts';
import { frameDt } from './logic/frame-dt.ts';

const TRACK_WIDTH = 7;
const RUN_SPEED = 6; // track units per second
const params = new URLSearchParams(location.search);
const ARMY_SIZE = Math.max(0, Math.floor(Number(params.get('army')))) || 12; // ?army=300 for a big army
const EDGE_MARGIN = 0.25; // keeps the outer figures' bodies on the bridge
const MAX_DT = 1 / 20; // avoid huge jumps after a stalled tab

const container = document.getElementById('game');
if (!container) throw new Error('#game container missing');

const stage = new Stage(container);
const army = new ArmyView();
stage.scene.add(army.mesh);

// --- Gates (#7): placeholder level with the GDD's trap examples ---------
// Restarts when the army reaches the end or drops to 0.
const GATE_PAIRS: GatePair[] = [
  { distance: 30, left: { op: 'add', value: 20 }, right: { op: 'mul', value: 3 } },
  { distance: 90, left: { op: 'sub', value: 15 }, right: { op: 'add', value: 10 } },
  { distance: 150, left: { op: 'add', value: 50 }, right: { op: 'mul', value: 3 } },
  { distance: 210, left: { op: 'div', value: 4 }, right: { op: 'mul', value: 2 } },
  { distance: 270, left: { op: 'mul', value: 5 }, right: { op: 'sub', value: 20 } },
];
// Crates to shoot at (#10), drawn with HP number and content (#12).
const CRATES: Crate[] = [
  { z: 55, x: 0, width: 1.6, hp: 60, content: { kind: 'weapon', weapon: 'machineGun' } },
  { z: 125, x: 0, width: 1.6, hp: 200, content: { kind: 'soldiers', amount: 10 } },
];
// Enemy groups (#15): one to shoot down on the way, and a fast charge right
// after the first gate that (with the pistol) reaches the army for a 1:1 fight.
const ENEMIES: EnemyGroupInit[] = [
  { z: 100, x: 0, count: 90, speed: 9 },
  { z: 150, x: -1.5, count: 40, speed: 2 },
];
const level: TrackData = {
  width: TRACK_WIDTH,
  sections: GATE_PAIRS.map((gatePair, i) => ({
    length: 60,
    gatePair,
    crates: CRATES.filter((c) => Math.floor(c.z / 60) === i),
    enemies: ENEMIES.filter((g) => Math.floor(g.z / 60) === i),
  })),
  finale: { length: 20 },
};
const labels = new NumberLabels();
const gates = new GatesView(GATE_PAIRS, TRACK_WIDTH, labels);
stage.scene.add(gates.group, labels.mesh);
let gateRun = createGateRun(ARMY_SIZE);
const startRun = () => {
  gateRun = createGateRun(ARMY_SIZE);
  gates.reset();
  return createTrackRun(level, createArmy(ARMY_SIZE), { speed: RUN_SPEED, margin: EDGE_MARGIN });
};
// -------------------------------------------------------------------------
let run = startRun();

// Bridge and camera (#4): built from the level, camera zooms with the army.
stage.scene.add(new Track(level).group);
const camera = new CameraRig(stage.camera, stage.fog, FORMATION_SPACING, run.army.count);

// Auto-shooting at the crates and enemy groups (#10, #12, #15); ?mg starts with the machine gun.
const weapon = params.has('mg') ? 'machineGun' : 'pistol';
const shooting = new ShootingDemo(trackCrates(level), trackEnemies(level), weapon, labels);
stage.scene.add(shooting.group);

// Formation (#14): the army centre may go as far as its formation stays on the bridge.
const steerLimit = (count: number) => lateralLimit(level, EDGE_MARGIN + ARMY_FORMATION.halfWidth(count));
const steeringConfig: SteeringConfig = { halfWidth: steerLimit(run.army.count), responsiveness: 8 };
const steering: SteeringState = { x: 0, targetX: 0 };
const input = new SteerInput(container, { dragRange: TRACK_WIDTH * 1.2, keySpeed: 7 });

const showFps = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
const fps = showFps ? new FpsMeter(container, stage.renderer) : null;

let time = 0;
let last = performance.now();

function frame(now: number): void {
  const rawDt = frameDt(now, last, Infinity);
  last = now;
  const dt = Math.min(rawDt, MAX_DT);
  time += dt;

  steeringConfig.halfWidth = steerLimit(shooting.shownCount(run.army.count));
  steering.targetX += input.consume(dt);
  stepSteering(steering, dt, steeringConfig);
  steerArmy(run, steering.x);
  const before = run.army.distance;
  updateTrackRun(run, dt);
  gateRun.count = run.army.count;
  gates.handle(updateGatePairs(GATE_PAIRS, gateRun, before, run.army.distance, run.army.x), time);
  run.army.count = gateRun.count;
  labels.begin(); // crates (#12) and enemies (#15) add their numbers during shooting.update
  shooting.update(dt, run, time, camera.zoom);
  // Restart once a lost contact fight has played out on screen, not before.
  if (run.finished || gateRun.defeated || shooting.shownCount(run.army.count) === 0) run = startRun();

  // Logic runs forward along +distance; the scene runs towards −z.
  const armyZ = -run.army.distance;

  const shownCount = shooting.shownCount(run.army.count); // crate bonus shows with the burst
  army.update(shownCount, run.army.x, armyZ, time, dt);
  gates.update(run.army.distance, time);
  labels.add(String(shownCount), run.army.x, 1.7 * camera.zoom, armyZ, 0.9 * camera.zoom);
  labels.end();

  camera.update(dt, run.army.count, run.army.x, armyZ);

  stage.render();
  fps?.tick(rawDt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
