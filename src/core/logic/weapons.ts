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
import { FORMATION_SPACING } from './formation.ts';
import { pickGateWay, type ShootingGateState } from './gate-pairs.ts';
import { hitShootingGate } from './gates.ts';
import { hitsToDestroy, hpLeft } from './hp.ts';
import { addTank, stepTank } from './tanks.ts';

export type WeaponId = 'pistol' | 'mp' | 'machineGun' | 'rocket';

/**
 * Every weapon. The army starts with the pistol or, once bought, the submachine
 * gun ("MP"). The other two come from weapon gates (#164, #171): the machine gun
 * first, the rocket launcher in harder levels.
 */
export const WEAPON_IDS: readonly WeaponId[] = ['pistol', 'mp', 'machineGun', 'rocket'];

export interface Weapon {
  readonly id: WeaponId;
  /** Display name. */
  readonly name: string;
  /** Short name in capitals for weapon gates and crates: big enough to read on a gate. */
  readonly label: string;
  /** Damage per hit. */
  readonly damage: number;
  /** Shots per second per soldier ("niedrig" / "hoch" in the GDD). */
  readonly fireRate: number;
  /** Forward distance from the army centre within which targets are hit. */
  readonly range: number;
  /**
   * Radius of the blast around the point of impact (rocket); 0: no blast. It
   * kills `blastEnemies` of the group it hits and hits every other crate,
   * group or boss within the radius as well.
   */
  readonly blastRadius: number;
}

/**
 * The weapon table. "niedrig" fire rate = 1 shot/s, "hoch" = 3 shots/s. Every
 * shot kills an enemy, so at twice these rates an army shot down hordes
 * several times its size and contact fights were all or nothing (#98).
 * Most weapons reach about 3 s of running in the runner mode.
 *
 * The submachine gun is a pistol with the machine gun's fire rate, and the
 * machine gun does twice its damage. The rocket launcher is the strong weapon
 * of the later levels: 20 damage per second to the machine gun's 6 on a single
 * target (crates, boss, thick shields), and its blast takes 5 enemies at once.
 *
 * `damage`, `fireRate` and `range` match the fields of `EncounterConfig`
 * (enemies.ts), so `{ ...WEAPONS[id], armyZ, contactDistance }` is a complete
 * encounter config for the weapons without a blast.
 */
export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  pistol: { id: 'pistol', name: 'Pistole', label: 'PISTOLE', damage: 1, fireRate: 1, range: 30, blastRadius: 0 },
  mp: { id: 'mp', name: 'MP', label: 'MP', damage: 1, fireRate: 3, range: 30, blastRadius: 0 },
  machineGun: { id: 'machineGun', name: 'Maschinengewehr', label: 'MG', damage: 2, fireRate: 3, range: 30, blastRadius: 0 },
  rocket: { id: 'rocket', name: 'Raketenwerfer', label: 'RAKETE', damage: 20, fireRate: 1, range: 30, blastRadius: 1 },
};

/** True for the id of a weapon in the table, e.g. to check level data or a URL switch. */
export function isWeaponId(id: unknown): id is WeaponId {
  return typeof id === 'string' && (WEAPON_IDS as readonly string[]).includes(id);
}

/** Every army starts a level with this weapon, unless the player has bought the submachine gun. */
export const STARTING_WEAPON: WeaponId = 'pistol';

/** GDD: damage per second = soldiers × weapon damage × fire rate, on a single target. */
export function damagePerSecond(soldiers: number, weapon: Weapon): number {
  return soldiers * weapon.damage * weapon.fireRate;
}

/**
 * Enemies one blast of `weapon` takes out of the group it hits: one per place
 * of the formation (`FORMATION_SPACING` apart) in the half circle of its
 * radius behind the front. Counted by places, not by how many enemies a drawn
 * figure of a big horde stands for, so a few rockets do not wipe out a horde
 * of thousands. 0 for a weapon without a blast.
 */
