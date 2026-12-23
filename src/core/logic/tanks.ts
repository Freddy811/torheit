/**
 * Tanks of the army (#29, #171, GDD "Einheiten, Waffen und Upgrades > Einheiten").
 *
 * A tank shoots along with the soldiers, with the firepower of a quarter of
 * them: one shell a second does what so many soldiers do in that second with
 * the weapon the army carries. So it is as strong beside 100 soldiers as beside
 * 8000, and whatever makes the weapon stronger makes the tank stronger, too.
 *
 * It is no part of `Army.count`: gates, fights, the boss and the bonus stairs
 * neither count nor hit it. It stays until an obstacle touches it
 * (obstacles.ts) or the army is gone.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { Weapon } from './weapons.ts';

/** Share of the soldiers whose firepower a tank has, and at least that of so many. */
export const TANK_SHARE = 0.25;
export const TANK_LEAST = 10;
/** Seconds between two shells. */
export const TANK_RELOAD = 1;

/** An army never has more tanks than this. */
export const MAX_TANKS = 2;

/** Ground a tank covers. */
export const TANK_WIDTH = 1;
export const TANK_LENGTH = 1.4;

export interface Tank {
  /** Its place, 0 or 1; it keeps it when the other one is gone. */
  readonly slot: number;
  /** Share of the next shell that is loaded, in [0, 1]. */
  loaded: number;
}

/** Puts a new tank into `tanks`, unless there are `MAX_TANKS`. */
export function addTank(tanks: Tank[]): void {
  for (let slot = 0; slot < MAX_TANKS; slot++) {
    if (tanks.some((t) => t.slot === slot)) continue;
    tanks.push({ slot, loaded: 0 });
    return;
  }
}

/** Soldiers whose firepower `tanks` tanks have together beside `soldiers` soldiers. */
export function tankPower(tanks: number, soldiers: number): number {
  return tanks * Math.max(TANK_LEAST, soldiers * TANK_SHARE);
}

/**
 * Loads `tank` for `dt` seconds. If a shell is ready and something is in range
 * (`aimed`), it fires: returns how many shots of `weapon` the shell is worth,
 * else 0. A loaded shell waits for a target.
 */
export function stepTank(tank: Tank, soldiers: number, weapon: Weapon, dt: number, aimed: boolean): number {
  tank.loaded += dt / TANK_RELOAD;
  // As in `stepShooting`: no shot gets lost to rounding.
  if (tank.loaded < 1 - 1e-9) return 0;
  tank.loaded = aimed ? tank.loaded - 1 : 1;
  return aimed ? Math.round(tankPower(1, soldiers) * weapon.fireRate * TANK_RELOAD) : 0;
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
