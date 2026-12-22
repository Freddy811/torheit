/**
 * The level selection (#160): which levels are open and what the screen shows.
 * Pure logic, read by render/level-select.ts.
 */

import type { GameFlow } from './game-flow.ts';
import { MAX_STARS, totalStars, type StarCounts } from './stars.ts';

/** Six rows of five: as many as fit on the phone without scrolling. */
export const LEVELS_PER_PAGE = 30;

/** The page (0-based) that has `level` on it. */
export function pageOf(level: number): number {
  return Math.floor(level / LEVELS_PER_PAGE);
}

/**
 * The furthest open level: the one to continue with, or the one after the last
 * level won. They differ once the game has started over after the last level.
 */
export function furthestLevel(current: number, stars: StarCounts, levelCount: number): number {
  let furthest = current;
  for (let level = 0; level < levelCount; level++) if ((stars[level] ?? 0) > 0) furthest = Math.max(furthest, level + 1);
  return Math.min(furthest, levelCount - 1);
}

export interface LevelTile {
  /** 0-based. */
  level: number;
  /** Best stars, 0 if not won yet. */
  stars: number;
  /** `current` is the level the big button of the menu continues with. */
  state: 'open' | 'current' | 'locked';
}

export interface LevelSelectContent {
  /** "Level", with more than one page "Level 1–30". */
  title: string;
  /** All stars won of all there are, "★ 18 / 60". */
  stars: string;
  tiles: LevelTile[];
  /** Whether there are pages at all; then `back` and `forward` say which way they go on. */
  paged: boolean;
  back: boolean;
  forward: boolean;
}

/** The selection's content, or null when the flow is not there. */
export function levelSelectContent(
  flow: Pick<GameFlow, 'phase' | 'level' | 'levelCount' | 'stars' | 'levelPage'>,
): LevelSelectContent | null {
  if (flow.phase !== 'levels') return null;
  const first = flow.levelPage * LEVELS_PER_PAGE;
  const end = Math.min(first + LEVELS_PER_PAGE, flow.levelCount);
  const furthest = furthestLevel(flow.level, flow.stars, flow.levelCount);
  const paged = flow.levelCount > LEVELS_PER_PAGE;
  return {
    title: paged ? `Level ${first + 1}–${end}` : 'Level',
    stars: `★ ${totalStars(flow.stars, flow.levelCount)} / ${flow.levelCount * MAX_STARS}`,
    tiles: Array.from({ length: end - first }, (_, i) => {
      const level = first + i;
      const state = level === flow.level ? 'current' : level <= furthest ? 'open' : 'locked';
      return { level, stars: flow.stars[level] ?? 0, state };
    }),
    paged,
    back: first > 0,
    forward: end < flow.levelCount,
  };
}

/** What a screen reader says for a tile. */
export function tileLabel({ level, stars, state }: LevelTile): string {
  const name = `Level ${level + 1}`;
  if (state === 'locked') return `${name}, gesperrt`;
  return stars > 0 ? `${name}, ${stars} von ${MAX_STARS} Sternen` : `${name}, neu`;
}
