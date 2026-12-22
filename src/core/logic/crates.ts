/**
 * Weapon crates (GDD "Mechaniken > Waffenkisten").
 *
 * A crate stands on the track with an HP number. Shots from the army reduce
 * its HP; at 0 HP it bursts and its content is applied to the army. If the
 * army reaches it with HP left, the army bounces off and loses
 * ⌊remaining HP ÷ 10⌋ soldiers; the crate is gone either way.
 *
 * Pure logic: no DOM, no Three.js. All functions return new objects.
 */

import type { Army } from './army.ts';
import { armyHits, type TrackRect } from './collision.ts';
import { hpLeft } from './hp.ts';
import { VEHICLES, type VehicleKind } from './vehicles.ts';
import type { BoostKind, WeaponBoost } from './weapons.ts';

/** What a crate releases when it bursts. */
export type CrateContent =
  /** One stage more for the army's weapon, whichever it is (#164). */
  | { readonly kind: 'weapon' }
  | { readonly kind: 'soldiers'; readonly amount: number }
  | { readonly kind: 'vehicle'; readonly vehicle: VehicleKind }
  /** An upgrade until the end of the level (#27), `CRATE_BOOSTS` says how much. */
  | { readonly kind: 'boost'; readonly boost: BoostKind };

/** A crate as placed in a track section (level data). */
export interface Crate {
  /** Distance along the track, same axis as the army's forward position. */
  readonly z: number;
  /** Lateral centre on the track. */
  readonly x: number;
  /** Lateral width of the crate, for collision. */
  readonly width: number;
  /** Starting HP, a positive integer (e.g. 150). */
  readonly hp: number;
  readonly content: CrateContent;
}

/**
 * - standing: on the track, can be shot or run into
 * - burst: destroyed by shots, content was released
 * - bounced: the army ran into it with HP left; crate is gone
 */
export type CrateStatus = 'standing' | 'burst' | 'bounced';

/** Runtime state of one crate during a run. */
export interface CrateState {
  readonly crate: Crate;
  /** HP left, never below 0. */
  readonly hp: number;
  readonly status: CrateStatus;
  /** The upgrade the army's weapons got from this burst crate (#27). */
  readonly boost?: WeaponBoost;
  /** The stage this burst crate brought the army's weapon to (#164). */
  readonly stage?: number;
}

/** The part of the army a crate cares about. */
export interface CrateArmy {
  readonly count: Army['count'];
}

export interface CrateHitResult {
  readonly state: CrateState;
  readonly army: CrateArmy;
  /** True exactly on the hit that brought HP to 0. */
  readonly burst: boolean;
}

export interface CrateContactResult {
  readonly state: CrateState;
  readonly army: CrateArmy;
  /** Soldiers lost by bouncing off (0 if the crate was already gone). */
  readonly lost: number;
  /** True if the bounce left the army at 0 soldiers. */
  readonly defeated: boolean;
}

export function createCrateState(crate: Crate): CrateState {
  assertPositiveInteger(crate.hp, 'crate hp');
  if (crate.content.kind === 'soldiers') {
    assertNonNegativeInteger(crate.content.amount, 'soldier bonus');
  }
  return { crate, hp: crate.hp, status: 'standing' };
}

/**
 * Applies damage from auto-shooting. Damage may be fractional (e.g. a
 * damage-per-second share for one frame). Hits on a crate that is no longer
 * standing change nothing. When HP reaches 0 the crate bursts and its content
 * is applied to the army.
 */
export function hitCrate(state: CrateState, damage: number, army: CrateArmy): CrateHitResult {
  if (!Number.isFinite(damage) || damage < 0) {
    throw new RangeError(`damage must be a non-negative finite number, got ${damage}`);
  }
  if (state.status !== 'standing' || damage === 0) {
    return { state, army, burst: false };
  }

  const hp = hpLeft(state.hp, damage);
  if (hp > 0) {
    return { state: { ...state, hp }, army, burst: false };
  }
  return {
    state: { ...state, hp: 0, status: 'burst' },
    army: applyCrateContent(army, state.crate.content),
    burst: true,
  };
}

/** What a crate's content adds to the army's number. */
export function crateBonus(content: CrateContent): number {
  switch (content.kind) {
    case 'weapon':
    case 'boost':
      return 0;
    case 'soldiers':
      return content.amount;
    case 'vehicle':
      return VEHICLES[content.vehicle].worth;
  }
}

/** Applies a crate's content to the army's number. Weapon, upgrade and vehicle themselves join in `stepShooting` (`raiseStage`, `addBoost`, `addVehicle`). */
export function applyCrateContent(army: CrateArmy, content: CrateContent): CrateArmy {
  return { ...army, count: army.count + crateBonus(content) };
}

/** Soldiers lost when bouncing off a crate with this much HP left. */
export function bounceLoss(remainingHp: number): number {
  return Math.floor(Math.max(0, remainingHp) / 10);
}

/**
 * The army reaches the crate. If it is still standing, the army bounces off,
 * loses ⌊remaining HP ÷ 10⌋ soldiers (never below 0) and the crate is gone.
 * A crate that already burst or bounced does nothing.
 */
export function contactCrate(state: CrateState, army: CrateArmy): CrateContactResult {
  assertNonNegativeInteger(army.count, 'army count');
  if (state.status !== 'standing') {
    return { state, army, lost: 0, defeated: false };
  }

  const lost = Math.min(army.count, bounceLoss(state.hp));
  const count = army.count - lost;
  return {
    state: { ...state, status: 'bounced' },
    army: { ...army, count },
    lost,
    defeated: count === 0,
  };
}

/**
 * Ground rectangle of a crate for collision. Crates are square: as deep as
 * they are wide.
 */
export function crateRect(crate: Crate): TrackRect {
  return { x: crate.x, distance: crate.z, width: crate.width, depth: crate.width };
}

/**
 * True if the army (centre, width and depth, see `armyWidth`/`armyDepth`)
 * runs into a crate that is still standing. Call `contactCrate` then.
 */
export function touchesCrate(
  state: CrateState,
  army: Pick<Army, 'x' | 'distance'>,
  armyWidth: number,
  armyDepth = armyWidth,
): boolean {
  return state.status === 'standing' && armyHits(army, armyWidth, crateRect(state.crate), armyDepth);
}

/** Number shown on the crate: remaining HP, rounded up so it reads 0 only when burst. */
export function crateLabel(state: CrateState): string {
  return String(Math.ceil(state.hp));
}

function assertPositiveInteger(n: number, name: string): void {
  if (!Number.isInteger(n) || n <= 0) {
    throw new RangeError(`${name} must be a positive integer, got ${n}`);
  }
}

function assertNonNegativeInteger(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`${name} must be a non-negative integer, got ${n}`);
  }
}
