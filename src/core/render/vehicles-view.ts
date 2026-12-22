import * as THREE from 'three';
import type { TrackRect } from '../logic/collision.ts';
import { MAX_PER_KIND, TANK_LENGTH, VEHICLES, VEHICLE_KINDS, settleVehicles, vehicleStrength, type Vehicle, type VehicleKind } from '../logic/vehicles.ts';
import type { ArmyGround, ArmyView } from './army-view.ts';
import type { NumberLabels } from './number-label.ts';
import { HELICOPTER_MUZZLE, ROTOR_Y, TANK_MUZZLE, createHelicopterGeometry, createRotorGeometry, createTankGeometry } from './vehicle-models.ts';

/** Seconds a new vehicle takes to pop up. */
const ARRIVE_TIME = 0.35;
/** A new one grows beyond its size by this share on the way. */
const ARRIVE_OVER = 0.35;

/** A helicopter hovers this high, beside the army's middle … */
const HOVER_Y = 1.9;
const HOVER_X = 0.9;
/** … and behind it, more so in a long army. From the camera it is then over the army itself, below its number, and never over what lies ahead. */
const HOVER_BACK = 1.4;
const HOVER_BACK_SHARE = 0.4;
/** With the army at the edge of the bridge they stay in the picture: their middle this close to the camera's, at zoom 1 and per zoom more. */
const HOVER_VIEW = 0.5;
const HOVER_VIEW_ZOOM = 2;
const HOVER_BOB = 0.08;
const NOSE_DOWN = 0.16;
const ROTOR_SPIN = 23; // radians/s

/** The number on a vehicle: what it counts for. */
const NUMBER_HEIGHT = 0.42;
const TANK_NUMBER = { y: 0.6, z: TANK_LENGTH / 2 } as const;
const HELICOPTER_NUMBER = { y: -0.12, z: 1.35 } as const;

/** The numbers come this far towards the camera, so the tank or soldiers right behind do not hide them. */
const NUMBER_FRONT = 1.5;

/** A vehicle about to fall is this dark (1: undamaged), a wreck even darker. */
const DAMAGED = 0.4;
const WRECK = 0.22;
/** How fast the kick of a shot is over, 1/s, and how far it tips the tank, radians. */
const KICK_RATE = 5;
const KICK = 0.12;

/**
 * A vehicle left on the stairs is in its place after about 1/n seconds. A tank
 * stays in the gap the soldiers left for it, where it is easy to see. While
 * another one still has to get past, it waits this far aside.
 */
const PARK_RATE = 7;
const PARK_ASIDE = 1.2;
/** A helicopter hovers this high there, just above the heads. */
const PARK_Y = 1.5;

/** A wreck: seconds until it is gone, share of that in which it shrinks away. */
const WRECK_TIME = 1;
const WRECK_SHRINK = 0.35;
const WRECK_HOP = 5;
const GRAVITY = 18;
/** It keeps this share of the army's speed, less and less. */
const WRECK_CARRY = 0.5;
/** Wrecks at once, more than an army can ever lose in `WRECK_TIME`. */
const MAX_WRECKS = 2 * MAX_PER_KIND * VEHICLE_KINDS.length;
/** Radius of the blast when a vehicle falls. Only looks. */
const WRECK_BLAST = 1.1;

/** A vehicle as it is shown: like in the logic, only later (see `sync`). */
interface ShownVehicle extends Vehicle {
  active: boolean;
  /** Seconds since it joined. */
  age: number;
  /** How dark it is: 1, or less if it was damaged in a fight. */
  shade: number;
  /** It stays behind on the stairs, where it goes to (`x`, `z`). */
  parked: boolean;
  parkX: number;
  parkZ: number;
  /** 1 right after a shot, decays to 0. */
  kick: number;
  /** Where it was drawn last, scene coordinates. */
  x: number;
  y: number;
  z: number;
}

