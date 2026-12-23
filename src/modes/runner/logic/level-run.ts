/**
 * One level being played: the shared state of everything on the track
 * (GDD "Core Loop und Level-Ablauf", "Mechaniken").
 *
 * The army runs (track.ts), passes gates (gate-pairs.ts; a weapon gate switches the weapon), shoots at crates,
 * enemy groups, shooting gates and the finale target with the same weapon (weapons.ts),
 * its tanks shoot along (tanks.ts), archers shoot back, it fights groups that reach it (enemies.ts), bounces off crates it runs into
 * (crates.ts), loses whoever touches an obstacle (obstacles.ts) and ends in the boss fight (boss.ts): on entering the finale
 * zone the army stops and fights the boss until one side is at 0.
 *
 * The army size has ONE home: `level.army.count` (= `run.army.count`). Gates,
 * shots, crate content, arrows, contact fights, crate bounces,
 * obstacles and the boss's strikes all change that number in place.
 *
 * Pure logic: no DOM, no Three.js. `stepLevel` plays one frame in steps of
 * fixed length (#113) and reports what happened through reused arrays on the
 * level (`gateEvents`, `contacts`, …), so the renderer can show it; they are
 * valid until the next call. Where to draw everything is in `level.shown`.
 */

import { formationFor } from '../../../core/logic/formation.ts';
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
  stepArchers,
  volleyLosses,
  type EnemyGroup,
} from '../../../core/logic/enemies.ts';
import { createBoss, createFinale, stepFinale, type Boss, type BossConfig, type Finale } from './boss.ts';
import { createGateRun, updateGatePairs, type GateEvent, type GateRow, type GateRunState } from '../../../core/logic/gate-pairs.ts';
import { createObstacleState, stepObstacle, type ObstacleState } from '../../../core/logic/obstacles.ts';
import type { Outcome } from '../../../app/logic/game-flow.ts';
import {
  createTrackRun,
  lateralLimit,
  steerArmy,
  trackCrates,
  trackEnemies,
  trackGatePairs,
  trackObstacles,
  trackLength,
  haltTrackRun,
  updateTrackRun,
  type Track,
  type TrackEvent,
  type TrackRun,
} from './track.ts';
import {
  NO_BOOST,
  WEAPONS,
  createArmament,
  stepShooting,
  stepTankShooting,
  passWeaponGate,
  type Armament,
  type Battlefield,
  type HitEvent,
  type WeaponBoost,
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
 * The level always advances in steps of exactly this length (seconds), however
 * long the frames are (#113). A step that followed the frame time would shift
 * every shot and contact a little, and one soldier more or less in one fight
 * changes all the fights behind it.
 */
export const LOGIC_STEP = 1 / 240;

/** Keeps rounding from pushing a step into the next frame, e.g. at 60 Hz with exactly 4 steps each. */
const STEP_EPSILON = 1e-6;

/**
 * Where the army should be, in track units. A function is asked before every
 * logic step, so steering with inertia runs at the fixed step length, too.
 */
export type Steer = number | ((dt: number) => number);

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

/** Obstacle `index` took `lost` soldiers. At most one event per obstacle and frame. */
export interface ObstacleEvent {
  readonly index: number;
  readonly lost: number;
}

/** The archers of group `index` shot `arrows` arrows, which land `ARROW_FLIGHT` seconds later (`ArrowEvent`). */
export interface VolleyEvent {
  readonly index: number;
  readonly arrows: number;
}

/** A volley of group `index` landed and took `lost` soldiers. */
export interface ArrowEvent {
  readonly index: number;
  readonly lost: number;
}

/** The boss struck and wiped out `killed` soldiers. */
export interface StrikeEvent {
  readonly killed: number;
}

/**
 * The level as it should be drawn (#113). Frames rarely end exactly on a logic
 * step, so drawing the logic's positions would move things by 3 steps in one
 * frame and by 5 in the next. These positions lie between the last two steps
 * instead, always `LOGIC_STEP` behind the game clock: evenly moving things
 * move evenly on screen at any frame rate. Counts are the logic's.
 */
export interface ShownLevel {
  readonly army: Army;
  /** Same order as `LevelRun.field.enemies`. */
  readonly enemies: readonly EnemyGroup[];
  /** Time to draw the obstacles (`obstacleRect`, `hammerLift`) and gliding gates (`glideX`) at. */
  time: number;
  /** Seconds the picture is behind the last logic step, in [0, LOGIC_STEP]. */
  lag: number;
}

export interface LevelRun {
  readonly track: Track;
  readonly run: TrackRun;
  /** The army: its `count` is the one army size of the level. */
  readonly army: Army;
  /** Gate pairs and gliding gates. */
  readonly gatePairs: readonly GateRow[];
  readonly gates: GateRunState;
  readonly field: Battlefield;
  readonly obstacles: readonly ObstacleState[];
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
  /** Logic steps played. The clock of obstacles and gliding gates: time = steps · LOGIC_STEP, without adding up rounding errors. */
  steps: number;
  /** Game time not yet played, in [0, LOGIC_STEP). Belongs to the level, so a new level never inherits any. */
  rest: number;
  /** Where to draw the army and the enemy groups; updated by every `stepLevel`. */
  readonly shown: ShownLevel;
  /** How far the last step moved the army and each enemy group (its front row: closing ranks is no movement). */
  readonly moved: { time: number; distance: number; x: number; readonly enemyZ: Float64Array; readonly enemyX: Float64Array };

  // What happened in the last `stepLevel` (reused, valid until the next one).
  /** Scratch store for `updateTrackRun`: only the last logic step. */
  readonly trackEvents: TrackEvent[];
  readonly gateEvents: GateEvent[];
  /** At most one entry per target and shooters (soldiers or tanks) in a row: hits of the frame's steps are added up. */
  readonly hits: HitEvent[];
  readonly contacts: ContactEvent[];
  readonly bounces: BounceEvent[];
  readonly obstacleHits: ObstacleEvent[];
  readonly volleys: VolleyEvent[];
  readonly arrowHits: ArrowEvent[];
  readonly strikes: StrikeEvent[];
  /** True in the frame the army entered the finale zone. */
  enteredFinale: boolean;
}

/**
 * Sets up a level: army of `armySize` at the start with `weapon`, all
 * targets fresh, the boss (`bossConfig`) at the end of the track. `boost`:
 * what the upgrades add to every weapon in this level (#36).
 */
export function createLevelRun(
  track: Track,
  armySize: number,
  weapon: WeaponId,
  bossConfig: BossConfig,
  config: LevelRunConfig,
  boost: WeaponBoost = NO_BOOST,
): LevelRun {
  const army = createArmy(armySize);
  const run = createTrackRun(track, army, { speed: config.speed, margin: config.margin });
  const enemies = trackEnemies(track);
  const gatePairs = trackGatePairs(track);
  const gates = createGateRun(army, gatePairs);
  return {
    track,
    run,
    army,
    gatePairs,
    gates,
    // The boss is not on the Battlefield: it is only fought in the finale (stepFinale).
    field: {
      crates: trackCrates(track).map(createCrateState),
      enemies: enemies.map(createEnemyGroup),
      gates: gates.shooting,
      time: 0,
    },
    obstacles: trackObstacles(track).map(createObstacleState),
    armament: createArmament(weapon, boost),
    boss: createBoss(bossConfig, trackLength(track)),
    fight: null,
    config,
    enemyLimitX: Float64Array.from(enemies, (g) =>
      lateralLimit(track, config.margin + groupReachX(g.count, config.spacing)),
    ),
    fought: new Uint8Array(enemies.length),
    outcome: null,
    steps: 0,
    rest: 0,
    shown: { army: { ...army }, enemies: enemies.map(createEnemyGroup), time: 0, lag: 0 },
    moved: { time: 0, distance: 0, x: 0, enemyZ: new Float64Array(enemies.length), enemyX: new Float64Array(enemies.length) },
    trackEvents: [],
    gateEvents: [],
    hits: [],
    contacts: [],
    bounces: [],
    obstacleHits: [],
    volleys: [],
    arrowHits: [],
    strikes: [],
    enteredFinale: false,
  };
}

/**
 * Advances the level by one frame of `dt` seconds with the army steered
 * towards lateral position `steer` (clamped to the track). The frame is played
 * in steps of exactly `LOGIC_STEP`; what is left over waits in `level.rest`
 * for the next frame. So a frame may have no step at all, and the same inputs
 * give the same result at any frame rate. dt = 0 (pause) changes nothing.
 *
 * Order in each step: run forward, gates, enemy groups walk, arrows, shots, contact
 * fights, crate bounces, obstacles. From the finale zone on the army stands and fights
 * the boss instead (shots and strikes from `stepFinale`). Sets `outcome` once
 * the army is at 0 (defeat) or the boss is down (victory).
 */
export function stepLevel(level: LevelRun, dt: number, steer: Steer): void {
  level.contacts.length = 0;
  level.bounces.length = 0;
  level.obstacleHits.length = 0;
  level.volleys.length = 0;
  level.arrowHits.length = 0;
  level.strikes.length = 0;
  level.gateEvents.length = 0;
  level.hits.length = 0;
  level.enteredFinale = false;

  const steps = Math.floor((level.rest + dt) / LOGIC_STEP + STEP_EPSILON);
  level.rest = Math.max(0, level.rest + dt - steps * LOGIC_STEP);
  for (let i = 0; i < steps; i++) {
    const { moved } = level;
    moved.time = moved.distance = moved.x = 0;
    moved.enemyZ.fill(0);
    moved.enemyX.fill(0);
    if (level.outcome === null) stepOnce(level, LOGIC_STEP, typeof steer === 'number' ? steer : steer(LOGIC_STEP));
  }
  updateShown(level);
}

/** Places `level.shown` between the last two steps (see `ShownLevel`). */
function updateShown(level: LevelRun): void {
  const { army, moved, shown } = level;
  shown.lag = LOGIC_STEP - level.rest;
  const back = shown.lag / LOGIC_STEP; // 1 = at the step before the last, 0 = at the last
  shown.time = Math.max(0, level.steps * LOGIC_STEP - back * moved.time);
  shown.army.count = army.count;
  shown.army.distance = army.distance - back * moved.distance;
  shown.army.x = army.x - back * moved.x;
  const enemies = level.field.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    const s = shown.enemies[i]!;
    s.count = g.count;
    s.z = g.z - back * moved.enemyZ[i]!;
    s.x = g.x - back * moved.enemyX[i]!;
    s.reload = g.reload;
  }
}

/** One logic step; adds what happened to the level's event arrays. */
function stepOnce(level: LevelRun, dt: number, steerX: number): void {
  const { run, army, field, config, moved } = level;
  const beforeX = army.x;
  level.steps++;
  const time = level.steps * LOGIC_STEP;
  field.time = time;
  moved.time = dt;
  steerArmy(run, steerX);
  const before = army.distance;
  for (const e of updateTrackRun(run, dt, level.trackEvents)) {
    if (e.type !== 'finale') continue;
    // The army stops where it entered the finale zone and fights the boss.
    level.enteredFinale = true;
    haltTrackRun(run);
    level.fight = createFinale(army, level.armament, level.boss);
  }
  moved.distance = army.distance - before;
  moved.x = army.x - beforeX;
  for (const e of updateGatePairs(level.gatePairs, level.gates, before, army.distance, army.x, undefined, time)) {
    // A weapon gate changes the weapon from the next shot on (#26).
    if (e.type === 'gate' && e.gate.op === 'weapon') level.gateEvents.push({ ...e, stage: passWeaponGate(level.armament, e.gate.weapon) });
    else level.gateEvents.push(e);
  }
  // Enemy groups walk towards the army once it is close enough; in range they
  // close in sideways, as far as the bridge reaches.
  const enemies = field.enemies;
  const range = WEAPONS[level.armament.weapon].range;
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    if (level.fought[i] || g.count === 0 || isWaiting(g, army.distance)) continue;
    // A group that woke in this step walks only for the rest of it.
    const late = isWaiting(g, before) ? (g.wake - (g.z - army.distance)) / (army.distance - before) : 1;
    const { z, x: fromX } = g;
    moveEnemyGroup(g, dt * late);
    moved.enemyZ[i] = g.z - z;
    if (g.z - army.distance <= range) {
      const step = config.enemyHoming * dt;
      const limit = level.enemyLimitX[i]!;
      const x = Math.max(-limit, Math.min(limit, army.x));
      g.x += Math.max(-step, Math.min(step, x - g.x));
      moved.enemyX[i] = g.x - fromX;
    }
  }

  // Archers: whoever is still alive shoots, before the army does, so that none falls ahead of the first volley (#182).
  // No army is lost to arrows alone, and there are none in the finale.
  for (let i = 0; i < enemies.length; i++) {
    const g = enemies[i]!;
    if (g.type !== 'archer') continue;
    const target = !level.fight && !level.fought[i] && army.count > 0;
    const { shot, landed } = stepArchers(g, target ? g.z - army.distance : Infinity, dt);
    if (shot > 0) level.volleys.push({ index: i, arrows: shot });
    if (landed === 0 || army.count === 0) continue;
    const lost = volleyLosses(landed, army.count);
    army.count -= lost;
    level.arrowHits.push({ index: i, lost });
  }

  if (level.fight) {
    for (const e of stepFinale(level.fight, dt)) {
      if (e.type === 'hit') addHit(level.hits, e.hit);
      else if (e.type === 'strike') level.strikes.push({ killed: e.killed });
    }
  } else {
    const hits = stepShooting(level.armament, army, field, dt);
    stepTankShooting(level.armament, army, field, dt, hits);
    for (const hit of hits) {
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
    const result = contactCrate(crates[i]!, { count: army.count });
    crates[i] = result.state;
    level.bounces.push({ index: i, lost: army.count - result.army.count });
    army.count = result.army.count;
  }

  // Obstacles: whoever is touched falls.
  const formation = formationFor(config.spacing, config.maxHalfWidth);
  for (let i = 0; i < level.obstacles.length; i++) {
    if (army.count === 0) break;
    const lost = stepObstacle(level.obstacles[i]!, army, time, formation);
    if (lost > 0) addObstacleHit(level.obstacleHits, i, lost);
  }

  // As in stepFinale: a boss at 0 HP wins over an empty army.
  if (level.boss.hp <= 0) level.outcome = 'victory';
  else if (army.count === 0) level.outcome = 'defeat';
}

/** Adds a hit to the frame's hits; one by the same shooters on the same target as the last is added up with it. */
function addHit(hits: HitEvent[], hit: HitEvent): void {
  const last = hits[hits.length - 1];
  if (!last || last.by !== hit.by || last.target.kind !== hit.target.kind || targetIndex(last) !== targetIndex(hit)) {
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

function addObstacleHit(hits: ObstacleEvent[], index: number, lost: number): void {
  const at = hits.findIndex((h) => h.index === index);
  if (at < 0) hits.push({ index, lost });
  else hits[at] = { index, lost: hits[at]!.lost + lost };
}

const targetIndex = ({ target }: HitEvent): number => (target.kind === 'boss' ? -1 : target.index);
