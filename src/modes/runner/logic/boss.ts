/**
 * The boss finale (GDD "Finale und Bosse", "Core Loop und Level-Ablauf").
 *
 * The track ends in front of a boss with a large HP number. Once the army
 * reaches the finale zone it stops and attacks on its own: damage per second
 * = soldiers × weapon damage × fire rate. The boss strikes back at fixed
 * intervals and wipes out part of the army. Boss HP 0 is a victory, army 0 a
 * defeat.
 *
 * Pure logic: no DOM, no Three.js. Coordinates as in `army.ts`.
 *
 * Use from the game flow (#19):
 *
 * ```ts
 * // on the track's `finale` event:
 * const finale = startFinale(run, armament, level.boss);
 * // every frame instead of updateTrackRun / stepShooting:
 * for (const e of stepFinale(finale, dt)) {
 *   if (e.type === 'victory') showResult(e.survivors); // stars / coins
 *   if (e.type === 'defeat') showGameOver();
 * }
 * ```
 */

import type { Army } from '../../../core/logic/army.ts';
import { haltTrackRun, trackLength, type TrackRun } from './track.ts';
import { hitsToDestroy, hpLeft } from '../../../core/logic/hp.ts';
import { stepTank } from '../../../core/logic/tanks.ts';
import { boostedWeapon, type Armament, type HitEvent, type HpTarget } from '../../../core/logic/weapons.ts';

/**
 * How much of the army one boss strike wipes out.
 * - `fraction`: that share of the soldiers alive, rounded up, so every strike
 *   with a share above 0 kills at least one soldier. `atLeast`: never fewer
 *   than that many (or all that are left), so that weak strikes do not wear
 *   down a hopeless little army for minutes (#146).
 * - `fixed`: that many soldiers (or all that are left).
 */
export type BossStrike =
  | { readonly kind: 'fraction'; readonly fraction: number; readonly atLeast?: number }
  | { readonly kind: 'fixed'; readonly amount: number };

/** Level data for a boss. */
export interface BossConfig {
  /** Starting HP (> 0). */
  readonly hp: number;
  /** Seconds between strikes (> 0); the first strike comes one interval after the fight starts. */
  readonly strikeInterval: number;
  readonly strike: BossStrike;
}

/** A balancing starting point, not a fixed number. */
export const DEFAULT_BOSS: BossConfig = {
  hp: 500,
  strikeInterval: 2,
  strike: { kind: 'fraction', fraction: 0.2 },
};

/**
 * A boss lasts at least this many seconds, however strong the army is, so that
 * he gets to strike (#175): he loses his HP no faster than evenly over this
 * time. Damage beyond that counts later instead of being lost, so a fight that
 * takes longer anyway ends as it would without this rule.
 */
export const BOSS_LASTS = 3;

/**
 * Runtime state of a boss. It is an `HpTarget`, so it also fits
 * `Battlefield.boss` (weapons.ts) if it should be shot at during the approach.
 */
export interface Boss extends HpTarget {
  readonly config: BossConfig;
  /** Starting HP, for an HP bar. */
  readonly maxHp: number;
}

/** Throws if the config has non-positive HP or interval or an invalid strike. */
export function validateBossConfig(config: BossConfig): void {
  if (!(config.hp > 0) || !Number.isFinite(config.hp)) {
    throw new RangeError(`boss hp must be positive and finite, got ${config.hp}`);
  }
  if (!(config.strikeInterval > 0) || !Number.isFinite(config.strikeInterval)) {
    throw new RangeError(`strike interval must be positive and finite, got ${config.strikeInterval}`);
  }
  const { strike } = config;
  if (strike.kind === 'fraction' && !(strike.fraction >= 0 && strike.fraction <= 1)) {
    throw new RangeError(`strike fraction must be in [0, 1], got ${strike.fraction}`);
  }
  if (strike.kind === 'fraction' && strike.atLeast !== undefined && !(Number.isInteger(strike.atLeast) && strike.atLeast >= 0)) {
    throw new RangeError(`least strike amount must be a non-negative integer, got ${strike.atLeast}`);
  }
  if (strike.kind === 'fixed' && !(Number.isInteger(strike.amount) && strike.amount >= 0)) {
    throw new RangeError(`strike amount must be a non-negative integer, got ${strike.amount}`);
  }
}

