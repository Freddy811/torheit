/**
 * Vehicles of the army (#29, GDD "Einheiten, Waffen und Upgrades > Einheiten"):
 * tank and helicopter, special units that count for several soldiers.
 *
 * `Army.count` stays the one size of the army and has the vehicles in it: 12
 * soldiers and a tank are 22. Gates, fights, the boss and the bonus stairs
 * work with that number and need to know nothing about vehicles:
 *
 * - Whatever adds to the number adds soldiers. Gates never multiply vehicles.
 * - Whatever takes from the number takes soldiers first, then tanks, and
 *   helicopters last (`settleVehicles`). A vehicle that is hit counts for what
 *   it can still take, so a tank falls after 10 enemies, and fights stay 1:1.
 *   It shoots at full rate until it falls.
 *
 * Only an obstacle is different (obstacles.ts): a tank it touches is gone at
 * once like a soldier, a helicopter flies over it.
 *
 * Vehicles have guns of their own (vehicle-shooting.ts). A new weapon for the
 * soldiers does not change them, the boost from the shop and from crates holds for them, too.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { Weapon } from './weapons.ts';

export type VehicleKind = 'tank' | 'helicopter';

export const VEHICLE_KINDS: readonly VehicleKind[] = ['tank', 'helicopter'];

/** What a shot does, without the name of a weapon. */
export type Gun = Omit<Weapon, 'id' | 'name' | 'label'>;

export interface VehicleType {
  /** Soldiers it counts for, and enemies it takes to bring it down. */
  readonly worth: number;
  readonly gun: Gun;
}

/**
 * Starting points for balancing. Measured in levels 11 to 20, a tank is worth
 * about 10 soldiers and a helicopter a little less than 5.
 *
 * - Tank: one shell every 2 s, 30 damage per second on a crate or boss like 10
 *   machine guns, about 10 kills per second in a horde like 10 pistols.
 * - Helicopter: 15 damage per second like 5 machine guns, but only on crates.
 */
export const VEHICLES: Readonly<Record<VehicleKind, VehicleType>> = {
  tank: {
    worth: 10,
    gun: { damage: 60, fireRate: 0.5, range: 30, pellets: 1, spreadFrom: Infinity, blastRadius: 2, pierce: 1 },
  },
  helicopter: {
    worth: 5,
    gun: { damage: 5, fireRate: 3, range: 30, pellets: 1, spreadFrom: Infinity, blastRadius: 0, pierce: 1 },
  },
};

/** An army never has more vehicles of one kind than this. */
export const MAX_PER_KIND = 2;

/** Ground a tank covers. */
export const TANK_WIDTH = 1;
export const TANK_LENGTH = 1.4;

export interface Vehicle {
  readonly kind: VehicleKind;
  /** Its place among those of its kind, 0 or 1; it keeps it when the other one falls. */
  readonly slot: number;
  /** What it still counts for, from `worth` down to 1. */
  strength: number;
  /** Share of the next shot that is loaded, in [0, 1]. */
  loaded: number;
}

/** The part of the army that matters here. */
interface VehicleArmy {
  count: number;
  readonly vehicles: Vehicle[];
}

export function isVehicleKind(kind: unknown): kind is VehicleKind {
  return typeof kind === 'string' && (VEHICLE_KINDS as readonly string[]).includes(kind);
}

/**
 * Puts a new vehicle into `vehicles`. Its worth has to be in the army's number
 * already. If there are `MAX_PER_KIND` of its kind, none is added, so that its
 * worth counts as soldiers.
 */
export function addVehicle(vehicles: Vehicle[], kind: VehicleKind): void {
  for (let slot = 0; slot < MAX_PER_KIND; slot++) {
    if (vehicles.some((v) => v.kind === kind && v.slot === slot)) continue;
    vehicles.push({ kind, slot, strength: VEHICLES[kind].worth, loaded: 0 });
    return;
  }
}

/** How much of the army's number the vehicles are, all or those of one kind. */
export function vehicleStrength(vehicles: readonly Vehicle[], kind?: VehicleKind): number {
  let sum = 0;
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i]!;
    if (kind === undefined || v.kind === kind) sum += v.strength;
  }
  return sum;
}

/** Soldiers in the army: its number without the vehicles. */
export function soldierCount(army: { readonly count: number; readonly vehicles?: readonly Vehicle[] }): number {
  return army.vehicles ? Math.max(0, army.count - vehicleStrength(army.vehicles)) : army.count;
}

/**
 * Call after the army's number dropped and before it can grow again: if no
 * soldiers are left to make up for it, tanks and then helicopters take the
 * rest, one after the other.
 */
export function settleVehicles(army: VehicleArmy): void {
  const { vehicles } = army;
  if (vehicles.length === 0) return;
  let missing = vehicleStrength(vehicles) - army.count;
  for (let k = 0; k < VEHICLE_KINDS.length && missing > 0; k++) {
    for (let i = 0; i < vehicles.length && missing > 0; ) {
      const v = vehicles[i]!;
      if (v.kind !== VEHICLE_KINDS[k]) {
        i++;
        continue;
      }
      const hits = Math.min(missing, v.strength);
      missing -= hits;
      v.strength -= hits;
      if (v.strength > 0) i++;
      else vehicles.splice(i, 1);
    }
  }
}

/**
 * How far ahead of the army's centre the middle of a tank is (below 0:
 * behind), with soldiers reaching `halfLength` ahead and behind. Tanks drive
 * on the centre line, the first in front, the second at the back, and never
 * overlap.
 */
export function tankOffset(slot: number, halfLength: number): number {
  const offset = Math.max(TANK_LENGTH / 2, halfLength - TANK_LENGTH / 2);
  return slot === 0 ? offset : -offset;
}
