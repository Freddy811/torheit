/**
 * Help after defeats (#40, GDD "Schwierigkeitskurve"): whoever keeps losing
 * the same level meets smaller hordes there, until they win it. It does
 * nothing before the third defeat, so the game gets no easier for the others.
 *
 * Hordes and not the boss: most wrong routes end before the boss, so fewer
 * boss HP would hardly turn a defeat into a victory (measured in #40).
 *
 * The game flow counts and saves the defeats, the mode makes its hordes
 * smaller when it sets up a level.
 *
 * Pure logic: no DOM, no Three.js.
 */

export interface DefeatHelpRules {
  /** Defeats in the same level before there is any help. */
  readonly from: number;
  /** Percent the hordes shrink with that defeat and with every further one. */
  readonly perDefeat: number;
  /** Never more percent than this. */
  readonly max: number;
}

export const DEFEAT_HELP: DefeatHelpRules = { from: 3, perDefeat: 5, max: 20 };

/**
 * Whether defeats count while replaying a level already won (#160). They do
 * not: nobody is stuck there, and losing on purpose would make 3 stars easier.
 */
export const REPLAY_DEFEATS_COUNT: boolean = false;

/** Defeats per level (0-based index as key) since its last victory; a level that is missing has none. */
export type DefeatCounts = Readonly<Record<string, number>>;

/** Percent by which the hordes of `level` are smaller, 0 without help. */
export function hordeCut(defeats: DefeatCounts, level: number, rules: DefeatHelpRules = DEFEAT_HELP): number {
  const helped = (defeats[level] ?? 0) - rules.from + 1;
  return helped > 0 ? Math.min(rules.max, helped * rules.perDefeat) : 0;
}

export function addDefeat(defeats: DefeatCounts, level: number): DefeatCounts {
  return { ...defeats, [level]: (defeats[level] ?? 0) + 1 };
}

export function clearDefeats(defeats: DefeatCounts, level: number): DefeatCounts {
  const { [level]: _, ...others } = defeats;
  return others;
}
