/**
 * One level being played: the shared state of everything on the track
 * (GDD "Core Loop und Level-Ablauf", "Mechaniken").
 *
 * The army runs (track.ts), passes gates (gate-pairs.ts), shoots at crates,
 * enemy groups and the finale target with the same weapon (weapons.ts),
 * fights groups that reach it (enemies.ts), bounces off crates it runs into
 * (crates.ts) and ends in the boss fight (boss.ts): on entering the finale
 * zone the army stops and fights the boss until one side is at 0.
 *
 * The army size has ONE home: `level.army.count` (= `run.army.count`). Gates,
 * shots, crate content, contact fights, crate bounces and the boss's strikes
 * all change that number in place.
 *
 * Pure logic: no DOM, no Three.js. `stepLevel` reports what happened in the
 * step through reused arrays on the level (`gateEvents`, `contacts`, …), so
 * the renderer can show it; they are valid until the next step.
 */

import { armyDepth, armyWidth, createArmy, type Army } from '../../../core/logic/army.ts';
import { contactCrate, createCrateState, touchesCrate } from '../../../core/logic/crates.ts';
import {
  closeRanks,
  createEnemyGroup,
  groupHalfLength,
  groupReachX,
  isInContact,
  isWaiting,
  moveEnemyGroup,
  resolveContact,
} from '../../../core/logic/enemies.ts';
import { createBoss, createFinale, stepFinale, type Boss, type BossConfig, type Finale } from './boss.ts';
import { createGateRun, updateGatePairs, type GateEvent, type GatePair, type GateRunState } from '../../../core/logic/gate-pairs.ts';
import type { Outcome } from '../../../app/logic/game-flow.ts';
import {
  createTrackRun,
  lateralLimit,
  steerArmy,
  trackCrates,
  trackEnemies,
  trackGatePairs,
  trackLength,
  haltTrackRun,
  updateTrackRun,
  type Track,
  type TrackEvent,
  type TrackRun,
} from './track.ts';
import {
  WEAPONS,
  createArmament,
  stepShooting,
  type Armament,
  type Battlefield,
  type HitEvent,
  type WeaponId,
} from '../../../core/logic/weapons.ts';

export interface LevelRunConfig {
  /** Forward speed in track units per second. */
  readonly speed: number;
  /** Kept free between the army centre and the track edge (see `lateralLimit`). */
  readonly margin: number;
  /** Distance between neighbouring soldiers (formation). */
  readonly spacing: number;
  /** The army formation is never wider than this to each side. */
  readonly maxHalfWidth: number;
  /** Lateral speed (units/s) at which an enemy group in range closes in on the army. */
  readonly enemyHoming: number;
}

/**
 * `stepLevel` splits a frame into parts no longer than this (seconds). A big
 * army fires a few percent of its size per frame, so whole frames would make
 * a fight end differently at 60 Hz, at 120 Hz and after a dropped frame.
 */
export const MAX_LOGIC_STEP = 1 / 240;

/** A group reached the army: both sides lost `lost`. `gap` = group z − army distance at that moment. */
export interface ContactEvent {
  readonly index: number;
  readonly lost: number;
  readonly gap: number;
}

/** The army ran into crate `index` while it still had HP and lost `lost` soldiers. */
export interface BounceEvent {
  readonly index: number;
  readonly lost: number;
}

/** The boss struck and wiped out `killed` soldiers. */
export interface StrikeEvent {
  readonly killed: number;
}

export interface LevelRun {
  readonly track: Track;
  readonly run: TrackRun;
  /** The army: its `count` is the one army size of the level. */
  readonly army: Army;
  readonly gatePairs: readonly GatePair[];
  readonly gates: GateRunState;
  readonly field: Battlefield;
  readonly armament: Armament;
  /** The boss at the end of the track (drawn from the start, fought in the finale). */
  readonly boss: Boss;
  /** The boss fight, from the army's entry into the finale zone on. */
  fight: Finale | null;
  readonly config: LevelRunConfig;
  /** Per enemy group: its centre stays this close to the middle, so the whole horde stays on the bridge. */
  readonly enemyLimitX: Float64Array;
  /** 1 once a group had its contact fight (it stops walking). */
  readonly fought: Uint8Array;
  /** Set once the level is decided; the level stops changing then. */
  outcome: Outcome | null;

  // What happened in the last step (reused, valid until the next step).
  /** Scratch store for `updateTrackRun`: only the last part of the step. */
  readonly trackEvents: TrackEvent[];
  readonly gateEvents: GateEvent[];
  /** At most one entry per target in a row: hits of the frame's parts are added up. */
  readonly hits: HitEvent[];
  readonly contacts: ContactEvent[];
  readonly bounces: BounceEvent[];
  readonly strikes: StrikeEvent[];
  /** True in the step the army entered the finale zone. */
  enteredFinale: boolean;
}

/**
 * Sets up a level: army of `armySize` at the start with `weapon`, all
 * targets fresh, the boss (`bossConfig`) at the end of the track.
 */
export function createLevelRun(
  track: Track,
  armySize: number,
  weapon: WeaponId,
  bossConfig: BossConfig,
  config: LevelRunConfig,
): LevelRun {
  const army = createArmy(armySize);
  const run = createTrackRun(track, army, { speed: config.speed, margin: config.margin });
  const enemies = trackEnemies(track);
  return {
    track,
    run,
    army,
    gatePairs: trackGatePairs(track),
    gates: createGateRun(army),
    // The boss is not on the Battlefield: it is only fought in the finale (stepFinale).
    field: { crates: trackCrates(track).map(createCrateState), enemies: enemies.map(createEnemyGroup) },
    armament: createArmament(weapon),
    boss: createBoss(bossConfig, trackLength(track)),
    fight: null,
    config,
    enemyLimitX: Float64Array.from(enemies, (g) =>
      lateralLimit(track, config.margin + groupReachX(g.count, config.spacing)),
    ),
    fought: new Uint8Array(enemies.length),
    outcome: null,
    trackEvents: [],
    gateEvents: [],
    hits: [],
    contacts: [],
    bounces: [],
    strikes: [],
    enteredFinale: false,
  };
}

