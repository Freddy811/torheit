/**
 * The army trails a little behind while it is steered (#102): the front half
 * follows at once, the rows behind the middle later and later, so the horde
 * swings round at a slant and then closes up. Looks only; steering and
 * collision never read it. Pure logic, frame-rate independent, no allocations
 * per frame.
 */

export interface ArmyTrail {
  /** Lateral position of the army in the last step; NaN before the first one. */
  x: number;
  /** How far the very last row is behind, before `tailOffset` caps it (track units, + = right). */
  lag: number;
}

/** How long the last row takes to follow, in seconds. Higher = trails longer. */
export const TRAIL_TIME = 0.14;
/** The last row is never further off than this … */
export const TRAIL_MAX = 0.35;
/** … plus this share of the formation's half-length, so every army size slants about alike. */
export const TRAIL_MAX_PER_LENGTH = 0.3;
/** Formations shorter than this (half-length) count as this long: tiny armies trail less. */
const MIN_HALF_LENGTH = 0.4;

export function createArmyTrail(): ArmyTrail {
  return { x: NaN, lag: 0 };
}

/** New level or restart: the next step starts wherever the army is, without any lag. */
export function resetArmyTrail(s: ArmyTrail): void {
  s.x = NaN;
  s.lag = 0;
}

/**
 * Advances the trail by dt seconds with the army now at `x`; dt = 0 (pause)
 * changes nothing. `tight`: the rows close up and follow at once, so that next
 * to an obstacle the figures are where the logic has them (#32).
 */
export function stepArmyTrail(s: ArmyTrail, x: number, dt: number, tight = false): void {
  if (!(dt > 0)) return;
  if (Number.isNaN(s.x)) s.x = x;
  // Exact for an army moving at constant speed during dt: lag' = −speed − lag / TRAIL_TIME.
  const speed = tight ? 0 : (x - s.x) / dt;
  const f = Math.exp(-dt / TRAIL_TIME);
  s.lag = s.lag * f - speed * TRAIL_TIME * (1 - f);
  s.x = x;
}

/** Sideways offset of the last row for a formation that reaches `halfLength` backwards. */
export function tailOffset(s: Readonly<ArmyTrail>, halfLength: number): number {
  const max = TRAIL_MAX + TRAIL_MAX_PER_LENGTH * halfLength;
  return s.lag / Math.sqrt(1 + (s.lag / max) ** 2); // soft cap, so it never stops abruptly
}

/**
 * Sideways offset of one figure.
 *
 * @param tail This frame's `tailOffset`.
 * @param behind How far the figure runs behind the army's middle (< 0 = in front).
 */
export function trailOffset(tail: number, behind: number, halfLength: number): number {
  if (!(behind > 0)) return 0;
  const share = Math.min(1, behind / Math.max(halfLength, MIN_HALF_LENGTH));
  return tail * share * Math.sqrt(share); // bends softly out of the straight front half
}
