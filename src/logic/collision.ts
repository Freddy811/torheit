/**
 * Simple collision on the track (GDD Technik: "Keine Physik-Engine, eigene
 * einfache Kollision auf der Strecke").
 *
 * Everything on the track is an axis-aligned rectangle on the ground,
 * described by its centre and its extent on both axes. The army is a square
 * around its centre, as wide and deep as its formation. Pure logic.
 *
 * Coordinates as in `army.ts`: `distance` forward, `x` lateral (negative left).
 */

import type { Army } from './army.ts';

export interface TrackRect {
  /** Lateral centre. */
  readonly x: number;
  /** Forward centre. */
  readonly distance: number;
  /** Lateral extent. */
  readonly width: number;
  /** Forward extent. */
  readonly depth: number;
}

/** The army's footprint around its centre (a square unless `depth` is given). */
export function armyRect(army: Pick<Army, 'x' | 'distance'>, width: number, depth = width): TrackRect {
  return { x: army.x, distance: army.distance, width, depth };
}

/** True if the rectangles overlap. Edges that only touch count as overlap. */
export function rectsOverlap(a: TrackRect, b: TrackRect): boolean {
  return (
    Math.abs(a.x - b.x) <= (a.width + b.width) / 2 &&
    Math.abs(a.distance - b.distance) <= (a.depth + b.depth) / 2
  );
}

/** True if the lateral extents overlap, ignoring the forward axis. */
export function overlapsLaterally(a: Pick<TrackRect, 'x' | 'width'>, b: Pick<TrackRect, 'x' | 'width'>): boolean {
  return Math.abs(a.x - b.x) <= (a.width + b.width) / 2;
}

/** Army (centre, width and depth, see `armyWidth`/`armyDepth`) against an object rectangle. */
export function armyHits(army: Pick<Army, 'x' | 'distance'>, width: number, rect: TrackRect, depth = width): boolean {
  return rectsOverlap(armyRect(army, width, depth), rect);
}