export function blastEnemies(weapon: Weapon): number {
  if (weapon.blastRadius <= 0) return 0;
  return Math.max(1, Math.round((Math.PI * weapon.blastRadius ** 2) / 2 / FORMATION_SPACING ** 2));
}

/** What upgrades from the shop (#36) or found on the way add to every weapon, in percent of the weapon's own value: 10 for +10 %. */
export interface WeaponBoost {
  readonly damage: number;
  readonly fireRate: number;
  readonly range: number;
}

export type BoostKind = keyof WeaponBoost;

export const NO_BOOST: WeaponBoost = { damage: 0, fireRate: 0, range: 0 };

/**
 * What an upgrade from a crate adds until the end of the level, in percent
 * (#27). Chosen so that all three help about as much. 25 % damage is the least
 * that saves a pistol or machine gun a hit on a shield (5 HP: 4 hits, not 5).
 */
export const CRATE_BOOSTS: Readonly<Record<BoostKind, number>> = { fireRate: 15, damage: 25, range: 20 };

export const BOOST_KINDS = Object.keys(CRATE_BOOSTS) as readonly BoostKind[];

export function isBoostKind(kind: unknown): kind is BoostKind {
  return typeof kind === 'string' && (BOOST_KINDS as readonly string[]).includes(kind);
}

/** What each stage above the first adds to a weapon, in percent of its table values (#164). */
export const STAGE_BONUS: WeaponBoost = { damage: 30, fireRate: 30, range: 0 };
export const MAX_STAGE = 3;

/** The army's weapon and the part of a shot not yet fired. */
export interface Armament {
  weapon: WeaponId;
  /** From 1 to `MAX_STAGE`. Belongs to the weapon in hand: whoever switches starts at 1 again. */
  stage: number;
  /** Holds for every weapon the army carries, also after a switch, and for its tanks. Grows with `addBoost`. */
  boost: WeaponBoost;
  /** Fractional shots carried over between steps, in [0, 1). */
  shotCarry: number;
}

export function createArmament(weapon: WeaponId = STARTING_WEAPON, boost: WeaponBoost = NO_BOOST, stage = 1): Armament {
  return { weapon, stage, boost, shotCarry: 0 };
}

/** `weapon` at `stage`, without the army's boost. */
export function stagedWeapon(weapon: WeaponId, stage: number): Weapon {
  const { damage, fireRate, range } = STAGE_BONUS;
  const more = stage - 1;
  return withBoost(WEAPONS[weapon], { damage: damage * more, fireRate: fireRate * more, range: range * more });
}

/** The weapon the army shoots with: the table's values, its stage and the boost on top. */
export function boostedWeapon({ weapon, stage, boost }: Armament): Weapon {
  return withBoost(stagedWeapon(weapon, stage), boost);
}

/** `weapon` with the boost on top. */
export function withBoost(weapon: Weapon, boost: WeaponBoost): Weapon {
  if (boost.damage === 0 && boost.fireRate === 0 && boost.range === 0) return weapon;
  return {
    ...weapon,
    damage: (weapon.damage * (100 + boost.damage)) / 100,
    fireRate: (weapon.fireRate * (100 + boost.fireRate)) / 100,
    range: (weapon.range * (100 + boost.range)) / 100,
  };
}

/**
 * Switches the weapon at runtime, to its first stage. Takes effect from the
 * next step; the carried fraction of a shot is kept.
 */
export function switchWeapon(armament: Armament, weapon: WeaponId): void {
  armament.weapon = weapon;
  armament.stage = 1;
}

/** One stage more for the weapon in hand, up to `MAX_STAGE`: what a weapon crate gives. Returns the stage. */
export function raiseStage(armament: Armament): number {
  armament.stage = Math.min(MAX_STAGE, armament.stage + 1);
  return armament.stage;
}

/** The weapon in hand, as far as it can be seen. */
export type CarriedWeapon = Pick<Armament, 'weapon' | 'stage'>;

