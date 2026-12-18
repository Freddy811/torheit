/**
 * Gate pairs on the track (GDD "Mechaniken > Tore", "Aufbau einer Strecke").
 *
 * Two gates stand side by side across the track; the army fits through only
 * one of them. When the army crosses the gate line, the gate on its side is
 * applied to the whole army at once. Each pair works at most once.
 *
 * Pure logic: no DOM, no Three.js. Positions are plain numbers:
 * - `distance` runs forward along the track (grows while the army runs).
 * - `x` is the lateral position; negative is left, positive is right
 *   (same convention as `steering.ts` and the steer input).
 */

import { applyGate, type Gate } from './gates.ts';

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

/** Result of passing one gate pair. */
export interface GatePassedEvent {
  readonly type: 'gate';
  /** Index of the pair in the list given to `updateGatePairs`. */
  readonly pairIndex: number;
  readonly side: GateSide;
  readonly gate: Gate;
  readonly before: number;
  readonly after: number;
}

/** The army dropped to 0 through a gate: the level is lost. */
export interface DefeatEvent {
  readonly type: 'defeat';
  readonly pairIndex: number;
}

export type GateEvent = GatePassedEvent | DefeatEvent;

/**
 * Per-run state: which pairs have already fired. The army size is not kept
 * here: `army` is the run's one army (`TrackRun.army`), changed in place.
 */
export interface GateRunState {
  readonly army: { count: number };
  defeated: boolean;
  readonly usedPairs: Set<number>;
}

export function createGateRun(army: { count: number }): GateRunState {
  return { army, defeated: false, usedPairs: new Set() };
}

/** Which side of the pair the army at lateral position `x` goes through. */
export function pickGateSide(pair: GatePair, x: number): GateSide {
  return x < (pair.splitX ?? 0) ? 'left' : 'right';
}

/** The gate of the pair the army at lateral position `x` goes through. */
export function pickGate(pair: GatePair, x: number): Gate {
  return pair[pickGateSide(pair, x)];
}

/**
 * Advances the army from `fromDistance` to `toDistance` at lateral position
 * `x` and applies every gate pair whose line it crosses on the way.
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
  pairs: readonly GatePair[],
  run: GateRunState,
  fromDistance: number,
  toDistance: number,
  x: number,
  out: GateEvent[] = [],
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
    const side = pickGateSide(pair, x);
    const gate = pair[side];
    const before = run.army.count;
    const after = applyGate(before, gate);

    run.usedPairs.add(next);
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
