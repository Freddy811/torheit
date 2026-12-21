import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bounceLoss, type Crate, type CrateState } from '../logic/crates.ts';
import { WEAPONS } from '../logic/weapons.ts';
import { ImpactDelay } from './impact-delay.ts';
import type { NumberLabels } from './number-label.ts';

/**
 * Weapon crates (GDD "Mechaniken > Waffenkisten", "Look & Feel"): a low-poly
 * wooden crate with its HP number above it and its content floating on top
 * (a machine gun, or a blue soldier with "+N" on the crate's front).
 *
 * What is shown follows the visible shots, not the logic: hits are reported
 * with the tracers' flight time (`hit`), the HP number counts down as they
 * land and the crate bursts with the last one (see `ImpactDelay`). Running
 * into a crate with HP left shows at once: the crate tips over and "−N"
 * rises for the soldiers lost.
 *
 * Draw calls: crate bodies, weapon icons, soldier icons and splinters are
 * one InstancedMesh each (a mesh with nothing to show is hidden); the numbers
 * go into the shared `NumberLabels` batch. At most 4, however many crates.
 *
 * Coordinates: the logic runs along +distance, the scene towards −z.
 */

/** Fixed pool of splinter pieces for the burst and bounce effects. */
export const SPLINTER_POOL_SIZE = 64;
const SPLINTERS_BURST = 14;
const SPLINTERS_BOUNCE = 6;
const SPLINTER_LIFE = 0.75;
const GRAVITY = 18;

/** Seconds the bounce animation and the "−N" label last. */
const BOUNCE_TIME = 0.5;
const LOSS_LABEL_TIME = 1.1;
/** Seconds the icon flies up after a burst. */
const PICKUP_TIME = 0.45;
/** Labels of crates further behind the army than this are skipped. */
const BEHIND_CULL = 6;

const WOOD = new THREE.Color('#d29a4e');
const WOOD_DARK = new THREE.Color('#8a5523');
const GUN = new THREE.Color('#2b2f38');
const GUN_ACCENT = new THREE.Color('#ff7a1a');
const SOLDIER = new THREE.Color('#2f6bff');

/** Shown state per crate. */
const STANDING = 0;
const BURST = 1;
const BOUNCED = 2;

function colored(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Could not build crate geometry');
  merged.computeVertexNormals();
  return merged;
}

/** Unit crate standing on y = 0: light boards inside a dark frame of 12 beams. */
function createCrateGeometry(): THREE.BufferGeometry {
  const parts = [colored(new THREE.BoxGeometry(0.9, 0.9, 0.9).translate(0, 0.5, 0), WOOD)];
  const t = 0.14;
  const h = 0.5 - t / 2;
  for (const a of [-h, h]) {
    for (const b of [-h, h]) {
      parts.push(colored(new THREE.BoxGeometry(1, t, t).translate(0, 0.5 + a, b), WOOD_DARK));
      parts.push(colored(new THREE.BoxGeometry(t, 1, t).translate(a, 0.5, b), WOOD_DARK));
      parts.push(colored(new THREE.BoxGeometry(t, t, 1).translate(a, 0.5 + b, 0), WOOD_DARK));
    }
  }
  // A diagonal brace across the front, as on a classic wooden crate.
  parts.push(
    colored(new THREE.BoxGeometry(1.15, 0.1, 0.06).rotateZ(Math.PI / 4).translate(0, 0.5, 0.47), WOOD_DARK),
  );
  return merge(parts);
}

/** Machine gun, about 1 unit long along x, centred on the origin. */
function createGunGeometry(): THREE.BufferGeometry {
  return merge([
    colored(new THREE.BoxGeometry(0.5, 0.2, 0.16).translate(-0.05, 0, 0), GUN), // receiver
    colored(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6).rotateZ(Math.PI / 2).translate(0.45, 0.03, 0), GUN),
    colored(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 6).rotateZ(Math.PI / 2).translate(0.3, 0.03, 0), GUN_ACCENT),
    colored(new THREE.BoxGeometry(0.3, 0.14, 0.12).translate(-0.42, -0.02, 0), GUN), // stock
    colored(new THREE.BoxGeometry(0.09, 0.22, 0.1).rotateZ(-0.3).translate(-0.12, -0.18, 0), GUN), // grip
    colored(new THREE.BoxGeometry(0.12, 0.26, 0.1).translate(0.08, -0.2, 0), GUN_ACCENT), // magazine
  ]);
}

