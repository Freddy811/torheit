/**
 * Enemy groups (GDD "Mechaniken > Gegnerhorden").
 *
 * A group walks towards the army, loses one enemy per hit on the way and,
 * on contact, trades soldiers 1:1 with the army. Pure logic: no DOM, no
 * Three.js. Like the army, a group is just a number plus a position.
 *
 * Coordinates: z grows in the army's running direction, so an enemy group
 * moving towards the army decreases its z. A group may be of a type (#45):
 * runners are only faster, archers shoot (`stepArchers`). Weapons are not defined here:
 * damage, fire rate and range are passed in by the caller, usually as
 * `{ ...WEAPONS[armament.weapon], armyZ, contactDistance }` (weapons.ts).
 */

import { armyDepth, armyWidth } from './army.ts';
import { hitsToDestroy } from './hp.ts';

/** HP of a standard enemy: one hit kills it. */
export const STANDARD_ENEMY_HP = 1;

/**
 * HP of an enemy with a shield (#117): five hits of a pistol or machine gun.
 * So few of them fall on the way that what they cost hardly depends on the
 * army's size. Enemies of 1 HP that storm turn a small lack of soldiers into
 * a big one: every soldier missing also misses all the shots they would have fired.
 */
export const SHIELD_ENEMY_HP = 5;

/** How thick a shield looks (#164): 0 without one, 1 for a plain one, 2 for one that asks for rockets. */
export function shieldTier(hp: number): 0 | 1 | 2 {
  if (hp <= STANDARD_ENEMY_HP) return 0;
  return hp < 50 ? 1 : 2;
}

/**
 * Enemies with rules of their own (#45); a group without a type walks or
 * storms as its data say. Shields are no type but HP (`SHIELD_ENEMY_HP`).
 */
export type EnemyType = 'runner' | 'archer';
export const ENEMY_TYPES: readonly EnemyType[] = ['runner', 'archer'];

export function isEnemyType(type: unknown): type is EnemyType {
  return typeof type === 'string' && (ENEMY_TYPES as readonly string[]).includes(type);
}

/**
 * Walking speed of a type unless its data say otherwise. Runners are much
 * faster than the hordes that storm (22 to 28), so far fewer fall on the way.
 * Archers stand and shoot.
 */
export const TYPE_SPEED: Readonly<Record<EnemyType, number>> = { runner: 40, archer: 0 };

/**
 * Archers shoot at an army this close (centre to centre): as far as every
 * weapon reaches without upgrades (#182). They have aimed by then, so the first
 * volley flies the moment the army is in range. If they only started to aim
 * there, archers of 1 HP would fall before a single arrow. This way one volley
 * comes whatever the army carries, and only more range saves it from that.
 */
export const ARCHER_RANGE = 30;
/** Seconds archers take to aim, before the first volley and between two. */
export const ARCHER_RELOAD = 0.7;
/**
 * They start to aim at an army this close and then hold their bows drawn until
 * it is in range. Far enough that an army running at up to 14 units/s finds them ready.
 */
export const ARCHER_AIM_RANGE = 40;
/** Seconds their arrows fly: shorter than `ARCHER_RELOAD`, so there is never more than one volley in the air. */
export const ARROW_FLIGHT = 0.6;
/**
 * Every arrow takes a soldier, but a volley never more than this share of the
 * army: the same archers that sting a big army must not wipe out a small one.
 */
export const VOLLEY_SHARE = 0.04;

/** Soldiers a volley of `arrows` takes from an army of `army`: at least one, but never the last one. */
export function volleyLosses(arrows: number, army: number): number {
  assertCount(arrows, 'arrows');
  assertCount(army, 'army');
  return Math.max(0, Math.min(arrows, army - 1, Math.max(1, Math.round(army * VOLLEY_SHARE))));
}

/**
 * A group is never wider than this to each side of its centre, so a horde of
 * hundreds stays on the bridge and grows longer instead (like the army's).
 */
export const GROUP_MAX_HALF_WIDTH = 2.2;

/**
 * A group takes up the room of at most this many figures (and draws no more,
 * see `groupFigures`). The same as the army's `MAX_FIGURES`.
 */
export const GROUP_MAX_FIGURES = 300;

/** A big horde keeps all its figures until this share of it is left (#122): new ones come running from behind. */
const FULL_SHARE = 0.5;
/** Between 0 and 1: from there on it loses figures all the way, and its last hundreds still look like a crowd. */
const THINNING = 0.5;

/**
 * Figures drawn for a group with `count` of its `start` enemies left (#111).
 * Up to `GROUP_MAX_FIGURES` at the start, every enemy has its figure. A bigger
 * horde stays at the maximum down to `FULL_SHARE` of its start (#122) and then
 * shrinks with its number all the way, so it looks smaller than one that
 * started with what is left of it. Looks only: the logic's shape is
 * `groupHalfLength`, and the view keeps its front.
 */
