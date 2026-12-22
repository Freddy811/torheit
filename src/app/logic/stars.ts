/**
 * Stars (#49, GDD "Core Loop und Level-Ablauf"): every level won gives 1 to 3,
 * and the best result of each level is kept. The sum will unlock skins (#50).
 *
 * How many a victory is worth, the mode decides (for the runner
 * modes/runner/logic/star-rating.ts); this file only keeps and counts them.
 *
 * Pure logic: no DOM, no Three.js.
 */

export const MAX_STARS = 3;

/** Best stars per level (0-based index as key); a level that is missing has none. */
export type StarCounts = Readonly<Record<string, number>>;

/** `stars` with the result of `level` in it. A worse one than before changes nothing. */
export function addStars(stars: StarCounts, level: number, won: number): StarCounts {
  return { ...stars, [level]: Math.max(stars[level] ?? 0, won) };
}

/** All stars of the first `levelCount` levels together. */
export function totalStars(stars: StarCounts, levelCount: number): number {
  let total = 0;
  for (let level = 0; level < levelCount; level++) total += stars[level] ?? 0;
  return total;
}
