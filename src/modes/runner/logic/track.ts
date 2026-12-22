/**
 * The track as data and the army's auto-run (GDD "Core Loop und Level-Ablauf",
 * "Aufbau einer Strecke").
 *
 * A track is a row of 3 to 6 sections, each with a gate pair and optionally
 * crates, enemy groups and obstacles, followed by the finale zone with the boss or base.
 * The army runs forward on its own at a fixed speed; the player only decides
 * its lateral position, which stays on the track.
 *
 * Pure logic: no DOM, no Three.js. Coordinates as in `army.ts`: `distance`
 * forward from the track start (0), `x` lateral with negative left. Contents
 * of a section use the same absolute coordinates (`GatePair.distance`,
 * `Crate.z`, `EnemyGroupInit.z`, `Obstacle.z`), so they plug straight into their modules.
 */

import type { Army } from '../../../core/logic/army.ts';
import type { Crate } from '../../../core/logic/crates.ts';
import { shieldTier, type EnemyGroupInit } from '../../../core/logic/enemies.ts';
import type { GateRow } from '../../../core/logic/gate-pairs.ts';
import type { Obstacle } from '../../../core/logic/obstacles.ts';
import { clampToTrack } from '../../../core/logic/steering.ts';

export interface TrackSection {
  /** Forward length of the section; sections follow each other without gaps. */
  readonly length: number;
  /** The gate pair of the section (GDD: one per section), or the gliding gate in its place. */
  readonly gatePair?: GateRow;
  readonly crates?: readonly Crate[];
  /** Enemy groups as level data; turn them into runtime state with `createEnemyGroup`. */
  readonly enemies?: readonly EnemyGroupInit[];
  readonly obstacles?: readonly Obstacle[];
}

/** The zone after the last section where the boss or base stands. */
export interface FinaleZone {
  /** Forward length; the army stops at its end. */
  readonly length: number;
}

export interface Track {
  /** Full lateral width; the track spans x ∈ [-width/2, width/2]. */
  readonly width: number;
  readonly sections: readonly TrackSection[];
  readonly finale: FinaleZone;
}

/** Forward position where section `index` starts. */
export function sectionStart(track: Track, index: number): number {
  let start = 0;
  for (let i = 0; i < index; i++) start += track.sections[i]!.length;
  return start;
}

/** Forward position where the finale zone starts (end of the last section). */
export function finaleStart(track: Track): number {
  return sectionStart(track, track.sections.length);
}

/** Forward position where the track ends (end of the finale zone). */
export function trackLength(track: Track): number {
  return finaleStart(track) + track.finale.length;
}

/**
 * Index of the section containing `distance`, -1 before the start and
 * `sections.length` in the finale zone or beyond.
 */
export function sectionIndexAt(track: Track, distance: number): number {
  if (distance < 0) return -1;
  let end = 0;
  for (let i = 0; i < track.sections.length; i++) {
    end += track.sections[i]!.length;
    if (distance < end) return i;
  }
  return track.sections.length;
}

/** All gate pairs and gliding gates of the track in section order, ready for `updateGatePairs`. */
export function trackGatePairs(track: Track): GateRow[] {
  return track.sections.flatMap((s) => (s.gatePair ? [s.gatePair] : []));
}

/** All crates of the track in section order. */
export function trackCrates(track: Track): Crate[] {
  return track.sections.flatMap((s) => s.crates ?? []);
}

/** All enemy groups of the track in section order. */
export function trackEnemies(track: Track): EnemyGroupInit[] {
  return track.sections.flatMap((s) => s.enemies ?? []);
}

/**
 * HP of the shields each gate pair warns of (#164), in the order of
 * `trackGatePairs`: those of the next shield bearers behind a weapon gate, if
 * they are thick enough for the choice to hang on them. 0 for every other pair.
 */
export function shieldsAhead(track: Track): number[] {
  return track.sections.flatMap(({ gatePair }, i) => {
    if (!gatePair) return [];
    if (!('left' in gatePair) || gatePair.left.op !== 'weapon' || gatePair.right.op !== 'weapon') return [0];
    const next = track.sections.slice(i).flatMap((s) => s.enemies ?? []).find(({ hp = 1 }) => shieldTier(hp) > 0);
    return [next && shieldTier(next.hp!) > 1 ? next.hp! : 0];
  });
}

/** All obstacles of the track in section order. */
export function trackObstacles(track: Track): Obstacle[] {
  return track.sections.flatMap((s) => s.obstacles ?? []);
}

/**
 * How far the army centre may move sideways: half the track width minus
 * `margin` (e.g. half the army's width so it stays on the bridge). Never < 0.
 */