interface Wreck {
  kind: VehicleKind;
  /** Seconds since it fell, `WRECK_TIME` once it is gone. */
  age: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  vz: number;
  roll: number;
  /** Side it tips over to. */
  side: number;
  /** Falls through the bridge: the hole of an abyss. */
  drops: boolean;
}

/** Where a vehicle's shot starts, scene coordinates. */
export interface Muzzle {
  x: number;
  y: number;
  z: number;
}

/**
 * The army's tanks and helicopters (#30, logic/vehicles.ts). A tank stands
 * exactly where the logic lets an obstacle hit it (`ArmyView.tankZ`);
 * helicopters hover over the rear of the army. Each carries the number it
 * counts for: together with the soldiers in sight that explains the army's
 * number, and on a damaged tank it says what it can still take. Damaged ones
 * are darker, too.
 *
 * What is shown follows the screen, not the logic (`sync`): a vehicle joins
 * when its crate visibly bursts and falls when the fight is seen to get to it.
 *
 * Draw calls: tanks 1, helicopters 2 (body and rotor), none without them; the
 * numbers share the label batch. Nothing is allocated per frame.
 */
export class VehiclesView {
  readonly group = new THREE.Group();
  readonly tanks: THREE.InstancedMesh;
  readonly helicopters: THREE.InstancedMesh;
  readonly rotors: THREE.InstancedMesh;

  /** One entry for every place there is. */
  private readonly places: readonly ShownVehicle[];
  /** Those shown now, as an army for `settleVehicles`. */
  private readonly shown: { count: number; readonly vehicles: Vehicle[] } = { count: 0, vehicles: [] };
  private readonly wrecks: Wreck[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly rotor = new THREE.Object3D();
  private readonly rotorMatrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private climbing = false;
  /** How far parked tanks are out of the way now. */
  private aside = 0;
  private speed = 0;
  private lastZ = NaN;

  /** `onWreck`: a vehicle fell at (x, z), scene coordinates; shows a blast of `radius` there. */
  constructor(private readonly onWreck: (x: number, z: number, radius: number) => void = () => {}) {
    this.places = VEHICLE_KINDS.flatMap((kind) =>
      Array.from({ length: MAX_PER_KIND }, (_, slot) => ({ kind, slot, strength: 0, loaded: 0, active: false, age: 0, shade: 1, parked: false, parkX: 0, parkZ: 0, kick: 0, x: 0, y: 0, z: 0 })),
    );
    for (let i = 0; i < MAX_WRECKS; i++) {
      this.wrecks.push({ kind: 'tank', age: WRECK_TIME, x: 0, y: 0, z: 0, vy: 0, vz: 0, roll: 0, side: 1, drops: false });
    }
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const capacity = MAX_PER_KIND + MAX_WRECKS;
    const instanced = (geometry: THREE.BufferGeometry): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.setColorAt(0, this.tint.setScalar(1)); // creates the colour buffer up front
      this.group.add(mesh);
      return mesh;
    };
    this.tanks = instanced(createTankGeometry());
    this.helicopters = instanced(createHelicopterGeometry());
    this.rotors = instanced(createRotorGeometry());
    this.dummy.rotation.order = 'YXZ';
  }

  /** What the vehicles shown count for. The rest of the army's shown number are soldiers. */
  get strength(): number {
    return vehicleStrength(this.shown.vehicles);
  }

  /** How many of `kind` are shown. */
  count(kind: VehicleKind): number {
    let n = 0;
    for (const v of this.places) if (v.active && v.kind === kind) n++;
    return n;
  }

