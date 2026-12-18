/**
 * Weapon data (GDD "Einheiten, Waffen und Upgrades > Waffen").
 *
 * The army always carries exactly one weapon for all soldiers. This module
 * only holds the data; auto-shooting itself is #9. Values are balancing
 * starting points, not fixed numbers. Pure logic.
 */

export type WeaponId = 'pistol' | 'machineGun';

export interface Weapon {
  readonly id: WeaponId;
  /** Display name. */
  readonly name: string;
  /** Damage per shot. */
  readonly damage: number;
  /** Shots per second per soldier ("niedrig" / "hoch" in the GDD). */
  readonly fireRate: number;
}

export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  pistol: { id: 'pistol', name: 'Pistole', damage: 1, fireRate: 1 },
  machineGun: { id: 'machineGun', name: 'Maschinengewehr', damage: 1, fireRate: 4 },
};

/** Every army starts a level with this weapon. */
export const STARTING_WEAPON: WeaponId = 'pistol';