/** Creates a boss with full HP standing at forward position `z`. */
export function createBoss(config: BossConfig, z: number, x = 0): Boss {
  validateBossConfig(config);
  return { config, maxHp: config.hp, hp: config.hp, z, x };
}

/** Soldiers one strike kills from an army of `count` (never more than `count`). */
export function strikeLosses(strike: BossStrike, count: number): number {
  if (count <= 0) return 0;
  if (strike.kind === 'fixed') return Math.min(count, strike.amount);
  if (strike.fraction <= 0) return 0;
  // The epsilon keeps 10 × 0.3 = 3.0000000000000004 from becoming 4.
  return Math.min(count, Math.max(1, strike.atLeast ?? 0, Math.ceil(count * strike.fraction - 1e-9)));
}

export type FinaleStatus = 'fighting' | 'victory' | 'defeat';

/** The army's shots in one step, as a weapons.ts hit event on the boss (for tracers / sound). */
export interface FinaleHitEvent {
  readonly type: 'hit';
  readonly hit: HitEvent;
  /** Boss HP after these shots. */
  readonly bossHp: number;
}

/** The boss struck and wiped out `killed` soldiers. */
export interface BossStrikeEvent {
  readonly type: 'strike';
  readonly killed: number;
  /** Soldiers left after the strike. */
  readonly remaining: number;
}

/** Boss HP reached 0. Reported once; the fight is over. */
export interface VictoryEvent {
  readonly type: 'victory';
  /** Soldiers left: the rest army for stars, coins and the bonus stairs. */
  readonly survivors: number;
  /** Soldiers at the start of the fight. */
  readonly startCount: number;
  /** Seconds the fight took. */
  readonly elapsed: number;
}

/** The army reached 0. Reported once; the fight is over. */
export interface DefeatEvent {
  readonly type: 'defeat';
  /** Boss HP left, e.g. "Boss had 120 HP left". */
  readonly bossHp: number;
  readonly elapsed: number;
}

export type FinaleEvent = FinaleHitEvent | BossStrikeEvent | VictoryEvent | DefeatEvent;
export type FinaleResult = VictoryEvent | DefeatEvent;

/** State of one boss fight. `army`, `armament` and `boss` are mutated by `stepFinale`. */
export interface Finale {
  readonly army: Army;
  readonly armament: Armament;
  readonly boss: Boss;
  readonly startCount: number;
  status: FinaleStatus;
  /** Seconds since the fight started. */
  elapsed: number;
  /** Damage done so far, also what the boss has not lost HP for yet (`BOSS_LASTS`). */
  dealt: number;
  /** Seconds until the boss strikes next. */
  nextStrikeIn: number;
  /** The victory or defeat event once the fight is over, else null. */
  result: FinaleResult | null;
}

/**
 * Starts a fight between `army` and `boss`. The army does not move; its
 * count and the armament's carried shot fraction are taken over (the carry
 * is reset to 0 so the fight is deterministic). Nothing happens until the
 * first `stepFinale`.
 */
export function createFinale(army: Army, armament: Armament, boss: Boss): Finale {
  armament.shotCarry = 0;
  return {
    army,
    armament,
    boss,
    startCount: army.count,
    status: 'fighting',
    elapsed: 0,
    dealt: boss.maxHp - boss.hp,
    nextStrikeIn: boss.config.strikeInterval,
    result: null,
  };
}

/**
 * Starts the finale of a track run, to call on its `finale` event: halts the
 * forward run (the army stops where it stands, at the start of the finale
 * zone) and places the boss at the end of the finale zone, at x = 0.
 */
export function startFinale(run: TrackRun, armament: Armament, config: BossConfig): Finale {
  const boss = createBoss(config, trackLength(run.track));
  haltTrackRun(run);
  return createFinale(run.army, armament, boss);
}

/**
 * Advances the fight by `dt` seconds and returns what happened, in order.
 *
 * The army shoots the boss with soldiers × fire rate shots per second, each
 * dealing the weapon's damage (shots carry over between steps like in
 * `stepShooting`, so the GDD formula holds exactly over time; the boss is
 * always in reach), and its tanks shoot along. The boss lasts at least
 * `BOSS_LASTS` seconds and strikes every `strikeInterval` seconds. A long
 * step is split at each strike, so the result does not depend on the frame
 * rate beyond whole shots.
 *
 * Close cases: the army's shots up to a strike's moment land before that
 * strike, so a boss that falls at the very moment it would strike loses.
 * A boss at 0 HP or an army of 0 ends the fight on the next step, even with
 * dt = 0; a boss at 0 HP wins over an empty army. After the fight is over
 * the step returns [] and changes nothing.
 */
