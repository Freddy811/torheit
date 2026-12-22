import * as THREE from 'three';
import type { ArmyGround } from '../../../core/render/army-view.ts';
import { ARMY_BLUE, createFigureGeometry } from '../../../core/render/figure.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { STEP_DEPTH, STEP_HEIGHT, climbPose, createClimbPose, groundHeight, stepMiddle, stepRise, type Climb } from '../logic/climb.ts';
import { STAIRS } from '../logic/stairs.ts';

/** The stairs are wider than the bridge, so the multipliers fit beside the army. */
const STAIRS_WIDTH = 10.4;
/** They reach this far below the bridge deck, so no gap shows at its sides. */
const FOOT = 0.4;
/** Multipliers: beside the army's lane, this high above their step. */
const LABEL_X = -3.7;
const LABEL_Y = 1;
const LABEL_HEIGHT = 1.8;
/** The multiplier of the step reached grows by this share, within this time, and overshoots by `POP_OVER` on the way. */
const LABEL_GROW = 0.45;
const POP_TIME = 0.3;
const POP_OVER = 0.5;
/** The whole army fits on one step: half of the room it has there. */
const ARMY_HALF_WIDTH = 2.9;
const ARMY_HALF_LENGTH = STEP_DEPTH / 2 - 0.35;
/** At most this many figures stay on one step; more would not be seen in the crowd. */
const STAY_PER_STEP = 120;

const PLAIN = [new THREE.Color('#d9d2c4'), new THREE.Color('#c6beae')] as const;
const PASSED = new THREE.Color('#ffe08a');
const REACHED = new THREE.Color('#ffae1a');

/**
 * The bonus stairs at the end of the track (#34): five steps rise from the
 * bridge, each with its multiplier. Those the army has passed are tinted, the
 * one it reaches lights up and its multiplier pops. Soldiers who stay behind
 * (`leave`) stand on their step and cheer.
 *
 * Lives across levels and is hidden except after a victory. Draw calls: the
 * steps 1, those staying behind 1; the multipliers share the number labels.
 */
export class StairsView implements ArmyGround {
  readonly group = new THREE.Group();
  readonly steps: THREE.InstancedMesh;
  readonly staying: THREE.InstancedMesh;
  readonly halfWidth = ARMY_HALF_WIDTH;
  readonly halfLength = ARMY_HALF_LENGTH;
  fit = 0;

  private climb: Climb | null = null;
  private readonly pose = createClimbPose();
  private readonly dummy = new THREE.Object3D();
  private readonly posX = new Float32Array(STAY_PER_STEP * STAIRS.length);
  private readonly posZ = new Float32Array(STAY_PER_STEP * STAIRS.length);
  private readonly perStep = new Uint16Array(STAIRS.length);

  constructor() {
    const box = new THREE.BoxGeometry(STAIRS_WIDTH, 1, STEP_DEPTH).translate(0, 0.5, 0); // scaled to its height
    this.steps = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: '#ffffff' }), STAIRS.length);
    for (let i = 0; i < STAIRS.length; i++) this.steps.setColorAt(i, PLAIN[0]);
    const material = new THREE.MeshLambertMaterial({ color: ARMY_BLUE, flatShading: true });
    this.staying = new THREE.InstancedMesh(createFigureGeometry(), material, this.posX.length);
    for (const mesh of [this.steps, this.staying]) mesh.frustumCulled = false;
    this.group.add(this.steps, this.staying);
    this.reset();
  }

  /** Shows the stairs for this climb. */
  start(climb: Climb): void {
    this.reset();
    this.climb = climb;
    this.group.visible = true;
  }

  /** Hides everything (level change). */
  reset(): void {
    this.climb = null;
    this.fit = 0;
    this.group.visible = false;
    this.staying.count = 0;
    this.perStep.fill(0);
  }

  heightAt(z: number): number {
    return this.climb ? groundHeight(this.climb, -z) : 0;
  }

  /** The soldier at scene position (x, z) stays on the step the army is leaving. */
  leave(x: number, z: number): void {
    const { climb, perStep } = this;
    if (!climb) return;
    const step = Math.max(0, this.pose.step);
    if (perStep[step]! >= STAY_PER_STEP) return;
    perStep[step]!++;
    const i = this.staying.count++;
    this.posX[i] = x;
    this.posZ[i] = this.restZ(z, 0);
  }

  restZ(z: number, half: number): number {
    if (!this.climb) return z;
    const middle = -stepMiddle(this.climb, Math.max(0, this.pose.step));
    const room = ARMY_HALF_LENGTH - half;
    return Math.max(middle - room, Math.min(middle + room, z));
  }

  /** Moves on to the climb's current time. Call before the army view's `update`, which reports who stays. */
  update(labels: NumberLabels): void {
    const { climb, dummy, pose, steps } = this;
    if (!climb) return;
    climbPose(climb, pose);
    this.fit = pose.approach;
    const pop = Math.min(1, Math.max(0, pose.sinceReached) / POP_TIME);
    dummy.rotation.set(0, 0, 0);
    for (let i = 0; i < climb.stairs.length; i++) {
      const rise = stepRise(climb, i);
      const top = (i + 1) * STEP_HEIGHT * rise;
      const middle = -stepMiddle(climb, i);
      dummy.position.set(0, -FOOT, middle);
      dummy.scale.set(1, top + FOOT, 1);
      dummy.updateMatrix();
      steps.setMatrixAt(i, dummy.matrix);
      const reached = i === pose.step;
      steps.setColorAt(i, reached ? REACHED : i < pose.step ? PASSED : PLAIN[i % 2]!);
      if (rise === 0) continue;
      const grow = reached && pose.sinceReached >= 0 ? 1 + LABEL_GROW * pop + POP_OVER * Math.sin(Math.PI * pop) : 1;
      labels.add(`×${climb.stairs[i]!.multiplier}`, LABEL_X, top + LABEL_Y * grow, middle, LABEL_HEIGHT * rise * grow);
    }
    steps.visible = stepRise(climb, 0) > 0;
    steps.instanceMatrix.needsUpdate = true;
    steps.instanceColor!.needsUpdate = true;
  }

  /** Places those who stayed behind, hopping for joy. Call after the army view's `update`. */
  updateStaying(time: number): void {
    const { staying, dummy } = this;
    const n = staying.count;
    staying.visible = n > 0;
    if (n === 0) return;
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    for (let i = 0; i < n; i++) {
      const z = this.posZ[i]!;
      dummy.position.set(this.posX[i]!, this.heightAt(z) + Math.abs(Math.sin(time * 7 + i * 1.7)) * 0.22, z);
      dummy.updateMatrix();
      staying.setMatrixAt(i, dummy.matrix);
    }
    staying.instanceMatrix.needsUpdate = true;
  }
}
