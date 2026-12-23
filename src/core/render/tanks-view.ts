import * as THREE from 'three';
import type { TrackRect } from '../logic/collision.ts';
import { MAX_TANKS, TANK_LENGTH, type Tank } from '../logic/tanks.ts';
import type { ArmyGround, ArmyView } from './army-view.ts';
import { TANK_MUZZLE, createTankGeometry } from './tank-model.ts';

/** Seconds a new tank takes to pop up. */
const ARRIVE_TIME = 0.35;
/** A new one grows beyond its size by this share on the way. */
const ARRIVE_OVER = 0.35;
/** How fast the first one moves over for the second, in 1/s. */
const ASIDE_RATE = 12;

/** A wreck is this dark (1: as new). */
const WRECK = 0.22;
/** How fast the kick of a shot is over, 1/s, how far it tips the tank, radians, and how far it throws it back. */
const KICK_RATE = 4;
const KICK = 0.16;
const KICK_BACK = 0.22;

/** A wreck: seconds until it is gone, share of that in which it shrinks away. */
const WRECK_TIME = 1;
const WRECK_SHRINK = 0.35;
const WRECK_HOP = 5;
const GRAVITY = 18;
/** It keeps this share of the army's speed, less and less. */
const WRECK_CARRY = 0.5;
/** Radius of the blast when a tank falls. Only looks. */
const WRECK_BLAST = 1.4;

/** A tank as it is shown: like in the logic, only later (see `sync`). */
interface ShownTank {
  active: boolean;
  /** How far from the army's middle it is drawn sideways, and where the logic has it (`Tank.x`). */
  aside: number;
  goal: number;
  /** `Tank.loaded` as of the last `fired`. */
  loaded: number;
  /** Seconds since it joined. */
  age: number;
  /** 1 right after a shot, decays to 0. */
  kick: number;
  /** Where it was drawn last, scene coordinates. */
  x: number;
  y: number;
  z: number;
}

/** Where a shell starts, scene coordinates. */
export interface Muzzle {
  x: number;
  y: number;
  z: number;
}

interface Wreck {
  /** Seconds since it fell, `WRECK_TIME` once it is gone. */
  age: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  vz: number;
  roll: number;
  /** Falls through the bridge: the hole of an abyss. */
  drops: boolean;
}

/**
 * The army's tanks (#30, logic/tanks.ts). A tank stands exactly where the logic
 * lets an obstacle hit it (`ArmyView.tankZ`). It joins when its crate visibly
 * bursts (`sync`) and falls where an obstacle touches it or with the last soldier.
 *
 * One draw call, none without tanks. Nothing is allocated per frame.
 */
export class TanksView {
  readonly mesh: THREE.InstancedMesh;
  /** One for every place there is, and what is left of the last one there. */
  private readonly places: readonly ShownTank[];
  private readonly wrecks: readonly Wreck[];
  private readonly dummy = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private speed = 0;
  private lastZ = NaN;

  /** `onWreck`: a tank fell at (x, z), scene coordinates; shows a blast of `radius` there. */
  constructor(private readonly onWreck: (x: number, z: number, radius: number) => void = () => {}) {
    this.places = Array.from({ length: MAX_TANKS }, () => ({ active: false, aside: 0, goal: 0, loaded: 0, age: 0, kick: 0, x: 0, y: 0, z: 0 }));
    this.wrecks = Array.from({ length: MAX_TANKS }, () => ({ age: WRECK_TIME, x: 0, y: 0, z: 0, vy: 0, vz: 0, roll: 0, drops: false }));
    this.mesh = new THREE.InstancedMesh(createTankGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 2 * MAX_TANKS);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.setColorAt(0, this.tint.setScalar(1)); // creates the colour buffer up front
    this.dummy.rotation.order = 'YXZ';
  }

  /** How many are shown. */
  get count(): number {
    let n = 0;
    for (const place of this.places) if (place.active) n++;
    return n;
  }

  /**
   * Brings the tanks shown up to date with the logic's. `hidden`: how many of
   * the newest are still in a crate on screen. `alive`: soldiers are still
   * shown. `hole`: the abyss that took someone in this frame.
   */
  sync(tanks: readonly Tank[], hidden: number, alive: boolean, hole: TrackRect | null = null): void {
    this.places.forEach((place, slot) => {
      const i = tanks.findIndex((t) => t.slot === slot);
      const there = alive && i >= 0 && i < tanks.length - hidden;
      if (there && !place.active) {
        place.active = true;
        place.age = place.kick = place.loaded = 0;
        place.aside = tanks[i]!.x;
      } else if (!there && place.active) {
        this.fall(slot, hole);
      }
      if (there) place.goal = tanks[i]!.x;
    });
  }