/** "MG", from the second stage on with its number: "MG 2". */
export function carriedLabel({ weapon, stage }: CarriedWeapon): string {
  const { label } = WEAPONS[weapon];
  return stage > 1 ? `${label} ${stage}` : label;
}

/** The stage at which the army would carry `weapon` behind its gate. */
export function stageBehindGate({ weapon: own, stage }: CarriedWeapon, weapon: WeaponId): number {
  return weapon === own ? Math.min(MAX_STAGE, stage + 1) : 1;
}

/** Adds `more` to the boost until the end of the level. Percentages add up, also with those from the shop. */
export function addBoost(armament: Armament, more: WeaponBoost): void {
  const { damage, fireRate, range } = armament.boost;
  armament.boost = { damage: damage + more.damage, fireRate: fireRate + more.fireRate, range: range + more.range };
}

/**
 * The army goes through the gate of `weapon`: its own weapon gets a stage,
 * another one replaces it and starts at 1. Returns the stage.
 */
export function passWeaponGate(armament: Armament, weapon: WeaponId): number {
  if (weapon === armament.weapon) return raiseStage(armament);
  switchWeapon(armament, weapon);
  return armament.stage;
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
  /** Now, in seconds: where gliding gates are. Default 0. */
  time?: number;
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
  /** Hits on this target in this step (≥ 1): shots, and rockets whose blast reached it. Each raises a shooting gate by 1. */
  readonly shots: number;
  /** Total damage dealt: shots × weapon damage (means nothing to a shooting gate). */
  readonly damage: number;
  /** Enemies killed by these shots (enemy groups only, else 0). */
  readonly killed: number;
  /** True if these shots destroyed the target (crate burst, group wiped out, boss at 0) or raised a gate to its maximum. */
  readonly destroyed: boolean;
  /** Who shot; missing for the soldiers. */
  readonly by?: 'tank';
}

/** Order of the kinds on equal distance, times `RANK`, plus the index. */
const RANK = 1e6;
const KIND_RANK = { crate: 0, enemy: RANK, gate: 2 * RANK, boss: 3 * RANK } as const;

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
 * not reached it and the army (at `armyX`) is on its side of the pair, or in
 * front of a gliding gate right now. Otherwise the shots pass it and go to the
 * next target.
 */
export function selectTarget(field: Battlefield, armyDistance: number, range: number, armyX = 0): TargetRef | null {
  let nearest = Infinity;
  let best = Infinity;
  const consider = (z: number, rank: number): void => {
    const d = z - armyDistance;
    if (d < 0 || d > range) return;
    if (d < nearest || (d === nearest && rank < best)) {
      nearest = d;
      best = rank;
    }
  };
  const { crates, enemies, gates, boss } = field;
  for (let i = 0; i < crates.length; i++) {
    const c = crates[i]!;
    if (c.status === 'standing') consider(c.crate.z, KIND_RANK.crate + i);
  }
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    if (g.count > 0) consider(g.z, KIND_RANK.enemy + i);
  }
  if (gates) {
    for (let i = 0; i < gates.length; i++) {
      const { gate, pair, side } = gates[i]!;
      const ahead = pair.distance > armyDistance;
      if (ahead && gate.value < gate.max && pickGateWay(pair, armyX, field.time ?? 0) === side) consider(pair.distance, KIND_RANK.gate + i);
    }
  }
  if (boss && boss.hp > 0) consider(boss.z, KIND_RANK.boss);
  if (best === Infinity) return null;
  const index = best % RANK;
  switch (Math.floor(best / RANK)) {
    case 0:
      return { kind: 'crate', index };
    case 1:
      return { kind: 'enemy', index };
    case 2:
      return { kind: 'gate', index };
    default:
      return { kind: 'boss' };
  }
}

/** What shooting needs to know about the army. */
export type ShootingArmy = Pick<Army, 'count' | 'distance'> & Partial<Pick<Army, 'x' | 'tanks'>>;

