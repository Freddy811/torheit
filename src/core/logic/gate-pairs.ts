/**
 * Gate pairs on the track (GDD "Mechaniken > Tore", "Aufbau einer Strecke").
 *
 * Two gates stand side by side across the track; the army fits through only
 * one of them. When the army crosses the gate line, the gate on its side is
 * applied to the whole army at once. Each pair works at most once.
 *
 * A gliding gate ("Wandertor", #25) stands alone instead of a pair and slides
 * from side to side. Only the centre of the army counts, as with a pair: if
 * it goes through the gate, the gate is applied, beside it nothing happens.
 * Where the gate is depends on the time alone (`glideX`).
 *
 * Pure logic: no DOM, no Three.js. Positions are plain numbers:
 * - `distance` runs forward along the track (grows while the army runs).
 * - `x` is the lateral position; negative is left, positive is right
 *   (same convention as `steering.ts` and the steer input).
 */

import { applyGate, type Gate, type ShootingGate } from './gates.ts';
import { swingShift, type Swing } from './swing.ts';
import type { WeaponBoost } from './weapons.ts';

export type GateSide = 'left' | 'right';

export interface GatePair {
  /** Where the gate line crosses the track, measured forward. */
  readonly distance: number;
  /** Gate on the left half (x below `splitX`). */
  readonly left: Gate;
  /** Gate on the right half (x at or above `splitX`). */
  readonly right: Gate;
  /** Lateral position of the divider between the two gates. Default 0 (track centre). */
  readonly splitX?: number;
}

/** A single gate that slides from side to side; beside it the track is free. */
export interface GlidingGate extends Swing {
  /** Where the gate line crosses the track, measured forward. */
  readonly distance: number;
  readonly gate: Gate;
  /** The middle of its way. */
  readonly x: number;
  readonly width: number;
  /** How far its centre moves to each side of `x`. */
  readonly amplitude: number;
}

/** What stands on one gate line: two gates side by side or a gliding one. */
export type GateRow = GatePair | GlidingGate;

/** How the army passes a gate line: by one side of a pair, or through or past a gliding gate. */
export type GateWay = GateSide | 'through' | 'past';
/** The ways that lead through a gate. */
export type GatePlace = Exclude<GateWay, 'past'>;

/** Result of going through a gate. */
export interface GatePassedEvent {
  readonly type: 'gate';
  /** Index of the pair or gliding gate in the list given to `updateGatePairs`. */
  readonly pairIndex: number;
  readonly side: GatePlace;
  /** The gate as it was applied; a shooting gate has its value at that moment. */
  readonly gate: Gate;
  readonly before: number;
  readonly after: number;
  /** What the gate of the army's own weapon gave it; the level adds it (#154). */
  readonly boost?: WeaponBoost;
}

/** The army dropped to 0 through a gate: the level is lost. */
export interface DefeatEvent {
  readonly type: 'defeat';
  readonly pairIndex: number;
}

/** The army went past a gliding gate: nothing changed. */
export interface GateMissedEvent {
  readonly type: 'past';
  readonly pairIndex: number;
}

export type GateEvent = GatePassedEvent | GateMissedEvent | DefeatEvent;

/** A shooting gate during a run: a target for the army's shots (weapons.ts). */
export interface ShootingGateState {
  readonly pairIndex: number;
  readonly side: GatePlace;
  readonly pair: GateRow;
  /** The gate with its live value; replaced on every hit. */
  gate: ShootingGate;
}

/**
 * Per-run state: which pairs have already fired. The army size is not kept
 * here: `army` is the run's one army, changed in place.
 */
export interface GateRunState {
  readonly army: { count: number };
  defeated: boolean;
  readonly usedPairs: Set<number>;
  /** All shooting gates of the pairs; give the same array to `Battlefield.gates`. */
  readonly shooting: ShootingGateState[];
}

/** Starts a run. `pairs` is the list later given to `updateGatePairs`; needed if it has shooting gates. */
export function createGateRun(army: { count: number }, pairs: readonly GateRow[] = []): GateRunState {
  const shooting: ShootingGateState[] = [];
  pairs.forEach((pair, pairIndex) => {
    for (const side of gatePlaces(pair)) {
      const gate = gateOf(pair, side);
      if (gate.op === 'shoot') shooting.push({ pairIndex, side, pair, gate });
    }
  });
  return { army, defeated: false, usedPairs: new Set(), shooting };
}