  /**
   * Brings the vehicles shown up to date with the logic's.
   *
   * `hidden`: of each kind, how many of the newest are still in a crate on
   * screen. `playingOut`: losses are still being played out, `count` is the
   * army's number shown meanwhile; the vehicles then fall by the logic's own
   * rule as that number drops. `atObstacle`: an obstacle took someone in this
   * frame, that shows at once; `hole`: it was this abyss.
   */
  sync(
    vehicles: readonly Vehicle[],
    hidden: Readonly<Record<VehicleKind, number>>,
    playingOut: boolean,
    count: number,
    atObstacle = false,
    hole: TrackRect | null = null,
  ): void {
    if (this.climbing) return;
    for (const place of this.places) {
      const v = visible(vehicles, place, hidden[place.kind]);
      if (!place.active) {
        if (!v) continue;
        place.active = true;
        place.strength = v.strength;
        place.age = place.kick = 0;
        this.shown.vehicles.push(place);
      } else if (v) {
        if (!playingOut) place.strength = v.strength;
      } else if (!playingOut || (atObstacle && place.kind === 'tank')) {
        this.fall(place, hole);
      }
    }
    if (!playingOut) return;
    this.shown.count = count;
    settleVehicles(this.shown);
    for (const place of this.places) if (place.active && place.strength <= 0) this.fall(place, null);
  }

  /**
   * The army climbs the bonus stairs and `count` still go on (logic/climb.ts of
   * the runner). As with losses, soldiers stay behind first, then tanks, then
   * helicopters; those stay in sight on the step the army is leaving. Call
   * every frame before the army is drawn; from the first call on `sync` does nothing.
   */
  climb(count: number, ground: ArmyGround): void {
    this.climbing = true;
    this.shown.count = count;
    settleVehicles(this.shown);
    for (const place of this.places) {
      if (!place.active || place.strength > 0) continue;
      this.remove(place);
      place.parked = true;
      const tank = place.kind === 'tank';
      place.parkX = place.x;
      // Two tanks on one step: the first in front, the second behind it.
      place.parkZ = ground.restZ(!tank ? place.z : place.slot === 0 ? -Infinity : Infinity, TANK_LENGTH / 2);
    }
    this.aside = this.count('tank') > 0 ? PARK_ASIDE : 0;
  }

  /** How many stayed behind on the stairs. */
  get parked(): number {
    let n = 0;
    for (const place of this.places) if (place.parked) n++;
    return n;
  }

  /** The vehicle of `kind` that shot last, i.e. has loaded least, kicks and writes its muzzle to `out`. False if none is shown. */
  shoot(kind: VehicleKind, vehicles: readonly Vehicle[], out: Muzzle): boolean {
    let shooter: ShownVehicle | null = null;
    let least = Infinity;
    for (const place of this.places) {
      if (!place.active || place.kind !== kind || place.kick === 1) continue; // 1: shot in this frame already
      const loaded = visible(vehicles, place, 0)?.loaded ?? 1;
      if (loaded >= least) continue;
      least = loaded;
      shooter = place;
    }
    if (!shooter) return false;
    shooter.kick = 1;
    const muzzle = kind === 'tank' ? TANK_MUZZLE : HELICOPTER_MUZZLE;
    out.x = shooter.x;
    out.y = shooter.y + muzzle.y;
    out.z = shooter.z + muzzle.z;
    return true;
  }