export function groupFigures(count: number, start: number): number {
  if (start <= GROUP_MAX_FIGURES) return Math.min(count, GROUP_MAX_FIGURES);
  const figures = Math.ceil(GROUP_MAX_FIGURES * Math.pow(count / (start * FULL_SHARE), THINNING));
  return Math.min(count, GROUP_MAX_FIGURES, figures);
}

/**
 * Distance from a group's centre to its front row, for logic and view alike:
 * half the length of the drawn formation (`spacing` apart, never wider than
 * `GROUP_MAX_HALF_WIDTH`).
 */
export function groupHalfLength(count: number, spacing: number): number {
  return armyDepth(Math.min(count, GROUP_MAX_FIGURES), spacing, GROUP_MAX_HALF_WIDTH) / 2;
}

/**
 * How far a group that starts with `count` enemies reaches to each side of
 * its centre at most, also while it shrinks (a horde of 300 packs tighter and
 * is a little narrower than one of 100).
 */
export function groupReachX(count: number, spacing: number): number {
  let reach = 0;
  for (let n = Math.min(count, GROUP_MAX_FIGURES); n > 0; n--) {
    reach = Math.max(reach, armyWidth(n, spacing, GROUP_MAX_HALF_WIDTH) / 2);
  }
  return reach;
}

export interface EnemyGroup {
  /** Enemies still alive. Shown above the group. Non-negative integer. */
  count: number;
  /** Forward position on the track. */
  z: number;
  /** Lateral position on the track. */
  x: number;
  /** Walking speed towards the army in units/s (z decreases by speed·dt). */
  speed: number;
  /** The group stands still until its centre is this close to the army's (`isWaiting`). */
  wake: number;
  /** HP of each enemy in the group. */
  hp: number;
  /** Damage already dealt to the front enemy, always < hp. */
  frontDamage: number;
  readonly type?: EnemyType;
  /** Archers: seconds until they have aimed: `ARCHER_RELOAD` until the army is close enough to aim at, 0 while they wait for it to come in range. */
  reload: number;
  /** Archers: arrows in the air, and seconds until they land. */
  arrows: number;
  flight: number;
}

export interface EnemyGroupInit {
  count: number;
  z: number;
  x?: number;
  speed: number;
  /** Default: the group walks from the start. */
  wake?: number;
  hp?: number;
  type?: EnemyType;
}

export function createEnemyGroup(init: EnemyGroupInit): EnemyGroup {
  assertCount(init.count, 'count');
  const hp = init.hp ?? STANDARD_ENEMY_HP;
  if (!(hp > 0)) throw new RangeError(`hp must be positive, got ${hp}`);
  if (!(init.speed >= 0)) throw new RangeError(`speed must be non-negative, got ${init.speed}`);
  const wake = init.wake ?? Infinity;
  if (!(wake > 0)) throw new RangeError(`wake must be positive, got ${wake}`);
  return {
    count: init.count,
    z: init.z,
    x: init.x ?? 0,
    speed: init.speed,
    wake,
    hp,
    frontDamage: 0,
    ...(init.type ? { type: init.type } : {}),
    reload: ARCHER_RELOAD,
    arrows: 0,
    flight: 0,
  };
}

/** True while the group still stands at its place, waiting for the army to come closer (#110). */
export function isWaiting(group: EnemyGroup, armyZ: number): boolean {
  return group.z - armyZ > group.wake;
}

/** Moves the group towards the army by dt seconds. */
export function moveEnemyGroup(group: EnemyGroup, dt: number): void {
  if (group.count > 0) group.z -= group.speed * dt;
}

/**
 * Applies `hits` hits of `damage` each to the group, front enemy first.
 * Damage does not spill over: one hit damages one enemy at most.
 * Returns the number of enemies killed.
 */
export function applyHits(group: EnemyGroup, hits: number, damage = 1): number {
  assertCount(hits, 'hits');
  if (!(damage > 0)) throw new RangeError(`damage must be positive, got ${damage}`);
  if (hits === 0 || group.count === 0) return 0;

  const hitsPerKill = hitsToDestroy(group.hp, damage);
  const hitsForFront = Math.max(1, hitsToDestroy(group.hp - group.frontDamage, damage));

  if (hits < hitsForFront) {
    group.frontDamage += hits * damage;
    return 0;
  }

  const rest = hits - hitsForFront;
  const killed = Math.min(group.count, 1 + Math.floor(rest / hitsPerKill));
  group.count -= killed;
  group.frontDamage = group.count === 0 ? 0 : (rest % hitsPerKill) * damage;
  return killed;
}

