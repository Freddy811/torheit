import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Boss } from '../logic/boss.ts';
import { SLAM, fallPose, fightPose, windupTime, type BossPose } from '../logic/boss-motion.ts';
import { ImpactDelay } from '../../../core/render/impact-delay.ts';
import type { NumberLabels } from '../../../core/render/number-label.ts';

/** The model stands this far short of the track end (the logic's boss z), fully on the bridge. */
export const BOSS_SETBACK = 2.5;
/** The HP number sits this high, in front of the chest. */
const LABEL_Y = 3.2;
const LABEL_FRONT = 1.4;
/**
 * It is drawn as if it stood upright this far before its place: it leans back with
 * the camera and its upper half would be inside the chest, or behind it in a slam (#170).
 */
const LABEL_CLEAR = 1.2;
/** Seconds the HP number takes to pop up once nothing stands in front of the boss. */
const LABEL_POP = 0.2;
/** Only drawn when closer than this (the fog hides it anyway). */
const DRAW_AHEAD = 90;
/** The shock wave of a strike runs along the bridge this fast (units per second). */
const WAVE_SPEED = 60;
/** It starts this far from the boss's feet, where the fists hit the bridge. */
const WAVE_START = 1.5;
/** The wave fades out this far behind the army. */
const WAVE_FADE = 4;
const WAVE_HEIGHT = 0.35;

const RED = '#d63a3a';
const DARK_RED = '#9e2424';
const FIST_RED = '#b82c2c';
const HORN = '#3a1a1a';
const WAVE_COLOR = '#ff7a3d';

/**
 * Low-poly red giant without a face: legs, hips, a torso wider at the top, a
 * head with two horns and both fists raised over the head for the slam. One
 * merged geometry with vertex colours. Feet at y = 0, facing +z (the army).
 */
function createBossGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, place: (g: THREE.BufferGeometry) => void): void => {
    place(g);
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const colors = new Float32Array(flat.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(flat);
  };
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.75, 1.6, 0.85), DARK_RED, (g) => g.translate(side * 0.55, 0.8, 0));
    add(new THREE.BoxGeometry(0.55, 1.9, 0.6), RED, (g) =>
      g.translate(0, 0.95, 0).rotateZ(side * -0.38).translate(side * 1.05, 3.55, 0.1),
    );
    add(new THREE.DodecahedronGeometry(0.55, 0), FIST_RED, (g) => g.translate(side * 1.75, 5.4, 0.15));
    add(new THREE.ConeGeometry(0.16, 0.7, 4), HORN, (g) => g.rotateZ(side * -0.5).translate(side * 0.42, 5.0, 0));
  }
  add(new THREE.BoxGeometry(1.9, 0.6, 1.05), DARK_RED, (g) => g.translate(0, 1.85, 0));
  add(new THREE.CylinderGeometry(1.25, 0.85, 1.9, 7), RED, (g) => g.translate(0, 3.1, 0));
  add(new THREE.IcosahedronGeometry(0.6, 0), RED, (g) => g.translate(0, 4.5, 0.05));

  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('Could not build boss geometry');
  merged.computeVertexNormals();
  return merged;
}

/**
 * The boss at the end of the track (GDD "Finale und Bosse", "Look & Feel"):
 * a red low-poly giant with its HP as a big number above it.
 *
 * - HP: like the crates, the number follows the visible shots (`hit` with the
 *   tracers' flight time), so it counts down as they land; a landing shot
 *   makes the boss and its number pulse.
 * - Strike (`strike`): the boss rears back before it (timed from the logic's
 *   `nextStrikeIn`), slams its fists onto the bridge and a shock wave runs
 *   along the bridge to the army. The soldiers it killed are shown until the
 *   wave reaches them (`armyStrikePending`); `takeArrival` reports the moment.
 *   `takeSlam` reports the fists hitting the bridge.
 * - Defeat: once the last shot has landed (`shownGone`) the boss topples
 *   backwards to the side and stays down.
 *
 * Draw calls: the model 1 (when near), the shock wave 1 while it runs.
 * Nothing is allocated per frame apart from the HP label string.
 */
export class BossView {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly wave: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  /** Scene z of the model (the logic runs along +z, the scene towards −z). */
  readonly sceneZ: number;
  /** Forward distance of the model, for the tracers' flight time. */
  readonly distance: number;

  private readonly impacts = new ImpactDelay(64);
  private readonly windup: number;
  private readonly hpDigits: number;
  private readonly pose: BossPose = { lean: 0, roll: 0, squash: 0, lift: 0 };
  /** Size of the model: 1, or less while the beaten boss makes room for the bonus stairs (#34). */
  size = 1;
  private punch = 0;
  /** 0 while the HP number is hidden, then pops up to 1. */
  private labelIn = 0;
  private sinceStrike = Infinity;
  private sinceFall = 0;
  /** Shock wave: distance run from the boss (−1: not running), soldiers it carries, distance to reach. */
  private waveRadius = -1;
  /** The wave of the last strike has run its course. */
  private waveDone = true;
  private waveKilled = 0;
  private waveReach = 0;
  private arrived = 0;
  private slammed = false;
  private readonly onLand = (): void => {
    this.punch = 1;
  };