/**
 * Advances the soldiers' auto-shooting by `dt` seconds (tanks: `stepTankShooting`).
 *
 * Damage per second is soldiers × damage × fire rate: each step adds
 * `soldiers · fireRate · dt` shots to the carry, whole shots are fired,
 * each dealing the weapon's damage. With a fixed `dt` the result is fully
 * deterministic. Shots only build up while a target is in range. The work
 * per step depends on the number of targets, not on soldiers or shots.
 *
 * Shots go to the selected target (see `selectTarget`). Shots beyond what
 * destroys it spill over to the next target in range in the same step; if
 * none is left they are lost. A crate that bursts applies its content right
 * away: a soldier bonus raises `army.count`, a tank joins, a weapon stage or an upgrade goes to
 * `armament` (`raiseStage`, `addBoost`; all count from the next step; this step's shots were already fired).
 *
 * A rocket kills `blastEnemies` of a group; its blast hits every other crate,
 * group and the boss within `blastRadius` of the target as well. A shooting
 * gate counts a rocket as 1 hit; blasts do not raise gates.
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
  const weapon = boostedWeapon(armament);
  const events: HitEvent[] = [];
  if (army.count <= 0 || dt === 0 || !selectTarget(field, army.distance, weapon.range, army.x)) return events;

  armament.shotCarry += army.count * weapon.fireRate * dt;
  // The epsilon keeps sums like 60 × (1/3) from losing a shot to rounding.
  const shots = Math.floor(armament.shotCarry + 1e-9);
  armament.shotCarry = Math.max(0, armament.shotCarry - shots);
  fireShots(shots, weapon, armament, army, field, events);
  return events;
}

/** Advances the tanks' shooting by `dt` seconds: at the same targets as the soldiers, with shells worth many shots. Adds its hits to `events`. */
export function stepTankShooting(armament: Armament, army: ShootingArmy, field: Battlefield, dt: number, events: HitEvent[]): void {
  const { tanks } = army;
  if (!tanks || tanks.length === 0 || army.count <= 0 || dt === 0) return;
  const weapon = boostedWeapon(armament);
  const n = tanks.length; // a crate that bursts may add one
  for (let i = 0; i < n; i++) {
    const aimed = selectTarget(field, army.distance, weapon.range, army.x) !== null;
    const shots = stepTank(tanks[i]!, army.count, weapon, dt, aimed);
    const first = events.length;
    fireShots(shots, weapon, armament, army, field, events);
    for (let e = first; e < events.length; e++) events[e] = { ...events[e]!, by: 'tank' };
  }
}

/** Fires `shots` shots at one target after the other, as long as one is in range. Adds a hit event per target to `events`. */
export function fireShots(shots: number, weapon: Weapon, armament: Armament, army: ShootingArmy, field: Battlefield, events: HitEvent[]): void {
  while (shots > 0) {
    const target = selectTarget(field, army.distance, weapon.range, army.x);
    if (!target) return;
    shots -= fireAt(target, shots, weapon, armament, army, field, events);
  }
}

/**
 * Fires up to `shots` shots at one target and adds the hit events (also of a
 * blast) to `events`. Uses only as many shots as it takes to destroy the
 * target and returns that number.
 */
