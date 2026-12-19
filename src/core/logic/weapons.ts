/**
 * Weapons and auto-shooting (GDD "Einheiten, Waffen und Upgrades > Waffen",
 * "Mechaniken > Tore", "Mechaniken > Waffenkisten", "Mechaniken > Gegnerhorden",
 * "Finale und Bosse").
 *
 * The army always carries exactly one weapon for all soldiers and shoots on
 * its own at whatever is in front of it. Values are balancing starting
 * points, not fixed numbers. Pure logic: no DOM, no Three.js. Visible shots
 * are only presentation: the logic reports hit events, the renderer draws
 * them (#10).
 */

import type { Army } from './army.ts';
import { hitCrate, type CrateState } from './crates.ts';
import { applyHits, type EnemyGroup } from './enemies.ts';
import { pickGateSide, type ShootingGateState } from './gate-pairs.ts';
import { hitShootingGate } from './gates.ts';

export type WeaponId = 'pistol' | 'machineGun';

export interface Weapon {
  readonly id: WeaponId;
  /** Display name. */
  readonly name: string;
  /** Damage per shot. */
  readonly damage: number;
  /** Shots per second per soldier ("niedrig" / "hoch" in the GDD). */
  readonly fireRate: number;
  /** Forward distance from the army centre within which targets are hit. */
  readonly range: number;
}

/**
 * The weapon table. "niedrig" fire rate = 1 shot/s, "hoch" = 3 shots/s. Every
 * shot kills an enemy, so at twice these rates an army shot down hordes
 * several times its size and contact fights were all or nothing (#98).
 * The range is the same for both: about 3 s of running in the
 * runner mode.
 *
 * `damage`, `fireRate` and `range` match the fields of `EncounterConfig`
 * (enemies.ts), so `{ ...WEAPONS[id], armyZ, contactDistance }` is a complete
 * encounter config.
 */
export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  pistol: { id: 'pistol', name: 'Pistole', damage: 1, fireRate: 1, range: 30 },
  machineGun: { id: 'machineGun', name: 'Maschinengewehr', damage: 1, fireRate: 3, range: 30 },
};

/** Every army starts a level with this weapon. */
export const STARTING_WEAPON: WeaponId = 'pistol';

/** GDD: damage per second = soldiers × weapon damage × fire rate. */
export function damagePerSecond(soldiers: number, weapon: Weapon): number {
  return soldiers * weapon.damage * weapon.fireRate;
}

/** The army's weapon and the part of a shot not yet fired. */
export interface Armament {
  weapon: WeaponId;
  /** Fractional shots carried over between steps, in [0, 1). */
  shotCarry: number;
}

export function createArmament(weapon: WeaponId = STARTING_WEAPON): Armament {
  return { weapon, shotCarry: 0 };
}

/**
 * Switches the weapon at runtime (crate content, later weapon gates). Takes
 * effect from the next step; the carried fraction of a shot is kept.
 */
export function switchWeapon(armament: Armament, weapon: WeaponId): void {
  armament.weapon = weapon;
}

/**
 * Anything else with a forward position and HP, e.g. a boss. A
 * boss fight itself belongs to the mode; here the boss is only a target that
 * can be shot.
 */
export interface HpTarget {
  readonly z: number;
  readonly x: number;
  /** HP left; hit while > 0. */
  hp: number;
}

/**
 * Everything the army can shoot at during a run. Arrays are updated in
 * place: crate states are replaced by their new state, enemy groups, shooting
 * gates and the boss are mutated.
 */
export interface Battlefield {
  crates: CrateState[];
  enemies: EnemyGroup[];
  /** The shooting gates: `GateRunState.shooting`. */
  gates?: ShootingGateState[];
  boss?: HpTarget;
}

export type TargetRef =
  | { readonly kind: 'crate'; readonly index: number }
  | { readonly kind: 'enemy'; readonly index: number }
  | { readonly kind: 'gate'; readonly index: number }
  | { readonly kind: 'boss' };

/** One step's shots on one target, for the renderer and sound. */
export interface HitEvent {
  readonly target: TargetRef;
  /** Target position at the moment of the hits; on a gate, straight ahead of the army. */
  readonly z: number;
  readonly x: number;
  /** Shots that hit this target in this step (≥ 1). Each raises a shooting gate by 1. */
  readonly shots: number;
  /** Total damage dealt: shots × weapon damage (means nothing to a shooting gate). */
  readonly damage: number;
  /** Enemies killed by these shots (enemy groups only, else 0). */
  readonly killed: number;
  /** True if these shots destroyed the target (crate burst, group wiped out, boss at 0) or raised a gate to its maximum. */
  readonly destroyed: boolean;
}

/**
 * Target selection: the army shoots at the nearest target in front of it
 * that can still be hit, crates, enemy groups and the boss alike. "In front"
 * means the forward distance `z − army.distance` lies in [0, range]; the
 * lateral position does not matter (GDD: "schießt automatisch auf alles vor
 * ihr"). Targets behind the army centre or beyond the range are ignored.
 * On equal distance the order is: crates, then enemy groups, then shooting
 * gates, then the boss, each in array order. Returns null if nothing is in range.
 *
 * A shooting gate is only a target while it is below its maximum, the army has
 * not reached it and the army (at `armyX`) is on its side of the pair. From
 * the other side the shots pass it and go to the next target.
 */