  /** Every tank shown that has fired since the last call kicks and writes its muzzle to `muzzles`, scene coordinates. Returns how many. */
  fired(tanks: readonly Tank[], muzzles: readonly Muzzle[]): number {
    let n = 0;
    for (const { slot, loaded } of tanks) {
      const place = this.places[slot]!;
      if (place.active && loaded < place.loaded) {
        place.kick = 1;
        const muzzle = muzzles[n++]!;
        muzzle.x = place.x;
        muzzle.y = place.y + TANK_MUZZLE.y;
        muzzle.z = place.z + TANK_MUZZLE.z;
      }
      place.loaded = loaded;
    }
    return n;
  }

  /** Places everything for this frame. Call after `army.update`, whose formation the tanks stand in, with the army's scene position. */
  update(dt: number, army: ArmyView, x: number, z: number, ground?: ArmyGround): void {
    const { mesh, dummy } = this;
    if (dt > 0) {
      this.speed = Number.isNaN(this.lastZ) ? 0 : (z - this.lastZ) / dt;
      this.lastZ = z;
    }
    mesh.count = 0;
    this.places.forEach((place, slot) => {
      if (!place.active) {
        army.tankRoom[slot] = 0;
        return;
      }
      place.age += dt;
      place.kick = Math.max(0, place.kick - dt * KICK_RATE);
      army.tankRoom[slot] = Math.min(1, place.age / ARRIVE_TIME);
      place.aside += (place.goal - place.aside) * (1 - Math.exp(-ASIDE_RATE * dt));
      army.tankAside[slot] = place.aside;
      const local = army.tankZ;
      place.x = x + army.tankX(slot);
      place.y = 0;
      place.z = z + local;
      let pitch = KICK * place.kick;
      if (ground) {
        const front = ground.heightAt(place.z - TANK_LENGTH / 2);
        const rear = ground.heightAt(place.z + TANK_LENGTH / 2);
        place.y = (front + rear) / 2;
        pitch += Math.atan((front - rear) / TANK_LENGTH);
      }
      dummy.position.set(place.x, place.y, place.z + KICK_BACK * place.kick);
      dummy.rotation.set(pitch, 0, 0);
      this.draw(arriving(place.age), 1);
    });
    this.wrecks.forEach((w, slot) => this.drawWreck(w, slot === 0 ? 1 : -1, dt));
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }

  private drawWreck(w: Wreck, side: number, dt: number): void {
    if (w.age >= WRECK_TIME) return;
    w.age += dt;
    w.vy -= GRAVITY * dt;
    w.vz *= Math.exp(-3 * dt);
    w.y += w.vy * dt;
    w.z += w.vz * dt;
    if (!w.drops && w.y <= 0) w.y = w.vy = 0;
    else w.roll += side * 2.2 * dt;
    this.dummy.position.set(w.x, w.y, w.z);
    this.dummy.rotation.set(w.drops ? -0.9 * Math.min(1, w.age * 4) : 0.15, 0, w.roll);
    this.draw(Math.min(1, (1 - w.age / WRECK_TIME) / WRECK_SHRINK), WRECK);
  }

  /** Draws one at `dummy`'s position and rotation. */
  private draw(size: number, shade: number): void {
    const { dummy, mesh, tint } = this;
    dummy.scale.setScalar(Math.max(1e-3, size));
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    mesh.setColorAt(mesh.count++, tint.setScalar(shade));
  }

  /** The tank on `slot` is gone: its wreck falls over, or into the `hole`. */
  private fall(slot: number, hole: TrackRect | null): void {
    const place = this.places[slot]!;
    const wreck = this.wrecks[slot]!;
    place.active = false;
    wreck.age = wreck.roll = 0;
    wreck.drops = hole !== null;
    if (hole) {
      // It only touched the hole with an edge, maybe: it falls in, not through the bridge.
      wreck.x = within(place.x, hole.x, hole.width / 2 - 0.5);
      wreck.z = within(place.z, -hole.distance, hole.depth / 2 - TANK_LENGTH / 2);
      wreck.vy = wreck.vz = 0;
    } else {
      wreck.x = place.x;
      wreck.z = place.z;
      wreck.vy = WRECK_HOP;
      wreck.vz = this.speed * WRECK_CARRY;
      this.onWreck(place.x, place.z, WRECK_BLAST);
    }
    wreck.y = place.y;
  }
}

/** Size of a tank `age` seconds after it joined: pops up and settles at 1. */
function arriving(age: number): number {
  if (age >= ARRIVE_TIME) return 1;
  const t = age / ARRIVE_TIME;
  return t + ARRIVE_OVER * Math.sin(Math.PI * t);
}

function within(value: number, middle: number, half: number): number {
  const room = Math.max(0, half);
  return Math.max(middle - room, Math.min(middle + room, value));
}