  constructor(
    private readonly boss: Boss,
    private readonly labels: NumberLabels,
    trackWidth: number,
  ) {
    this.distance = boss.z - BOSS_SETBACK;
    this.sceneZ = -this.distance;
    this.hpDigits = String(boss.config.hp).length;
    this.windup = windupTime(boss.config.strikeInterval);

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.mesh = new THREE.Mesh(createBossGeometry(), material);
    this.mesh.position.set(boss.x, 0, this.sceneZ);

    // A low glowing band across the bridge that runs from the boss to the army.
    const band = new THREE.BoxGeometry(trackWidth, WAVE_HEIGHT, 0.9).translate(0, WAVE_HEIGHT / 2, 0);
    this.wave = new THREE.Mesh(band, new THREE.MeshBasicMaterial({ color: WAVE_COLOR, transparent: true, depthWrite: false }));
    this.wave.position.set(0, 0.02, this.sceneZ);
    this.wave.visible = false;
    this.group.add(this.mesh, this.wave);
  }

  /** The logic dealt `damage`; the tracers need `delay` seconds to get there. */
  hit(damage: number, delay: number): void {
    this.impacts.report(0, damage, delay);
  }

  /** The boss struck and killed `killed` soldiers of the army standing at `armyDistance`. */
  strike(killed: number, armyDistance: number): void {
    this.sinceStrike = 0;
    this.waveRadius = -1; // starts when the fists hit the bridge
    this.waveDone = false;
    this.waveKilled += killed;
    this.waveReach = Math.max(0, this.distance - armyDistance);
  }

  /** Soldiers killed by a strike whose shock wave has not reached the army yet. */
  armyStrikePending(): number {
    return this.waveKilled;
  }

  /** Soldiers the shock wave killed on arrival this frame (0 if none); resets. */
  takeArrival(): number {
    const n = this.arrived;
    this.arrived = 0;
    return n;
  }

  /** True if the fists hit the bridge this frame; resets. */
  takeSlam(): boolean {
    const slammed = this.slammed;
    this.slammed = false;
    return slammed;
  }

  /** HP shown (logic HP plus damage still in flight). */
  get shownHp(): number {
    return Math.ceil(this.boss.hp + this.impacts.pending(0));
  }

  /** True once the boss is down on screen (its last shot landed). */
  get shownGone(): boolean {
    return this.boss.hp <= 0 && !this.impacts.inFlight(0);
  }

  /**
   * Places the boss for this frame. `untilStrike`: the fight's `nextStrikeIn`
   * while it is on (else Infinity). `showHp`: false while an enemy group
   * still stands in front of the boss, whose number would cover the HP (#98).
   * Call between `labels.begin()` and
   * `labels.end()`.
   */
  update(dt: number, armyDistance: number, untilStrike: number, labelScale = 1, showHp = true): void {
    this.labelIn = showHp ? Math.min(1, this.labelIn + dt / LABEL_POP) : 0;
    this.impacts.update(dt, this.onLand);
    this.punch = Math.max(0, this.punch - dt * 6);
    this.sinceStrike += dt;
    this.updateWave(dt);

    const gone = this.shownGone;
    if (gone) {
      this.sinceFall += dt;
      fallPose(this.sinceFall, this.pose);
    } else {
      fightPose(untilStrike, this.sinceStrike, this.windup, this.pose);
    }

    const visible = this.distance - armyDistance < DRAW_AHEAD;
    this.mesh.visible = visible && this.size > 0;
    if (!this.mesh.visible) return;
    const pulse = 1 + this.punch * 0.05;
    const { lean, roll, squash, lift } = this.pose;
    this.mesh.rotation.set(lean, 0, roll);
    this.mesh.position.y = lift;
    this.mesh.scale.set(pulse * (1 + squash / 2), (1 - squash) / pulse, pulse * (1 + squash / 2));
    if (gone) this.mesh.scale.multiplyScalar(this.size);
    if (gone || this.labelIn === 0) return;

    const height = 1.6 * labelScale * this.labelIn * (1 + this.punch * 0.15);
    // In front of the chest (the run camera looks too low to see above the
    // fists), following the lean so the number moves with the boss.
    const y = LABEL_Y;
    const z = this.sceneZ + LABEL_FRONT;
    this.labels.add(
      String(this.shownHp),
      this.boss.x,
      y * Math.cos(lean) + lift,
      z + y * Math.sin(lean),
      height,
      this.hpDigits,
      Infinity,
      LABEL_CLEAR,
    );
  }

  private updateWave(dt: number): void {
    // The wave leaves the boss when the fists hit the bridge (end of the slam).
    if (this.waveRadius < 0) {
      if (this.sinceStrike < SLAM || this.sinceStrike === Infinity || this.waveDone) {
        this.wave.visible = false;
        return;
      }
      this.waveRadius = WAVE_START;
      this.slammed = true;
    } else {
      this.waveRadius += WAVE_SPEED * dt;
    }
    if (this.waveKilled > 0 && this.waveRadius >= this.waveReach) {
      this.arrived += this.waveKilled;
      this.waveKilled = 0;
    }
    const end = this.waveReach + WAVE_FADE;
    if (this.waveRadius >= end) {
      this.waveRadius = -1;
      this.waveDone = true;
      this.wave.visible = false;
      return;
    }
    this.wave.visible = true;
    this.wave.position.z = this.sceneZ + this.waveRadius;
    this.wave.material.opacity = 0.85 * Math.min(1, (end - this.waveRadius) / WAVE_FADE);
  }
}