/**
 * Advances the level by `dt` seconds (one frame) with the army steered
 * towards lateral position `steerX` (clamped to the track), in equal parts of
 * at most `MAX_LOGIC_STEP`. Order in each part: run forward, gates, enemy
 * groups walk, shots, contact fights, crate bounces. From the finale
 * zone on the army stands and fights the boss instead (shots and strikes
 * from `stepFinale`). Sets `outcome` once the army is at 0 (defeat) or
 * the boss is down (victory).
 */
export function stepLevel(level: LevelRun, dt: number, steerX: number): void {
  level.contacts.length = 0;
  level.bounces.length = 0;
  level.strikes.length = 0;
  level.gateEvents.length = 0;
  level.hits.length = 0;
  level.enteredFinale = false;

  const parts = Math.max(1, Math.ceil(dt / MAX_LOGIC_STEP - 1e-6));
  for (let i = 0; i < parts && level.outcome === null; i++) stepPart(level, dt / parts, steerX);
}

/** One part of a frame; adds what happened to the level's event arrays. */
function stepPart(level: LevelRun, dt: number, steerX: number): void {
  const { run, army, field, config } = level;
  steerArmy(run, steerX);
  const before = army.distance;
  for (const e of updateTrackRun(run, dt, level.trackEvents)) {
    if (e.type !== 'finale') continue;
    // The army stops where it entered the finale zone and fights the boss.
    level.enteredFinale = true;
    haltTrackRun(run);
    level.fight = createFinale(army, level.armament, level.boss);
  }
  for (const e of updateGatePairs(level.gatePairs, level.gates, before, army.distance, army.x)) level.gateEvents.push(e);

  // Enemy groups walk towards the army once it is close enough; in range they
  // close in sideways, as far as the bridge reaches.
  const enemies = field.enemies;
  const range = WEAPONS[level.armament.weapon].range;
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    if (level.fought[i] || g.count === 0 || isWaiting(g, army.distance)) continue;
    // A group that woke in this part walks only for the rest of it, so fights do not depend on the step length.
    const late = isWaiting(g, before) ? (g.wake - (g.z - army.distance)) / (army.distance - before) : 1;
    moveEnemyGroup(g, dt * late);
    if (g.z - army.distance <= range) {
      const step = config.enemyHoming * dt;
      const limit = level.enemyLimitX[i]!;
      const x = Math.max(-limit, Math.min(limit, army.x));
      g.x += Math.max(-step, Math.min(step, x - g.x));
    }
  }

  if (level.fight) {
    for (const e of stepFinale(level.fight, dt)) {
      if (e.type === 'hit') addHit(level.hits, e.hit);
      else if (e.type === 'strike') level.strikes.push({ killed: e.killed });
    }
  } else {
    for (const hit of stepShooting(level.armament, army, field, dt)) {
      addHit(level.hits, hit);
      if (hit.target.kind === 'enemy') closeRanks(enemies[hit.target.index]!, hit.killed, config.spacing);
    }
  }

  // Contact: once the front rows touch, both sides fall 1:1. Both formations
  // are bounded in width and drawn just like this (army-view, enemies-view).
  const armyRadius = armyDepth(army.count, config.spacing, config.maxHalfWidth) / 2;
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    if (level.fought[i] || army.count === 0) continue;
    const reach = armyRadius + groupHalfLength(g.count, config.spacing);
    if (!isInContact(g, army.distance, reach)) continue;
    const gap = g.z - army.distance;
    const result = resolveContact(army.count, g.count);
    army.count = result.army;
    g.count = result.enemies;
    g.frontDamage = 0;
    closeRanks(g, result.lost, config.spacing);
    level.fought[i] = 1;
    level.contacts.push({ index: i, lost: result.lost, gap });
  }

  // Running into a crate with HP left: bounce off and lose soldiers.
  const width = armyWidth(army.count, config.spacing, config.maxHalfWidth);
  const depth = armyDepth(army.count, config.spacing, config.maxHalfWidth);
  const crates = field.crates;
  for (let i = 0; i < crates.length; i++) {
    if (!touchesCrate(crates[i]!, army, width, depth)) continue;
    const result = contactCrate(crates[i]!, { count: army.count, weapon: level.armament.weapon });
    crates[i] = result.state;
    level.bounces.push({ index: i, lost: army.count - result.army.count });
    army.count = result.army.count;
  }

  // As in stepFinale: a boss at 0 HP wins over an empty army.
  if (level.boss.hp <= 0) level.outcome = 'victory';
  else if (army.count === 0) level.outcome = 'defeat';
}

/** Adds a hit to the frame's hits; one on the same target as the last is added up with it. */
function addHit(hits: HitEvent[], hit: HitEvent): void {
  const last = hits[hits.length - 1];
  if (!last || last.target.kind !== hit.target.kind || targetIndex(last) !== targetIndex(hit)) {
    hits.push(hit);
    return;
  }
  hits[hits.length - 1] = {
    ...hit,
    shots: last.shots + hit.shots,
    damage: last.damage + hit.damage,
    killed: last.killed + hit.killed,
  };
}

const targetIndex = ({ target }: HitEvent): number => (target.kind === 'boss' ? -1 : target.index);
