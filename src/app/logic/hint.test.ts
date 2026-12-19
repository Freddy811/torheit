import { describe, expect, it } from 'vitest';
import { memoryProgressStore } from './game-flow.ts';
import { HINT_TIME, createHint, resetHint, updateHint } from './hint.ts';

describe('one-time hint', () => {
  it('shows when it is due, for its time, and not again', () => {
    const hint = createHint('a', memoryProgressStore());
    updateHint(hint, 0.1, false);
    expect(hint.left).toBe(0);
    updateHint(hint, 0.1, true);
    expect(hint.left).toBe(HINT_TIME);
    updateHint(hint, HINT_TIME / 2, true);
    expect(hint.left).toBeCloseTo(HINT_TIME / 2);
    updateHint(hint, HINT_TIME, true);
    updateHint(hint, 0.1, true);
    expect(hint.left).toBe(0);
  });

  it('stands still while the game clock does (pause)', () => {
    const hint = createHint('a', memoryProgressStore());
    updateHint(hint, 0, true);
    updateHint(hint, 0, true);
    expect(hint.left).toBe(HINT_TIME);
  });

  it('is gone in the next level and on the next visit', () => {
    const store = memoryProgressStore();
    const hint = createHint('a', store);
    updateHint(hint, 0.1, true);
    resetHint(hint);
    updateHint(hint, 0.1, true);
    expect(hint.left).toBe(0);
    const again = createHint('a', store);
    updateHint(again, 0.1, true);
    expect(again.left).toBe(0);
  });

  it('comes back once the progress has been reset', () => {
    const store = memoryProgressStore();
    const hint = createHint('a', store);
    updateHint(hint, 0.1, true);
    store.clear();
    resetHint(hint);
    updateHint(hint, 0.1, true);
    expect(hint.left).toBe(HINT_TIME);
  });
});