/** Faceless soldier like the army's figures, about 1 unit tall, centred on the origin. */
function createSoldierGeometry(): THREE.BufferGeometry {
  return merge([
    colored(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 6).translate(0, 0.05, 0), SOLDIER),
    colored(new THREE.IcosahedronGeometry(0.16, 0).translate(0, 0.43, 0), SOLDIER),
    colored(new THREE.BoxGeometry(0.11, 0.3, 0.11).translate(-0.08, -0.35, 0), SOLDIER),
    colored(new THREE.BoxGeometry(0.11, 0.3, 0.11).translate(0.08, -0.35, 0), SOLDIER),
  ]);
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
}

export class CratesView {
  readonly group = new THREE.Group();

  private readonly bodies: THREE.InstancedMesh;
  private readonly guns: THREE.InstancedMesh;
  private readonly soldiers: THREE.InstancedMesh;
  private readonly splinters: THREE.InstancedMesh;

  /** Damage dealt by the logic but not yet landed, per crate index. */
  private readonly impacts = new ImpactDelay();
  private readonly shown: Uint8Array;
  /** Seconds since the crate burst or bounced (shown). */
  private readonly since: Float32Array;
  /** Hit pulse, 1 right after a hit lands, decays to 0. */
  private readonly punch: Float32Array;
  /** Soldiers lost when bouncing off, for the "−N" label. */
  private readonly lost: Int32Array;
  /** HP number shown per crate (logic HP + damage still in flight). */
  private readonly shownHpValue: Float64Array;

  // Splinter pool, packed into [0, splinterCount).
  private readonly sp = new Float32Array(SPLINTER_POOL_SIZE * 3);
  private readonly sv = new Float32Array(SPLINTER_POOL_SIZE * 3);
  private readonly sr = new Float32Array(SPLINTER_POOL_SIZE * 3);
  private readonly ss = new Float32Array(SPLINTER_POOL_SIZE);
  private readonly sl = new Float32Array(SPLINTER_POOL_SIZE);
  private splinterCount = 0;
  private seed = 7;

  private readonly dummy = new THREE.Object3D();
  private readonly onLand = (key: number): void => {
    this.punch[key] = 1;
  };

  constructor(
    private readonly crates: readonly Crate[],
    private readonly labels: NumberLabels,
  ) {
    const n = crates.length;
    this.shown = new Uint8Array(n);
    this.since = new Float32Array(n);
    this.punch = new Float32Array(n);
    this.lost = new Int32Array(n);
    this.shownHpValue = new Float64Array(n);

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const count = (kind: Crate['content']['kind']) => crates.filter((c) => c.content.kind === kind).length;
    this.bodies = instanced(createCrateGeometry(), material, n);
    this.guns = instanced(createGunGeometry(), material, count('weapon'));
    this.soldiers = instanced(createSoldierGeometry(), material, count('soldiers'));

    const splinterMaterial = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    this.splinters = instanced(new THREE.BoxGeometry(1, 1, 1), splinterMaterial, SPLINTER_POOL_SIZE);
    for (let i = 0; i < SPLINTER_POOL_SIZE; i++) this.splinters.setColorAt(i, i % 3 === 0 ? WOOD_DARK : WOOD);

    this.group.add(this.bodies, this.guns, this.soldiers, this.splinters);
    this.reset();
  }

  /**
   * Reports a `HitEvent` on crate `index`: `damage` was dealt by the logic,
   * the tracers need `delay` seconds to get there (`shotFlightTime`).
   */
  hit(index: number, damage: number, delay: number): void {
    this.impacts.report(index, damage, delay);
  }

  /** HP number shown for crate `index` (as of the last `update`). */
  shownHp(index: number): number {
    return Math.ceil(this.shownHpValue[index]!);
  }

  /** True once the burst or bounce is on screen. */
  shownGone(index: number): boolean {
    return this.shown[index] !== STANDING;
  }

  /** True while the logic has burst the crate but its last shots are still flying. */
  burstInFlight(index: number, state: CrateState): boolean {
    return state.status === 'burst' && this.shown[index] === STANDING;
  }

