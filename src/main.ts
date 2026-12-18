import { createArmy } from './logic/army.ts';
import { stepSteering, type SteeringConfig, type SteeringState } from './logic/steering.ts';
import { createTrackRun, lateralLimit, steerArmy, updateTrackRun, type Track as TrackData } from './logic/track.ts';
import { SteerInput } from './input/steer-input.ts';
import { ArmyView } from './render/army-view.ts';
import { FpsMeter } from './render/fps-meter.ts';
import { Stage } from './render/stage.ts';
import { Track } from './render/track.ts';

const TRACK_WIDTH = 7;
const RUN_SPEED = 6; // track units per second
const ARMY_SIZE = 12; // placeholder until gates exist
const ARMY_MARGIN = 1; // keeps the formation on the bridge
const MAX_DT = 1 / 20; // avoid huge jumps after a stalled tab

const container = document.getElementById('game');
if (!container) throw new Error('#game container missing');

const stage = new Stage(container);
const track = new Track(TRACK_WIDTH);
const army = new ArmyView();
stage.scene.add(track.group, army.mesh);

// Placeholder level without contents; restarts when the army reaches the end.
const level: TrackData = {
  width: TRACK_WIDTH,
  sections: Array.from({ length: 5 }, () => ({ length: 60 })),
  finale: { length: 20 },
};
const startRun = () => createTrackRun(level, createArmy(ARMY_SIZE), { speed: RUN_SPEED, margin: ARMY_MARGIN });
let run = startRun();

const steeringConfig: SteeringConfig = { halfWidth: lateralLimit(level, ARMY_MARGIN), responsiveness: 8 };
const steering: SteeringState = { x: 0, targetX: 0 };
const input = new SteerInput(container, { dragRange: TRACK_WIDTH * 1.2, keySpeed: 7 });

const showFps = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
const fps = showFps ? new FpsMeter(container, stage.renderer) : null;

let time = 0;
let last = performance.now();

function frame(now: number): void {
  const rawDt = (now - last) / 1000;
  last = now;
  const dt = Math.min(rawDt, MAX_DT);
  time += dt;

  steering.targetX += input.consume(dt);
  stepSteering(steering, dt, steeringConfig);
  steerArmy(run, steering.x);
  updateTrackRun(run, dt);
  if (run.finished) run = startRun();

  // Logic runs forward along +distance; the scene runs towards −z.
  const armyZ = -run.army.distance;

  track.update(armyZ);
  army.update(run.army.count, run.army.x, armyZ, time);

  // Behind and above the army, looking down the track; follows sideways a little.
  stage.camera.position.set(run.army.x * 0.4, 7.5, armyZ + 8.5);
  stage.camera.lookAt(run.army.x * 0.4, 0, armyZ - 6);

  stage.render();
  fps?.tick(rawDt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