  /**
   * Places everything for this frame. Call after `army.update`, whose
   * formation the tanks stand in, with the army's scene position. `zoom`: the
   * camera's, the numbers grow with it a little. `viewX`: scene x of the camera.
   */
  update(dt: number, time: number, army: ArmyView, x: number, z: number, labels: Pick<NumberLabels, 'add'>, zoom = 1, viewX = x, ground?: ArmyGround): void {
    const { tanks, helicopters, rotors, dummy } = this;
    if (dt > 0) {
      this.speed = Number.isNaN(this.lastZ) ? 0 : (z - this.lastZ) / dt;
      this.lastZ = z;
    }
    tanks.count = helicopters.count = rotors.count = 0;
    for (const place of this.places) {
      if (!place.active) {
        if (place.kind === 'tank') army.tankRoom[place.slot] = 0;
        if (place.parked && ground) this.drawParked(place, dt, time, ground);
        continue;
      }
      place.age += dt;
      place.kick = Math.max(0, place.kick - dt * KICK_RATE);
      const size = arriving(place.age);
      const numberHeight = NUMBER_HEIGHT * Math.sqrt(zoom) * size;
      let pitch: number;
      let roll = 0;
      let number: { readonly y: number; readonly z: number };
      if (place.kind === 'tank') {
        army.tankRoom[place.slot] = Math.min(1, place.age / ARRIVE_TIME);
        const local = army.tankZ(place.slot);
        place.x = x + army.tankX(local);
        place.z = z + local;
        pitch = KICK * place.kick;
        place.y = 0;
        if (ground) {
          const front = ground.heightAt(place.z - TANK_LENGTH / 2);
          const rear = ground.heightAt(place.z + TANK_LENGTH / 2);
          place.y = (front + rear) / 2;
          pitch += Math.atan((front - rear) / TANK_LENGTH);
        }
        number = TANK_NUMBER;
      } else {
        const side = place.slot === 0 ? -1 : 1;
        const phase = time * 2.6 + place.slot * 2;
        const middle = x + army.shiftX;
        place.x = (ground ? middle : within(middle, viewX, HOVER_VIEW + HOVER_VIEW_ZOOM * (zoom - 1))) + side * HOVER_X;
        place.z = z + HOVER_BACK + HOVER_BACK_SHARE * army.length;
        place.y = HOVER_Y + Math.sin(phase) * HOVER_BOB;
        if (ground) {
          // It fits on the step like everyone else.
          const back = HOVER_BACK + HOVER_BACK_SHARE * army.length;
          place.z = z + back + (Math.min(back, ground.halfLength - 0.6) - back) * ground.fit;
          place.y += ground.heightAt(z);
        }
        pitch = -NOSE_DOWN;
        roll = Math.sin(phase * 0.7) * 0.06;
        number = HELICOPTER_NUMBER;
      }
      const { worth } = VEHICLES[place.kind];
      // On the stairs the number goes down because others stay behind: that is no damage.
      if (!this.climbing) place.shade = place.strength >= worth ? 1 : DAMAGED + ((1 - DAMAGED) * 0.7 * place.strength) / worth;
      dummy.position.set(place.x, place.y, place.z);
      dummy.rotation.set(pitch, 0, roll);
      this.draw(place.kind, size, place.shade, time * ROTOR_SPIN + place.slot);
      labels.add(String(place.strength), place.x, place.y + number.y, place.z + number.z, numberHeight, 0, Infinity, NUMBER_FRONT);
    }
    for (const w of this.wrecks) if (w.age < WRECK_TIME) this.drawWreck(w, dt);
    for (const mesh of [tanks, helicopters, rotors]) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** One that stayed behind on the stairs: a tank makes way for the next one, a helicopter comes lower. */
  private drawParked(place: ShownVehicle, dt: number, time: number, ground: ArmyGround): void {
    const t = 1 - Math.exp(-PARK_RATE * dt);
    const height = ground.heightAt(place.parkZ) + (place.kind === 'tank' ? 0 : PARK_Y);
    const parkX = place.parkX + (place.kind === 'tank' ? this.aside : 0);
    place.x += (parkX - place.x) * t;
    place.y += (height - place.y) * t;
    place.z += (place.parkZ - place.z) * t;
    this.dummy.position.set(place.x, place.y, place.z);
    this.dummy.rotation.set(0, 0, 0);
    this.draw(place.kind, 1, place.shade, time * ROTOR_SPIN);
  }

  private drawWreck(w: Wreck, dt: number): void {
    const { dummy } = this;
    w.age += dt;
    if (w.age >= WRECK_TIME) return;
    w.vy -= GRAVITY * dt;
    w.vz *= Math.exp(-3 * dt);
    w.y += w.vy * dt;
    w.z += w.vz * dt;
    if (!w.drops && w.y <= 0) {
      if (w.kind === 'helicopter' && w.vy < -1) this.onWreck(w.x, w.z, WRECK_BLAST);
      w.y = 0;
      w.vy = 0;
    } else {
      w.roll += w.side * 2.2 * dt;
    }
    const left = (1 - w.age / WRECK_TIME) / WRECK_SHRINK;
    dummy.position.set(w.x, w.y + (w.kind === 'helicopter' ? 0.35 : 0), w.z);
    // A helicopter spins as it comes down.
    dummy.rotation.set(w.drops ? -0.9 * Math.min(1, w.age * 4) : 0.15, w.kind === 'helicopter' ? w.roll * 4 : 0, w.roll);
    this.draw(w.kind, Math.min(1, left), WRECK, w.age * 5);
  }

  /** Draws one at `dummy`'s position and rotation. */
  private draw(kind: VehicleKind, size: number, shade: number, spin: number): void {
    const { dummy, rotor, tint } = this;
    dummy.scale.setScalar(Math.max(1e-3, size));
    dummy.updateMatrix();
    tint.setScalar(shade);
    const mesh = kind === 'tank' ? this.tanks : this.helicopters;
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    mesh.setColorAt(mesh.count++, tint);
    if (kind === 'tank') return;
    rotor.position.y = ROTOR_Y;
    rotor.rotation.y = spin;
    rotor.updateMatrix();
    this.rotors.setMatrixAt(this.rotors.count, this.rotorMatrix.multiplyMatrices(dummy.matrix, rotor.matrix));
    this.rotors.setColorAt(this.rotors.count++, tint);
  }

  /** Takes `place` out of the army and lets it fall. */
  private fall(place: ShownVehicle, hole: TrackRect | null): void {
    this.remove(place);
    let wreck = this.wrecks[0]!;
    for (const w of this.wrecks) if (w.age > wreck.age) wreck = w;
    const drops = hole !== null && place.kind === 'tank';
    wreck.kind = place.kind;
    wreck.age = 0;
    wreck.x = place.x;
    wreck.y = place.y;
    wreck.z = place.z;
    wreck.roll = 0;
    wreck.side = place.slot === 0 ? 1 : -1;
    wreck.drops = drops;
    wreck.vy = drops || place.kind === 'helicopter' ? 0 : WRECK_HOP;
    wreck.vz = this.speed * WRECK_CARRY;
    if (drops) {
      // It only touched the hole with an edge, maybe: it falls in, not through the bridge.
      wreck.x = within(place.x, hole.x, hole.width / 2 - 0.5);
      wreck.z = within(place.z, -hole.distance, hole.depth / 2 - TANK_LENGTH / 2);
      wreck.vz = 0;
    } else if (place.kind === 'tank') {
      this.onWreck(place.x, place.z, WRECK_BLAST);
    }
  }

  private remove(place: ShownVehicle): void {
    place.active = false;
    const { vehicles } = this.shown;
    const i = vehicles.indexOf(place);
    if (i >= 0) vehicles.splice(i, 1);
  }
}

/** The logic's vehicle on this place, unless it is among the newest `hidden` of its kind. */
function visible(vehicles: readonly Vehicle[], { kind, slot }: Vehicle, hidden: number): Vehicle | null {
  let newer = 0;
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i]!;
    if (v.kind !== kind) continue;
    if (v.slot === slot) return newer < hidden ? null : v;
    newer++;
  }
  return null;
}

/** Size of a vehicle `age` seconds after it joined: pops up and settles at 1. */
function arriving(age: number): number {
  if (age >= ARRIVE_TIME) return 1;
  const t = age / ARRIVE_TIME;
  return t + ARRIVE_OVER * Math.sin(Math.PI * t);
}

function within(value: number, middle: number, half: number): number {
  const room = Math.max(0, half);
  return Math.max(middle - room, Math.min(middle + room, value));
}