  /**
   * Advances effects and places everything for this frame. `states` are the
   * logic's crate states (same order as the crates), `armyDistance` the
   * army's forward position, `labelScale` grows the numbers with the camera
   * zoom. Adds the numbers to the labels batch, so call it between
   * `labels.begin()` and `labels.end()`.
   */
  update(dt: number, states: readonly CrateState[], armyDistance: number, time: number, labelScale = 1): void {
    const ls = labelScale;
    this.impacts.update(dt, this.onLand);

    let bodies = 0;
    let guns = 0;
    let soldiers = 0;
    for (let i = 0; i < this.crates.length; i++) {
      const crate = this.crates[i]!;
      const state = states[i]!;
      const w = crate.width;
      const z = -crate.z;
      this.punch[i] = Math.max(0, this.punch[i]! - dt * 8);

      // Shown state follows the logic once the shots have landed.
      if (this.shown[i] === STANDING) {
        if (state.status === 'bounced') {
          this.impacts.drop(i);
          this.shown[i] = BOUNCED;
          this.since[i] = 0;
          this.lost[i] = bounceLoss(state.hp);
          this.burstSplinters(crate, SPLINTERS_BOUNCE, 0.6);
        } else if (state.status === 'burst' && !this.impacts.inFlight(i)) {
          this.shown[i] = BURST;
          this.since[i] = 0;
          this.burstSplinters(crate, SPLINTERS_BURST, 1);
        }
      } else {
        this.since[i]! += dt;
      }
      const shown = this.shown[i]!;
      const since = this.since[i]!;
      if (shown === STANDING) this.shownHpValue[i] = state.hp + this.impacts.pending(i);

      // Crate body: squashes a little on every landed hit; tips over and shrinks on a bounce.
      if (shown === STANDING || (shown === BOUNCED && since < BOUNCE_TIME)) {
        const p = this.punch[i]!;
        const t = shown === BOUNCED ? since / BOUNCE_TIME : 0;
        const shrink = 1 - t * t;
        this.dummy.position.set(crate.x, 0, z - t * 2.2);
        this.dummy.rotation.set(-t * 1.4, 0, 0);
        this.dummy.scale.set(w * (1 + 0.07 * p) * shrink, w * (1 - 0.1 * p) * shrink, w * (1 + 0.07 * p) * shrink);
        this.dummy.updateMatrix();
        this.bodies.setMatrixAt(bodies++, this.dummy.matrix);
      }

      // Content icon: floats and turns above the crate; after a burst it flies up and vanishes.
      const pickup = shown === BURST ? since / PICKUP_TIME : 0;
      if (shown === STANDING || (shown === BURST && pickup < 1)) {
        const size = w * 0.55 * (1 - pickup * pickup);
        const y = w + 0.35 + Math.sin(time * 3 + i) * 0.06 + pickup * 2;
        this.dummy.position.set(crate.x, y, z);
        this.dummy.rotation.set(0, time * 1.6 + i + pickup * 8, 0);
        this.dummy.scale.setScalar(size);
        this.dummy.updateMatrix();
        if (crate.content.kind === 'weapon') this.guns.setMatrixAt(guns++, this.dummy.matrix);
        else this.soldiers.setMatrixAt(soldiers++, this.dummy.matrix);
      }

      // Numbers: HP above, "+N" or the weapon's name on the front, "−N" rising after a bounce.
      if (shown === BOUNCED && since < LOSS_LABEL_TIME && this.lost[i]! > 0) {
        // The loss is the army's: it rises above the army's own number.
        this.labels.add(`−${this.lost[i]}`, crate.x, (2.6 + since * 1.2) * ls, -armyDistance, 0.8 * ls);
      }
      if (crate.z < armyDistance - BEHIND_CULL) continue;
      if (shown === STANDING) {
        this.labels.add(String(this.shownHp(i)), crate.x, w + 0.8 + 0.45 * ls, z, (0.85 + 0.15 * this.punch[i]!) * ls);
        if (crate.content.kind === 'soldiers') {
          this.labels.add(`+${crate.content.amount}`, crate.x, w * 0.5, z + w / 2 + 0.3, w * 0.36);
        } else {
          // Which weapon: the gun on top looks the same for all of them (#26; own symbols with #28).
          this.labels.add(WEAPONS[crate.content.weapon].label, crate.x, w * 0.5, z + w / 2 + 0.3, w * 0.36, 0, w);
        }
      }
    }

    this.finish(this.bodies, bodies);
    this.finish(this.guns, guns);
    this.finish(this.soldiers, soldiers);
    this.updateSplinters(dt);
  }

