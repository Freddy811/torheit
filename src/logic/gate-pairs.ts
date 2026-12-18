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

/** Per-run state: army size and which pairs have already fired. */
export interface GateRunState {
  count: number;
  defeated: boolean;
  readonly usedPairs: Set<number>;
}

export function createGateRun(count: number): GateRunState {
  return { count, defeated: false, usedPairs: new Set() };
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
 * Mutates `run` and returns the events in order (a `defeat` directly follows
 * the `gate` event that caused it).
 */
export function updateGatePairs(
  pairs: readonly GatePair[],
  run: GateRunState,
  fromDistance: number,
  toDistance: number,
  x: number,
): GateEvent[] {
  const events: GateEvent[] = [];
  if (run.defeated || !(toDistance > fromDistance)) return events;

  const crossed: number[] = [];
  pairs.forEach((pair, i) => {
    if (!run.usedPairs.has(i) && pair.distance > fromDistance && pair.distance <= toDistance) {
      crossed.push(i);
    }
  });
  crossed.sort((a, b) => pairs[a]!.distance - pairs[b]!.distance || a - b);

  for (const i of crossed) {
    const pair = pairs[i]!;
    const side = pickGateSide(pair, x);
    const gate = pair[side];
    const before = run.count;
    const after = applyGate(before, gate);

    run.usedPairs.add(i);
    run.count = after;
    events.push({ type: 'gate', pairIndex: i, side, gate, before, after });

    if (after === 0) {
      run.defeated = true;
      events.push({ type: 'defeat', pairIndex: i });
      break;
    }
  }

  return events;
}
