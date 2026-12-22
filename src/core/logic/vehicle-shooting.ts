/**
 * Shots of the vehicles (#29, GDD "Einheiten"), next to those of the soldiers
 * (`stepShooting`). A vehicle loads all the time and fires as soon as a shot is
 * loaded and something is in range:
 *
 * - A tank shoots at the same target as the soldiers. Its shell explodes like a
 *   rocket, only bigger, and raises a shooting gate by 1.
 * - A helicopter shoots only at the nearest crate, also over hordes and gates in
 *   front of it. In the boss fight it does nothing.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { VEHICLES, type Gun, type Vehicle } from './vehicles.ts';
import { boostedGun, boostedRange, fireAt, selectTarget, type Armament, type Battlefield, type HitEvent, type ShootingArmy, type TargetRef, type WeaponBoost } from './weapons.ts';

/** Loads `vehicle` for `dt` seconds and returns how many shots it has ready. */
export function loadGun(vehicle: Vehicle, armament: Armament, dt: number): number {
  const { fireRate } = VEHICLES[vehicle.kind].gun;
  vehicle.loaded += (fireRate * (100 + armament.boost.fireRate) * dt) / 100;
  // As in `stepShooting`: no shot gets lost to rounding.
  return Math.floor(vehicle.loaded + 1e-9);
}

/** Takes `fired` of the `ready` shots; what is not fired waits, but never more than one shot. */
export function unloadGun(vehicle: Vehicle, ready: number, fired: number): void {
  vehicle.loaded = fired < ready ? 1 : Math.max(0, vehicle.loaded - fired);
}

/** Advances the vehicles' shooting by `dt` seconds. Adds one event per target hit to `events`, with the vehicle in `by`. */
export function stepVehicleShooting(armament: Armament, army: ShootingArmy, field: Battlefield, dt: number, events: HitEvent[]): void {
  const { vehicles } = army;
  if (!vehicles || army.count <= 0 || dt === 0) return;
  const n = vehicles.length; // a crate that bursts may add one
  for (let i = 0; i < n; i++) {
    const vehicle = vehicles[i]!;
    const ready = loadGun(vehicle, armament, dt);
    if (ready === 0) continue;
    let gun: Gun | null = null;
    let left = ready;
    while (left > 0) {
      const target = vehicleTarget(vehicle, armament.boost, army, field);
      if (!target) break;
      gun ??= boostedGun(VEHICLES[vehicle.kind].gun, armament.boost);
      const first = events.length;
      left -= fireAt(target, left, gun, armament, army, field, events);
      for (let e = first; e < events.length; e++) events[e] = { ...events[e]!, by: vehicle.kind };
    }
    unloadGun(vehicle, ready, ready - left);
  }
}

function vehicleTarget({ kind }: Vehicle, boost: WeaponBoost, army: ShootingArmy, field: Battlefield): TargetRef | null {
  const range = boostedRange(VEHICLES[kind].gun, boost);
  return kind === 'tank' ? selectTarget(field, army.distance, range, army.x) : nearestCrate(field, army.distance, range);
}

function nearestCrate({ crates }: Battlefield, armyDistance: number, range: number): TargetRef | null {
  let index = -1;
  let nearest = Infinity;
  for (let i = 0; i < crates.length; i++) {
    const { crate, status } = crates[i]!;
    const distance = crate.z - armyDistance;
    if (status !== 'standing' || distance < 0 || distance > range || distance >= nearest) continue;
    nearest = distance;
    index = i;
  }
  return index < 0 ? null : { kind: 'crate', index };
}
