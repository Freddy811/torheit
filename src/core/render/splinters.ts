import * as THREE from 'three';
import { Pieces } from './pieces.ts';

/** Pieces when a crate bursts, and when the army runs into it. */
export const SPLINTERS_BURST = 24;
export const SPLINTERS_BOUNCE = 10;
/** Room for three bursts at once; a fourth takes the pieces of the oldest. */
export const SPLINTER_POOL_SIZE = 3 * SPLINTERS_BURST;
/** Seconds a splinter is there at most. */
export const SPLINTER_TIME = 0.75;

/** Speeds of a burst: outwards and up. */
const OUT = 2;
const OUT_SPREAD = 3.5;
const UP = 3.5;
const UP_SPREAD = 4.5;
/** Strength when the army runs into the crate. */
const BOUNCE_POWER = 0.6;

/**
 * Splinters of crates (#42): boards in the crate's colours fly in all
 * directions, land on the bridge and shrink away. One draw call while there
 * are any. They cover neither numbers nor, thanks to `CONTENT_ORDER`, what was
 * in the crate.
 */
export class Splinters {
  private readonly pieces: Pieces;

  constructor(private readonly random: () => number = Math.random) {
    const material = new THREE.MeshLambertMaterial({ flatShading: true, depthWrite: false });
    this.pieces = new Pieces(new THREE.BoxGeometry(2, 0.4, 0.8), material, SPLINTER_POOL_SIZE, {
      gravity: 18,
      shrink: 0.35,
      ground: 0.05,
    });
    // Creates the colours at once: the shader is built with them.
    for (let i = 0; i < SPLINTER_POOL_SIZE; i++) this.pieces.mesh.setColorAt(i, new THREE.Color());
  }

  get mesh(): THREE.InstancedMesh {
    return this.pieces.mesh;
  }

  /** A crate `width` wide at (x, z), scene coordinates, breaks (`burst`) or is run into. Every third piece is `dark`. */
  burst(x: number, z: number, width: number, light: THREE.Color, dark: THREE.Color, burst: boolean): void {
    const { pieces, random } = this;
    const power = burst ? 1 : BOUNCE_POWER;
    const count = burst ? SPLINTERS_BURST : SPLINTERS_BOUNCE;
    for (let n = 0; n < count; n++) {
      // Evenly around the crate, so no burst is lopsided.
      const angle = ((n + random()) / count) * 2 * Math.PI;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const out = (OUT + random() * OUT_SPREAD) * power;
      const i = pieces.add(
        x + dx * width * 0.3,
        width * (0.2 + 0.6 * random()),
        z + dz * width * 0.3,
        dx * out,
        (UP + random() * UP_SPREAD) * power,
        dz * out,
        SPLINTER_TIME * (0.7 + 0.3 * random()),
        (random() < 0.5 ? -1 : 1) * (6 + 8 * random()),
        width * (0.08 + 0.12 * random()),
      );
      pieces.mesh.setColorAt(i, n % 3 === 0 ? dark : light);
    }
    pieces.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    this.pieces.update(dt);
  }

  clear(): void {
    this.pieces.clear();
  }
}
