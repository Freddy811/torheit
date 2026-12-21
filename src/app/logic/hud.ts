import type { GameFlow } from './game-flow.ts';

/**
 * What the in-run HUD shows (GDD "Look & Feel": level number on top, pause
 * top right, nothing else during the run but a one-time hint, see hint.ts). Pure logic, read by render/hud.ts.
 *
 * - menu: nothing
 * - start: nothing (the start screen names the level itself)
 * - run / finale / stairs: level number and pause button
 * - paused: level number; the pause screen takes the button's place
 * - result: nothing (the result screen names the level)
 * - shop: nothing
 */
export interface HudState {
  /** "Level 3", or null when the level number is hidden. */
  level: string | null;
  pauseButton: boolean;
}

export function hudState(flow: Pick<GameFlow, 'phase' | 'level'>): HudState {
  const running = flow.phase === 'run' || flow.phase === 'finale' || flow.phase === 'stairs';
  return {
    level: running || flow.phase === 'paused' ? `Level ${flow.level + 1}` : null,
    pauseButton: running,
  };
}