function fireAt(
  target: TargetRef,
  shots: number,
  weapon: Weapon,
  armament: Armament,
  army: ShootingArmy,
  field: Battlefield,
  events: HitEvent[],
): number {
  const { damage } = weapon;
  let used: number;
  let z: number;
  switch (target.kind) {
    case 'crate': {
      const { crate, hp } = field.crates[target.index]!;
      used = Math.min(shots, hitsToDestroy(hp, damage));
      z = crate.z;
      const burst = damageCrate(target.index, used * damage, armament, army, field);
      events.push(hit(target, z, crate.x, used, damage, 0, burst));
      break;
    }
    case 'enemy': {
      const group = field.enemies[target.index]!;
      // A rocket kills several (enemies have less HP than its damage), any other shot one.
      const perShot = Math.max(1, blastEnemies(weapon));
      const wipe = shotsToWipeOut(group, damage);
      used = Math.min(shots, Math.ceil(wipe / perShot));
      z = group.z;
      const killed = applyHits(group, Math.min(used * perShot, wipe), damage);
      events.push(hit(target, z, group.x, used, damage, killed, group.count === 0));
      break;
    }
    case 'gate': {
      const state = field.gates![target.index]!;
      const { value, max } = state.gate;
      used = Math.min(shots, max - value);
      z = state.pair.distance;
      state.gate = hitShootingGate(state.gate, used);
      events.push(hit(target, z, army.x ?? 0, used, damage, 0, state.gate.value === max));
      break;
    }
    case 'boss': {
      const boss = field.boss!;
      used = Math.min(shots, hitsToDestroy(boss.hp, damage));
      z = boss.z;
      boss.hp = hpLeft(boss.hp, used * damage);
      events.push(hit(target, z, boss.x, used, damage, 0, boss.hp === 0));
      break;
    }
  }
  if (weapon.blastRadius > 0 && used > 0) blast(target, z, used, weapon, armament, army, field, events);
  return used;
}

/** The blasts of `rockets` rockets at forward position `z` reach every other target within the radius. */
function blast(
  except: TargetRef,
  z: number,
  rockets: number,
  weapon: Weapon,
  armament: Armament,
  army: ShootingArmy,
  field: Battlefield,
  events: HitEvent[],
): void {
  const { damage, blastRadius } = weapon;
  const near = (at: number) => Math.abs(at - z) <= blastRadius;
  const { crates, enemies, boss } = field;
  for (let i = 0; i < crates.length; i++) {
    const { crate, status } = crates[i]!;
    if (status !== 'standing' || (except.kind === 'crate' && except.index === i) || !near(crate.z)) continue;
    const burst = damageCrate(i, rockets * damage, armament, army, field);
    events.push(hit({ kind: 'crate', index: i }, crate.z, crate.x, rockets, damage, 0, burst));
  }
  const perRocket = blastEnemies(weapon);
  for (let i = 0; i < enemies.length; i++) {
    const group = enemies[i]!;
    if (group.count === 0 || (except.kind === 'enemy' && except.index === i) || !near(group.z)) continue;
    const killed = applyHits(group, Math.min(rockets * perRocket, shotsToWipeOut(group, damage)), damage);
    events.push(hit({ kind: 'enemy', index: i }, group.z, group.x, rockets, damage, killed, group.count === 0));
  }
  if (boss && boss.hp > 0 && except.kind !== 'boss' && near(boss.z)) {
    boss.hp = hpLeft(boss.hp, rockets * damage);
    events.push(hit({ kind: 'boss' }, boss.z, boss.x, rockets, damage, 0, boss.hp === 0));
  }
}

/** Deals `damage` to crate `index`; if it bursts, its content goes to the army. Returns whether it burst. */
function damageCrate(index: number, damage: number, armament: Armament, army: ShootingArmy, field: Battlefield): boolean {
  const result = hitCrate(field.crates[index]!, damage, { count: army.count });
  field.crates[index] = result.state;
  if (result.burst) {
    army.count = result.army.count;
    const { content } = result.state.crate;
    if (content.kind === 'tank' && army.tanks) addTank(army.tanks);
    if (content.kind === 'weapon') field.crates[index] = { ...result.state, stage: raiseStage(armament) };
    if (content.kind === 'boost') {
      const boost = { ...NO_BOOST, [content.boost]: CRATE_BOOSTS[content.boost] };
      addBoost(armament, boost);
      field.crates[index] = { ...result.state, boost };
    }
  }
  return result.burst;
}

/** Shots needed to kill every enemy in the group (damage does not spill between enemies). */
export function shotsToWipeOut(group: EnemyGroup, damage: number): number {
  if (group.count === 0) return 0;
  const front = Math.max(1, hitsToDestroy(group.hp - group.frontDamage, damage));
  return front + (group.count - 1) * hitsToDestroy(group.hp, damage);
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
