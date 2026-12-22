import type { GameFlow } from './game-flow.ts';
import { MAX_STARS, totalStars } from './stars.ts';

/**
 * What the main menu (#101) shows. Pure logic, read by render/main-menu.ts.
 */
export interface MenuContent {
  /** Label of the big button. */
  play: string;
  /** Whether the shop is offered: only with progress, so the first start stays plain. */
  shop: boolean;
  /** Whether the level selection (#160) is offered: only with progress, too. */
  levels: boolean;
  /** All stars won of all there are, "★ 18 / 60" (#49); null without progress. */
  stars: string | null;
  /** Whether "Fortschritt zurücksetzen" is offered. */
  canReset: boolean;
  /** Whether the question before the reset is showing. */
  confirming: boolean;
}

/** The menu's content, or null when the flow is not in the menu. */
export function menuContent(flow: Pick<GameFlow, 'phase' | 'level' | 'levelCount' | 'hasProgress' | 'stars'>): MenuContent | null {
  if (flow.phase !== 'menu' && flow.phase !== 'confirmReset') return null;
  return {
    play: flow.hasProgress || flow.level > 0 ? `Weiter: Level ${flow.level + 1}` : 'Spielen',
    shop: flow.hasProgress,
    levels: flow.hasProgress,
    stars: flow.hasProgress ? `★ ${totalStars(flow.stars, flow.levelCount)} / ${flow.levelCount * MAX_STARS}` : null,
    canReset: flow.hasProgress,
    confirming: flow.phase === 'confirmReset',
  };
}
