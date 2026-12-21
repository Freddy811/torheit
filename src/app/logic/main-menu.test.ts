import { describe, expect, it } from 'vitest';
import { menuContent } from './main-menu.ts';

describe('menuContent', () => {
  it('offers to play, but neither shop nor reset, without progress', () => {
    expect(menuContent({ phase: 'menu', level: 0, hasProgress: false })).toEqual({
      play: 'Spielen',
      shop: false,
      canReset: false,
      confirming: false,
    });
  });

  it('offers to continue at the saved level (1-based), the shop and to reset', () => {
    expect(menuContent({ phase: 'menu', level: 2, hasProgress: true })).toEqual({
      play: 'Weiter: Level 3',
      shop: true,
      canReset: true,
      confirming: false,
    });
  });

  it('shows the question while a reset waits for its answer', () => {
    expect(menuContent({ phase: 'confirmReset', level: 2, hasProgress: true })?.confirming).toBe(true);
  });

  it('is gone outside the menu', () => {
    for (const phase of ['start', 'run', 'finale', 'paused', 'result', 'shop'] as const) {
      expect(menuContent({ phase, level: 2, hasProgress: true })).toBeNull();
    }
  });
});