  /** Back to the start of a run: every crate standing, no effects. */
  reset(): void {
    this.impacts.clear();
    this.shown.fill(STANDING);
    this.since.fill(0);
    this.punch.fill(0);
    this.lost.fill(0);
    this.crates.forEach((c, i) => (this.shownHpValue[i] = c.hp));
    this.splinterCount = 0;
    this.splinters.count = 0;
    this.splinters.visible = false;
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
  }

  private burstSplinters(crate: Crate, count: number, power: number): void {
    const w = crate.width;
    for (let k = 0; k < count && this.splinterCount < SPLINTER_POOL_SIZE; k++) {
      const i = this.splinterCount++;
      const a = this.random() * Math.PI * 2;
      const out = (2 + this.random() * 3) * power;
      this.sp[i * 3] = crate.x + Math.cos(a) * w * 0.3;
      this.sp[i * 3 + 1] = w * (0.3 + this.random() * 0.5);
      this.sp[i * 3 + 2] = -crate.z + Math.sin(a) * w * 0.3;
      this.sv[i * 3] = Math.cos(a) * out;
      this.sv[i * 3 + 1] = (4 + this.random() * 4) * power;
      this.sv[i * 3 + 2] = Math.sin(a) * out;
      this.sr[i * 3] = this.random() * 6;
      this.sr[i * 3 + 1] = this.random() * 6;
      this.sr[i * 3 + 2] = this.random() * 6;
      this.ss[i] = w * (0.12 + this.random() * 0.14);
      this.sl[i] = SPLINTER_LIFE * (0.7 + this.random() * 0.3);
    }
  }

  private updateSplinters(dt: number): void {
    let i = 0;
    while (i < this.splinterCount) {
      this.sl[i]! -= dt;
      if (this.sl[i]! <= 0) {
        this.removeSplinter(i);
        continue;
      }
      this.sv[i * 3 + 1]! -= GRAVITY * dt;
      for (let c = 0; c < 3; c++) this.sp[i * 3 + c]! += this.sv[i * 3 + c]! * dt;
      if (this.sp[i * 3 + 1]! < 0.05) {
        this.sp[i * 3 + 1] = 0.05; // lie on the bridge
        this.sv[i * 3] = this.sv[i * 3]! * 0.6;
        this.sv[i * 3 + 1] = 0;
        this.sv[i * 3 + 2] = this.sv[i * 3 + 2]! * 0.6;
      }
      const life = Math.min(1, this.sl[i]! / 0.25); // shrink away at the end
      this.dummy.position.set(this.sp[i * 3]!, this.sp[i * 3 + 1]!, this.sp[i * 3 + 2]!);
      this.dummy.rotation.set(this.sr[i * 3]! * this.sl[i]!, this.sr[i * 3 + 1]! * this.sl[i]!, this.sr[i * 3 + 2]!);
      const s = this.ss[i]! * life;
      this.dummy.scale.set(s * 1.8, s * 0.5, s);
      this.dummy.updateMatrix();
      this.splinters.setMatrixAt(i, this.dummy.matrix);
      i++;
    }
    this.finish(this.splinters, this.splinterCount);
  }

  /** Swaps the last splinter into slot `i`. */
  private removeSplinter(i: number): void {
    const last = --this.splinterCount;
    if (i === last) return;
    for (let c = 0; c < 3; c++) {
      this.sp[i * 3 + c] = this.sp[last * 3 + c]!;
      this.sv[i * 3 + c] = this.sv[last * 3 + c]!;
      this.sr[i * 3 + c] = this.sr[last * 3 + c]!;
    }
    this.ss[i] = this.ss[last]!;
    this.sl[i] = this.sl[last]!;
  }

  /** Small deterministic PRNG (mulberry32-style), allocation-free. */
  private random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