/**
 * After `lost` enemies of a group fell: it gets shorter, but those behind move
 * up, so its front row stays where it was and keeps coming.
 */
export function closeRanks(group: EnemyGroup, lost: number, spacing: number): void {
  if (group.count === 0 || lost === 0) return;
  group.z -= groupHalfLength(group.count + lost, spacing) - groupHalfLength(group.count, spacing);
}

/**
 * Advances the shooting of a group of archers by `dt` seconds, with an army to
 * shoot at `gap` away (centre to centre; `Infinity`: none). They aim from
 * `ARCHER_AIM_RANGE` on; from `ARCHER_RANGE` on all who are still alive shoot once
 * every `ARCHER_RELOAD`. Shot arrows land, whatever happens to the archers.
 * Returns the arrows that were `shot` and that `landed` in this step; what
 * those take is up to `volleyLosses`.
 */
export function stepArchers(group: EnemyGroup, gap: number, dt: number): { shot: number; landed: number } {
  let landed = 0;
  // The epsilon keeps rounding from moving a volley to the next step.
  if (group.arrows > 0) {
    group.flight -= dt;
    if (group.flight <= 1e-9) {
      landed = group.arrows;
      group.arrows = 0;
      group.flight = 0;
    }
  }
  if (group.type !== 'archer' || gap > ARCHER_AIM_RANGE || group.count === 0) return { shot: 0, landed };
  group.reload -= dt;
  if (group.reload > 1e-9) return { shot: 0, landed };
  if (gap > ARCHER_RANGE) {
    group.reload = 0;
    return { shot: 0, landed };
  }
  group.reload += ARCHER_RELOAD;
  group.arrows = group.count;
  group.flight = ARROW_FLIGHT;
  return { shot: group.count, landed };
}

/** True once the group has reached the army (and still has enemies). */
export function isInContact(group: EnemyGroup, armyZ: number, contactDistance: number): boolean {
  return group.count > 0 && group.z - armyZ <= contactDistance;
}

export interface ContactResult {
  /** Army size after the fight. */
  army: number;
  /** Enemies left after the fight. */
  enemies: number;
  /** Soldiers lost, equal to enemies lost: min(army, enemies). */
  lost: number;
}

/** 1:1 fight on contact: both sides lose min(army, enemies). */
export function resolveContact(army: number, enemies: number): ContactResult {
  assertCount(army, 'army');
  assertCount(enemies, 'enemies');
  const lost = Math.min(army, enemies);
  return { army: army - lost, enemies: enemies - lost, lost };
}

/** The level is lost as soon as the army drops to 0. */
export function isDefeated(army: number): boolean {
  return army <= 0;
}

/**
 * One running encounter between an army size and a single enemy group: a
 * stand-alone helper for tests and balancing. A mode runs its groups itself,
 * with `Army.count` as the only army size.
 */
export interface Encounter {
  army: number;
  group: EnemyGroup;
  /** Fractional shots carried over between steps. */
  shotCarry: number;
  /** Set once the contact fight has happened. */
  resolved: boolean;
}

export interface EncounterConfig {
  /** Forward position of the army centre this frame: `Army.distance` (army.ts). */
  armyZ: number;
  /** Damage per shot of the current weapon. */
  damage: number;
  /** Shots per second per soldier of the current weapon. */
  fireRate: number;
  /** The army only hits groups closer than this. */
  range: number;
  /** Distance at which the groups clash. */
  contactDistance: number;
}

export function createEncounter(army: number, group: EnemyGroup): Encounter {
  assertCount(army, 'army');
  return { army, group, shotCarry: 0, resolved: false };
}

/**
 * Advances the encounter by dt seconds: the group walks, the army shoots
 * at it while it is in range, and on contact both sides fall 1:1.
 */
export function stepEncounter(enc: Encounter, dt: number, config: EncounterConfig): void {
  if (enc.resolved) return;
  const { group } = enc;

  moveEnemyGroup(group, dt);

  const distance = group.z - config.armyZ;
  if (group.count > 0 && distance <= config.range && enc.army > 0) {
    enc.shotCarry += enc.army * config.fireRate * dt;
    const shots = Math.floor(enc.shotCarry);
    enc.shotCarry -= shots;
    applyHits(group, shots, config.damage);
  }

  if (group.count === 0) {
    enc.resolved = true;
    return;
  }

  if (isInContact(group, config.armyZ, config.contactDistance)) {
    const result = resolveContact(enc.army, group.count);
    enc.army = result.army;
    group.count = result.enemies;
    group.frontDamage = 0;
    enc.resolved = true;
  }
}

function assertCount(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`${name} must be a non-negative integer, got ${n}`);
  }
}
