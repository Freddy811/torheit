import { describe, expect, it } from 'vitest';
import { createGameFlow, endLevel, enterFinale, finishStairs, pause, startLevel, updateFlow } from './game-flow.ts';
import { hudState } from './hud.ts';
import { memoryProgressStore } from './save.ts';

describe('hudState', () => {
  it('shows nothing on the start screen', () => {
    const flow = createGameFlow(10, memoryProgressStore({ level: 4 }));
    expect(hudState(flow)).toEqual({ level: null, pauseButton: false });
  });

  it('shows the 1-based level number and the pause button during the run and the finale', () => {
    const flow = createGameFlow(10, memoryProgressStore({ level: 4 }));
    startLevel(flow);
    expect(hudState(flow)).toEqual({ level: 'Level 5', pauseButton: true });
    enterFinale(flow);
    expect(hudState(flow)).toEqual({ level: 'Level 5', pauseButton: true });
  });

  it('keeps the level number but drops the button while paused', () => {
    const flow = createGameFlow(10, memoryProgressStore());
    startLevel(flow);
    pause(flow);
    expect(hudState(flow)).toEqual({ level: 'Level 1', pauseButton: false });
  });

  it('shows nothing on the result screen', () => {
    const flow = createGameFlow(10, memoryProgressStore());
    startLevel(flow);
    endLevel(flow, 'victory', 3);
    updateFlow(flow, 5, true);
    expect(hudState(flow)).toEqual({ level: 'Level 1', pauseButton: true }); // on the bonus stairs
    finishStairs(flow);
    expect(flow.phase).toBe('result');
    expect(hudState(flow)).toEqual({ level: null, pauseButton: false });
  });
});