export function selectTarget(field: Battlefield, armyDistance: number, range: number, armyX = 0): TargetRef | null {
  let best: TargetRef | null = null;
  let bestDistance = Infinity;
  const consider = (z: number, ref: TargetRef): void => {
    const d = z - armyDistance;
    if (d >= 0 && d <= range && d < bestDistance) {
      best = ref;
      bestDistance = d;
    }
  };
  field.crates.forEach((c, index) => {
    if (c.status === 'standing') consider(c.crate.z, { kind: 'crate', index });
  });
  field.enemies.forEach((g, index) => {
    if (g.count > 0) consider(g.z, { kind: 'enemy', index });
  });
  field.gates?.forEach(({ gate, pair, side }, index) => {
    const ahead = pair.distance > armyDistance;
    if (ahead && gate.value < gate.max && pickGateSide(pair, armyX) === side) {
      consider(pair.distance, { kind: 'gate', index });
    }
  });
  if (field.boss && field.boss.hp > 0) consider(field.boss.z, { kind: 'boss' });
  return best;
}

/** What shooting needs to know about the army. */
export type ShootingArmy = Pick<Army, 'count' | 'distance'> & Partial<Pick<Army, 'x'>>;

/**
 * Advances auto-shooting by `dt` seconds.
 *
 * Damage per second is soldiers × damage × fire rate: each step adds
 * `count · fireRate · dt` shots to the carry, whole shots are fired, each
 * dealing the weapon's damage. With a fixed `dt` the result is fully
 * deterministic. Shots only build up while a target is in range.
 *
 * Shots go to the selected target (see `selectTarget`). Shots beyond what
 * destroys it spill over to the next target in range in the same step; if
 * none is left they are lost. A crate that bursts applies its content right
 * away: a soldier bonus raises `army.count`, a weapon switches `armament`
 * (both count from the next step; this step's shots were already fired).
 *
 * `army.x` decides which shooting gates can be hit; default 0 (track centre).
 *
 * Returns one hit event per target hit, in the order they were hit.
 */
export function stepShooting(
  armament: Armament,
  army: ShootingArmy,
  field: Battlefield,
  dt: number,
): HitEvent[] {
  if (!(dt >= 0)) throw new RangeError(`dt must be non-negative, got ${dt}`);
  const weapon = WEAPONS[armament.weapon];
  if (army.count <= 0 || dt === 0) return [];
  if (!selectTarget(field, army.distance, weapon.range, army.x)) return [];

  armament.shotCarry += army.count * weapon.fireRate * dt;
  // The epsilon keeps sums like 60 × (1/3) from losing a shot to rounding.
  let shots = Math.floor(armament.shotCarry + 1e-9);
  armament.shotCarry = Math.max(0, armament.shotCarry - shots);

  const events: HitEvent[] = [];
  while (shots > 0) {
    const target = selectTarget(field, army.distance, weapon.range, army.x);
    if (!target) break;
    const event = fireAt(target, shots, weapon, armament, army, field);
    events.push(event);
    shots -= event.shots;
  }
  return events;
}

/** Fires up to `shots` shots at one target; uses only as many as it takes to destroy it. */
function fireAt(
  target: TargetRef,
  shots: number,
  weapon: Weapon,
  armament: Armament,
  army: ShootingArmy,
  field: Battlefield,
): HitEvent {
  const { damage } = weapon;
  switch (target.kind) {
    case 'crate': {
      const state = field.crates[target.index]!;
      const used = Math.min(shots, Math.ceil(state.hp / damage));
      const result = hitCrate(state, used * damage, { count: army.count, weapon: armament.weapon });
      field.crates[target.index] = result.state;
      if (result.burst) {
        army.count = result.army.count;
        if (result.army.weapon !== armament.weapon) switchWeapon(armament, result.army.weapon);
      }
      return hit(target, state.crate.z, state.crate.x, used, damage, 0, result.burst);
    }
    case 'enemy': {
      const group = field.enemies[target.index]!;
      const used = Math.min(shots, shotsToWipeOut(group, damage));
      const killed = applyHits(group, used, damage);
      return hit(target, group.z, group.x, used, damage, killed, group.count === 0);
    }
    case 'gate': {
      const state = field.gates![target.index]!;
      const { value, max } = state.gate;
      const used = Math.min(shots, max - value);
      state.gate = hitShootingGate(state.gate, used);
      return hit(target, state.pair.distance, army.x ?? 0, used, damage, 0, state.gate.value === max);
    }
    case 'boss': {
      const boss = field.boss!;
      const used = Math.min(shots, Math.ceil(boss.hp / damage));
      boss.hp = Math.max(0, boss.hp - used * damage);
      return hit(target, boss.z, boss.x, used, damage, 0, boss.hp === 0);
    }
  }
}

/** Shots needed to kill every enemy in the group (damage does not spill between enemies). */
export function shotsToWipeOut(group: EnemyGroup, damage: number): number {
  if (group.count === 0) return 0;
  const front = Math.ceil((group.hp - group.frontDamage) / damage);
  return front + (group.count - 1) * Math.ceil(group.hp / damage);
}

function hit(
  target: TargetRef,
  z: number,
  x: number,
  shots: number,
  damage: number,
  killed: number,
  destroyed: boolean,
): HitEvent {
  return { target, z, x, shots, damage: shots * damage, killed, destroyed };
}
