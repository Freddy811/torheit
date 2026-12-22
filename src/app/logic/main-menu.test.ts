import { describe, expect, it } from 'vitest';
import { menuContent } from './main-menu.ts';

const FLOW = { phase: 'menu', level: 2, levelCount: 20, hasProgress: true, stars: { 0: 1, 1: 3 } } as const;

describe('menuContent', () => {
  it('offers to play, but neither levels, shop nor reset, without progress', () => {
    expect(menuContent({ ...FLOW, level: 0, hasProgress: false, stars: {} })).toEqual({
      play: 'Spielen',
      shop: false,
      levels: false,
      stars: null,
      canReset: false,
      confirming: false,
    });
  });

  it('offers to continue at the saved level (1-based), the levels, the shop and to reset', () => {
    expect(menuContent(FLOW)).toEqual({
      play: 'Weiter: Level 3',
      shop: true,
      levels: true,
      stars: '★ 4 / 60',
      canReset: true,
      confirming: false,
    });
  });

  it('shows the question while a reset waits for its answer', () => {
    expect(menuContent({ ...FLOW, phase: 'confirmReset' })?.confirming).toBe(true);
  });

  it('counts the stars of all levels there are', () => {
    expect(menuContent({ ...FLOW, level: 18, stars: { 0: 3, 1: 1, 25: 3 } })?.stars).toBe('★ 4 / 60');
  });

  it('is gone outside the menu', () => {
    for (const phase of ['start', 'run', 'finale', 'paused', 'result', 'shop', 'levels'] as const) {
      expect(menuContent({ ...FLOW, phase })).toBeNull();
    }
  });
});
