import * as THREE from 'three';
import type { HpTarget } from '../logic/weapons.ts';
import { ImpactDelay } from './impact-delay.ts';
import type { NumberLabels } from './number-label.ts';

const WIDTH = 2.6;
const HEIGHT = 3.2;
const DEPTH = 1.6;
const COLOR = '#7a2430';
/** Only drawn when closer than this (the fog hides it anyway). */
const DRAW_AHEAD = 90;

/**
 * Stand-in for the boss view (#17): a dark red block at the end of the track
 * with the boss's HP number (`Boss` from boss.ts is an `HpTarget`). Like the crates, the number follows the visible shots
 * (`hit` with the tracers' flight time); the block disappears with the last
 * landing shot. One draw call while visible.
 */
export class FinaleTargetView {
  readonly mesh: THREE.Mesh;
  private readonly impacts = new ImpactDelay(64);
  private punch = 0;
  private readonly onLand = (): void => {
    this.punch = 1;
  };

  constructor(
    private readonly target: HpTarget,
    private readonly labels: NumberLabels,
  ) {
    const geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH).translate(0, HEIGHT / 2, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: COLOR, flatShading: true }));
    this.mesh.position.set(target.x, 0, -target.z);
  }

  /** The logic dealt `damage`; the tracers need `delay` seconds to get there. */
  hit(damage: number, delay: number): void {
    this.impacts.report(0, damage, delay);
  }

  /** HP shown (logic HP plus damage still in flight). */
  get shownHp(): number {
    return Math.ceil(this.target.hp + this.impacts.pending(0));
  }

  /** True once the target is down on screen (its last shot landed). */
  get shownGone(): boolean {
    return this.target.hp <= 0 && !this.impacts.inFlight(0);
  }

  /** Call between `labels.begin()` and `labels.end()`. */
  update(dt: number, armyDistance: number, labelScale = 1): void {
    this.impacts.update(dt, this.onLand);
    this.punch = Math.max(0, this.punch - dt * 6);
    const visible = !this.shownGone && this.target.z - armyDistance < DRAW_AHEAD;
    this.mesh.visible = visible;
    if (!visible) return;
    const s = 1 + this.punch * 0.06;
    this.mesh.scale.set(s, 1 / s, s);
    this.labels.add(String(this.shownHp), this.target.x, HEIGHT + 0.9 * labelScale, -this.target.z, 1.2 * labelScale);
  }
}
