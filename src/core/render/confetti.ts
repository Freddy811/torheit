import * as THREE from 'three';
import { Pieces } from './pieces.ts';

/** Pieces of one burst, half of them from each post of the gate. */
export const CONFETTI_PER_BURST = 80;
/** Room for two bursts at once; a third takes the pieces of the oldest. */
export const CONFETTI_POOL_SIZE = 2 * CONFETTI_PER_BURST;
/** Seconds a piece flies at most. */
export const CONFETTI_TIME = 1.3;

const COLORS = ['#ffd60a', '#ff4d8d', '#35d07f', '#ffffff', '#b06bff', '#ff8a1f'].map((c) => new THREE.Color(c));
/** Speeds at scale 1: up, inwards, sideways and along the track. */
const UP = 7;
const UP_SPREAD = 4;
const INWARDS = 1.2;
const SPREAD = 1.6;
const GRAVITY = 13;
/** Paper soon falls no faster than this. */
const MAX_FALL = 3.2;
const SHRINK = 0.3;
const WIDTH = 0.2;
const LENGTH = 0.3;

/**
 * Confetti for a × gate (#41): shoots up from both posts, tumbles and flutters
 * down. See `Pieces`: one draw call while there is any, and it never covers a number.
 */
export class Confetti {
  private readonly pieces: Pieces;

  constructor(private readonly random: () => number = Math.random) {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthWrite: false });
    this.pieces = new Pieces(new THREE.PlaneGeometry(WIDTH, LENGTH), material, CONFETTI_POOL_SIZE, {
      gravity: GRAVITY,
      maxFall: MAX_FALL,
      shrink: SHRINK,
    });
    // A place keeps its colour, so colours are uploaded only once.
    for (let i = 0; i < CONFETTI_POOL_SIZE; i++) this.mesh.setColorAt(i, COLORS[i % COLORS.length]!);
  }

  get mesh(): THREE.InstancedMesh {
    return this.pieces.mesh;
  }

  /**
   * A burst from the posts of a gate `width` wide around (x, z), scene
   * coordinates. `speed`: how fast the army runs along −z; the pieces fly along
   * for a while. `scale`: the camera's zoom, so it looks alike with a big army.
   */
  burst(x: number, z: number, width: number, speed: number, scale = 1): void {
    const { random } = this;
    for (let n = 0; n < CONFETTI_PER_BURST; n++) {
      const side = n < CONFETTI_PER_BURST / 2 ? -1 : 1;
      this.pieces.add(
        x + (side * width) / 2,
        0.6 + random() * 1.4,
        z,
        (-side * INWARDS + (2 * random() - 1) * SPREAD) * scale,
        (UP + random() * UP_SPREAD) * Math.sqrt(scale),
        -speed * (0.7 + 0.6 * random()) + (2 * random() - 1) * SPREAD,
        CONFETTI_TIME * (0.65 + 0.35 * random()),
        (random() < 0.5 ? -1 : 1) * (6 + 8 * random()),
        (0.75 + 0.5 * random()) * Math.sqrt(scale),
      );
    }
  }

  update(dt: number): void {
    this.pieces.update(dt);
  }
}