export function lateralLimit(track: Track, margin = 0): number {
  return Math.max(0, track.width / 2 - margin);
}

/** Throws if the track has a non-positive width or section length. */
export function validateTrack(track: Track): void {
  if (!(track.width > 0)) throw new RangeError(`track width must be positive, got ${track.width}`);
  track.sections.forEach((s, i) => {
    if (!(s.length > 0)) throw new RangeError(`section ${i} length must be positive, got ${s.length}`);
  });
  if (!(track.finale.length >= 0)) {
    throw new RangeError(`finale length must be non-negative, got ${track.finale.length}`);
  }
}

export interface TrackRunConfig {
  /** Forward speed of the army in track units per second. */
  readonly speed: number;
  /** Kept free on each side of the army centre; see `lateralLimit`. Default 0. */
  readonly margin?: number;
}

/** The army entered section `index`. */
export interface SectionEnteredEvent {
  readonly type: 'section';
  readonly index: number;
  readonly section: TrackSection;
}

/** The army entered the finale zone. */
export interface FinaleEnteredEvent {
  readonly type: 'finale';
}

/** The army reached the end of the finale zone and stopped running. */
export interface TrackEndEvent {
  readonly type: 'end';
}

export type TrackEvent = SectionEnteredEvent | FinaleEnteredEvent | TrackEndEvent;

/** Per-run state of the army on one track. */
export interface TrackRun {
  readonly track: Track;
  readonly config: TrackRunConfig;
  readonly army: Army;
  /** Number of sections already entered (and reported). */
  sectionsEntered: number;
  inFinale: boolean;
  /** Set once the army reached the end of the track; it no longer moves forward. */
  finished: boolean;
  /** Set by `haltTrackRun` (boss fight): the army no longer moves forward. */
  halted: boolean;
}

/**
 * Starts a run. The army keeps its count and is placed on the track: its
 * forward position is used as given, its lateral position is clamped.
 * Nothing is reported until the first `updateTrackRun`.
 */
export function createTrackRun(track: Track, army: Army, config: TrackRunConfig): TrackRun {
  validateTrack(track);
  if (!(config.speed >= 0)) throw new RangeError(`speed must be non-negative, got ${config.speed}`);
  const run: TrackRun = { track, config, army, sectionsEntered: 0, inFinale: false, finished: false, halted: false };
  steerArmy(run, army.x);
  return run;
}

/**
 * Stops the forward run where the army stands (GDD "Finale": the army stops
 * in front of the boss and attacks). Later updates still clamp the lateral
 * position but no longer move the army, so no further sections and no `end`
 * are reported. `startFinale` (boss.ts) calls this.
 */
export function haltTrackRun(run: TrackRun): void {
  run.halted = true;
}

/** Sets the army's lateral position, clamped to the track. */
export function steerArmy(run: TrackRun, x: number): void {
  run.army.x = clampToTrack(x, { halfWidth: lateralLimit(run.track, run.config.margin) });
}

/**
 * Advances the run by `dt` seconds: the army moves forward by speed·dt (and
 * stops at the end of the track), its lateral position is clamped to the
 * track. Returns the events in the order they happened: section entries,
 * then the finale entry, then the end. A section counts as entered once the
 * army's centre is at or past its start, so the first update reports
 * section 0 for an army standing at distance 0.
 *
 * To apply gates, remember `run.army.distance` before the call and pass it
 * with the new value to `updateGatePairs(trackGatePairs(track), …)`.
 *
 * Pass `out` to reuse an events array (it is cleared first), so a frame
 * without events allocates nothing.
 */
export function updateTrackRun(run: TrackRun, dt: number, out: TrackEvent[] = []): TrackEvent[] {
  if (!(dt >= 0)) throw new RangeError(`dt must be non-negative, got ${dt}`);
  const { track, army } = run;
  const end = trackLength(track);

  steerArmy(run, army.x);
  if (!run.finished && !run.halted) army.distance = Math.min(end, army.distance + run.config.speed * dt);

  const events = out;
  events.length = 0;
  while (
    run.sectionsEntered < track.sections.length &&
    army.distance >= sectionStart(track, run.sectionsEntered)
  ) {
    const index = run.sectionsEntered++;
    events.push({ type: 'section', index, section: track.sections[index]! });
  }
  if (!run.inFinale && run.sectionsEntered === track.sections.length && army.distance >= finaleStart(track)) {
    run.inFinale = true;
    events.push({ type: 'finale' });
  }
  if (!run.finished && army.distance >= end) {
    run.finished = true;
    events.push({ type: 'end' });
  }
  return events;
}