export function isGliding(row: GateRow): row is GlidingGate {
  return 'gate' in row;
}

const PAIR_PLACES = ['left', 'right'] as const;
const GLIDING_PLACES = ['through'] as const;
const GLIDING_WAYS = ['through', 'past'] as const;

/** The gates of a row, named by the way that leads through them. */
export function gatePlaces(row: GateRow): readonly GatePlace[] {
  return isGliding(row) ? GLIDING_PLACES : PAIR_PLACES;
}

/** All ways to pass a row. */
export function gateWays(row: GateRow): readonly GateWay[] {
  return isGliding(row) ? GLIDING_WAYS : PAIR_PLACES;
}

/** The gate at `place` as the level has it (a shooting gate with its start value). */
export function gateOf(row: GateRow, place: GatePlace): Gate {
  if (isGliding(row)) return row.gate;
  return place === 'right' ? row.right : row.left;
}

/** Lateral centre of a gliding gate at `time`. */
export function glideX(gate: GlidingGate, time: number): number {
  return gate.x + swingShift(gate.amplitude, gate, time);
}

/** The gate as it stands in this run: a shooting gate with its live value, any other gate as it is. */
export function currentGate(pairs: readonly GateRow[], run: GateRunState, pairIndex: number, side: GatePlace): Gate {
  const gate = gateOf(pairs[pairIndex]!, side);
  if (gate.op !== 'shoot') return gate;
  for (const s of run.shooting) if (s.pairIndex === pairIndex && s.side === side) return s.gate;
  throw new Error(`no state for the shooting gate of pair ${pairIndex}: pass the pairs to createGateRun`);
}

/** Which side of the pair the army at lateral position `x` goes through. */
export function pickGateSide(pair: GatePair, x: number): GateSide {
  return x < (pair.splitX ?? 0) ? 'left' : 'right';
}

/** The way the army at lateral position `x` takes if it reaches the gate line at `time`. */
export function pickGateWay(row: GateRow, x: number, time: number): GateWay {
  if (!isGliding(row)) return pickGateSide(row, x);
  return Math.abs(x - glideX(row, time)) <= row.width / 2 ? 'through' : 'past';
}

/** The gate of the pair the army at lateral position `x` goes through. */
export function pickGate(pair: GatePair, x: number): Gate {
  return pair[pickGateSide(pair, x)];
}

/**
 * Advances the army from `fromDistance` to `toDistance` at lateral position
 * `x` and applies every gate pair whose line it crosses on the way. Gliding
 * gates are where they belong at `time`, the end of the step.
 *
 * A line counts as crossed when `fromDistance < pair.distance <= toDistance`.
 * Pairs are applied in the order the army reaches them. Each pair fires at
 * most once per run, even if the caller moves backwards and crosses it again.
 * After a defeat nothing else is applied.
 *
 * Mutates `run.army.count` and returns the events in order (a `defeat`
 * directly follows the `gate` event that caused it). Pass `out` to reuse an
 * array (it is cleared first): no allocation on frames without a crossing.
 */
export function updateGatePairs(
  pairs: readonly GateRow[],
  run: GateRunState,
  fromDistance: number,
  toDistance: number,
  x: number,
  out: GateEvent[] = [],
  time = 0,
): GateEvent[] {
  out.length = 0;
  if (run.defeated || !(toDistance > fromDistance)) return out;

  for (;;) {
    // Next crossed, unused pair: smallest distance, then lowest index.
    let next = -1;
    for (let i = 0; i < pairs.length; i++) {
      const d = pairs[i]!.distance;
      if (run.usedPairs.has(i) || !(d > fromDistance && d <= toDistance)) continue;
      if (next < 0 || d < pairs[next]!.distance) next = i;
    }
    if (next < 0) break;

    const pair = pairs[next]!;
    run.usedPairs.add(next);
    const side = pickGateWay(pair, x, time);
    if (side === 'past') {
      out.push({ type: 'past', pairIndex: next });
      continue;
    }
    const gate = currentGate(pairs, run, next, side);
    const before = run.army.count;
    const after = applyGate(before, gate);

    run.army.count = after;
    out.push({ type: 'gate', pairIndex: next, side, gate, before, after });

    if (after === 0) {
      run.defeated = true;
      out.push({ type: 'defeat', pairIndex: next });
      break;
    }
  }

  return out;
}
