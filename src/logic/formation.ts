/**
 * Formation layout (GDD "Viele Einheiten flüssig halten").
 *
 * Figures stand on a sunflower spiral around the army centre, so the horde
 * stays round and dense at any size. Pure logic.
 */

/** Never draw more figures than this; above it only the number grows. */
export const MAX_FIGURES = 300;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function visibleFigures(armySize: number): number {
  return Math.min(Math.max(0, Math.floor(armySize)), MAX_FIGURES);
}

const RADIUS_FACTOR = 0.6;

/**
 * Distance of the outermost drawn figure from the army centre, i.e. the
 * radius of the formation for this army size. 0 for 0 or 1 soldiers.
 */
export function formationRadius(armySize: number, spacing: number): number {
  const n = visibleFigures(armySize);
  return n === 0 ? 0 : spacing * Math.sqrt(n - 1) * RADIUS_FACTOR;
}

/**
 * Writes the offset of figure i (relative to the army centre) into out.
 * spacing is roughly the distance between neighbours.
 */
export function formationOffset(i: number, spacing: number, out: { x: number; z: number }): void {
  const r = spacing * Math.sqrt(i) * RADIUS_FACTOR;
  const a = i * GOLDEN_ANGLE;
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
}
