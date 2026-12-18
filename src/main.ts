import { stepSteering, type SteeringConfig, type SteeringState } from './logic/steering.ts';
import { SteerInput } from './input/steer-input.ts';
import { ArmyView } from './render/army-view.ts';
import { FpsMeter } from './render/fps-meter.ts';
import { Stage } from './render/stage.ts';
import { Track } from './render/track.ts';

const TRACK_WIDTH = 7;
const RUN_SPEED = 6; // track units per second
const ARMY_SIZE = 12; // placeholder until gates exist
const MAX_DT = 1 / 20; // avoid huge jumps after a stalled tab

const container = document.getElementById('game');
if (!container) throw new Error('#game container missing');

const stage = new Stage(container);
const track = new Track(TRACK_WIDTH);
const army = new ArmyView();
stage.scene.add(track.group, army.mesh);

const steeringConfig: SteeringConfig = { halfWidth: TRACK_WIDTH / 2 - 1, responsiveness: 8 };
const steering: SteeringState = { x: 0, targetX: 0 };
const input = new SteerInput(container, { dragRange: TRACK_WIDTH * 1.2, keySpeed: 7 });

const showFps = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
const fps = showFps ? new FpsMeter(container, stage.renderer) : null;

let armyZ = 0;
let time = 0;
let last = performance.now();

function frame(now: number): void {
  const rawDt = (now - last) / 1000;
  last = now;
  const dt = Math.min(rawDt, MAX_DT);
  time += dt;

  steering.targetX += input.consume(dt);
  stepSteering(steering, dt, steeringConfig);
  armyZ -= RUN_SPEED * dt;

  track.update(armyZ);
  army.update(ARMY_SIZE, steering.x, armyZ, time);

  // Behind and above the army, looking down the track; follows sideways a little.
  stage.camera.position.set(steering.x * 0.4, 7.5, armyZ + 8.5);
  stage.camera.lookAt(steering.x * 0.4, 0, armyZ - 6);

  stage.render();
  fps?.tick(rawDt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