export function stepFinale(finale: Finale, dt: number): FinaleEvent[] {
  if (!(dt >= 0)) throw new RangeError(`dt must be non-negative, got ${dt}`);
  if (finale.status !== 'fighting') return [];

  const events: FinaleEvent[] = [];
  let left = dt;
  for (;;) {
    const end = checkEnd(finale);
    if (end) {
      events.push(end);
      return events;
    }
    if (left <= 0) return events;

    const segment = Math.min(left, finale.nextStrikeIn);
    left -= segment;
    finale.elapsed += segment;
    const hit = fire(finale, segment);
    if (hit) events.push(hit);
    fireTanks(finale, segment, events);
    finale.nextStrikeIn -= segment;

    if (finale.boss.hp > 0 && finale.nextStrikeIn <= 1e-9) {
      const killed = strikeLosses(finale.boss.config.strike, finale.army.count);
      finale.army.count -= killed;
      finale.nextStrikeIn += finale.boss.config.strikeInterval;
      events.push({ type: 'strike', killed, remaining: finale.army.count });
    }
    if (left <= 1e-12) left = 0;
  }
}

function checkEnd(finale: Finale): FinaleResult | null {
  let result: FinaleResult | null = null;
  if (finale.boss.hp <= 0) {
    result = {
      type: 'victory',
      survivors: finale.army.count,
      startCount: finale.startCount,
      elapsed: finale.elapsed,
    };
  } else if (finale.army.count <= 0) {
    result = { type: 'defeat', bossHp: finale.boss.hp, elapsed: finale.elapsed };
  }
  if (result) {
    finale.status = result.type;
    finale.result = result;
  }
  return result;
}

/** The soldiers' shots during `seconds`; shots beyond what kills the boss are lost. */
function fire(finale: Finale, seconds: number): FinaleHitEvent | null {
  const { army, armament } = finale;
  const weapon = boostedWeapon(armament);
  if (army.count <= 0 || seconds <= 0) return null;

  armament.shotCarry += army.count * weapon.fireRate * seconds;
  // The epsilon keeps sums like 60 × (1/3) from losing a shot to rounding.
  const shots = Math.floor(armament.shotCarry + 1e-9);
  armament.shotCarry = Math.max(0, armament.shotCarry - shots);
  if (shots === 0) return null;

  return hitBoss(finale, shots, weapon.damage);
}

/** The tanks' shots during `seconds`. */
function fireTanks(finale: Finale, seconds: number, events: FinaleEvent[]): void {
  const { army, armament, boss } = finale;
  if (seconds <= 0 || army.tanks.length === 0) return;
  const weapon = boostedWeapon(armament);
  for (const tank of army.tanks) {
    const shots = stepTank(tank, army.count, weapon, seconds, boss.hp > 0);
    if (shots > 0) events.push(hitBoss(finale, shots, weapon.damage, 'tank'));
  }
}

function hitBoss(finale: Finale, shots: number, damage: number, by?: HitEvent['by']): FinaleHitEvent {
  const { boss } = finale;
  const before = boss.hp;
  finale.dealt += shots * damage;
  // What he still has at this moment, however hard he was hit.
  const kept = Math.ceil(boss.maxHp * Math.max(0, 1 - finale.elapsed / BOSS_LASTS) - 1e-9);
  boss.hp = Math.min(before, Math.max(kept, hpLeft(boss.maxHp, finale.dealt)));
  const used = boss.hp === 0 ? Math.min(shots, hitsToDestroy(before, damage)) : shots;
  const hit: HitEvent = {
    target: { kind: 'boss' },
    z: boss.z,
    x: boss.x,
    shots: used,
    damage: before - boss.hp,
    killed: 0,
    destroyed: boss.hp === 0,
    ...(by ? { by } : {}),
  };
  return { type: 'hit', hit, bossHp: boss.hp };
}
