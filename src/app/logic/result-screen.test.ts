import { describe, expect, it } from 'vitest';
import {
  createGameFlow,
  endLevel,
  finishStairs,
  startLevel,
  updateFlow,
  type GameFlow,
  type Outcome,
} from './game-flow.ts';
import {
  CONTINUE_DELAY,
  DEFEAT_QUIPS,
  canContinue,
  continueHint,
  createContinueGate,
  defeatQuip,
  formatCount,
  helpLine,
  resultContent,
  stepContinueGate,
  victoryQuip,
} from './result-screen.ts';
import { memoryProgressStore } from './save.ts';

/** A flow that played `level` (0-based) to the result with this outcome. */
function ended(outcome: Outcome, armyLeft: number, level = 0): GameFlow {
  const flow = createGameFlow(10, memoryProgressStore());
  flow.level = level;
  startLevel(flow);
  endLevel(flow, outcome, armyLeft);
  updateFlow(flow, 1, true);
  finishStairs(flow);
  expect(flow.phase).toBe('result');
  return flow;
}

describe('resultContent', () => {
  it('tells about the help from the third defeat in a level on, instead of the quip', () => {
    const quips = [2, 3, 6].map((defeats) => {
      const flow = createGameFlow(10, memoryProgressStore({ level: 4, defeats: { 4: defeats - 1 } }));
      startLevel(flow);
      endLevel(flow, 'defeat', 0);
      updateFlow(flow, 1, true);
      return resultContent(flow)!.quip;
    });
    expect(quips).toEqual([defeatQuip(4), helpLine(5), helpLine(20)]);
    expect(helpLine(5)).toBe('Die Horden werden müde: 5\u00a0% kleiner.');
  });

  it('is null outside the result phase', () => {
    const flow = createGameFlow(3, memoryProgressStore());
    expect(resultContent(flow)).toBeNull();
    startLevel(flow);
    expect(resultContent(flow)).toBeNull();
    endLevel(flow, 'victory', 5); // outcome known, screen not settled yet
    expect(resultContent(flow)).toBeNull();
  });

  it('shows the level number, the army left and "Weiter" after a victory', () => {
    const c = resultContent(ended('victory', 42, 2))!;
    expect(c.outcome).toBe('victory');
    expect(c.title).toBe('Sieg!');
    expect(c.levelLine).toBe('Level 3 geschafft');
    expect(c.army).toBe('42');
    expect(c.armyLabel).toBe('Soldaten übrig');
    expect(c.action).toBe('Weiter');
    expect(c.quip).toBe(victoryQuip(42));
  });

  it('shows the coins won, the multiplier and all coins in hand after a victory', () => {
    const flow = createGameFlow(10, memoryProgressStore({ level: 2, coins: 1030 }));
    startLevel(flow);
    endLevel(flow, 'victory', 42, 3);
    updateFlow(flow, 1, true);
    finishStairs(flow);
    expect(resultContent(flow)).toMatchObject({ coins: '+210', coinsLine: 'Treppe ×3 · Gesamt 1.240' });
  });

  it('shows the stars of this victory, not the best ones, and none after a defeat', () => {
    const flow = createGameFlow(10, memoryProgressStore({ level: 2, stars: { 2: 3 } }));
    startLevel(flow);
    endLevel(flow, 'victory', 42, 3, 2);
    updateFlow(flow, 1, true);
    finishStairs(flow);
    expect(resultContent(flow)!.stars).toBe(2);
    expect(resultContent(ended('defeat', 0))!.stars).toBeNull();
  });

  it('uses the singular for one soldier', () => {
    const c = resultContent(ended('victory', 1))!;
    expect(c.army).toBe('1');
    expect(c.armyLabel).toBe('Soldat übrig');
  });

  it('shows the level and "Nochmal" after a defeat, no army number', () => {
    const c = resultContent(ended('defeat', 0, 4))!;
    expect(c.outcome).toBe('defeat');
    expect(c.title).toBe('Niederlage');
    expect(c.levelLine).toBe('Level 5');
    expect(c.army).toBeNull();
    expect(c.coins).toBeNull();
    expect(c.action).toBe('Nochmal');
    expect(c.quip).toBe(defeatQuip(4));
  });
});

describe('quips', () => {
  it('grow with the army left after a victory', () => {
    const lines = [1, 2, 10, 100, 1000].map(victoryQuip);
    expect(new Set(lines).size).toBe(lines.length);
    expect(victoryQuip(9)).toBe(victoryQuip(2));
    expect(victoryQuip(99_999)).toBe(victoryQuip(1000));
  });

  it('rotate through the defeat lines by level and stay fixed for a level', () => {
    expect(defeatQuip(0)).toBe(DEFEAT_QUIPS[0]);
    expect(defeatQuip(1)).not.toBe(defeatQuip(0));
    expect(defeatQuip(DEFEAT_QUIPS.length + 1)).toBe(defeatQuip(1));
    expect(defeatQuip(-1)).toBe(DEFEAT_QUIPS[DEFEAT_QUIPS.length - 1]);
  });

  it('stay short enough for one or two lines on a phone', () => {
    for (const line of [...DEFEAT_QUIPS, ...[1, 2, 10, 100, 1000].map(victoryQuip)]) {
      expect(line.length).toBeLessThanOrEqual(64);
    }
  });
});

describe('continueHint', () => {
  it('names tapping on touch screens and click or space bar otherwise', () => {
    expect(continueHint(true)).toMatch(/Tippen/);
    expect(continueHint(false)).toMatch(/Klick/);
    expect(continueHint(false)).toMatch(/Leertaste/);
  });
});

describe('formatCount', () => {
  it('uses German thousands separators and never goes negative', () => {
    expect(formatCount(7)).toBe('7');
    expect(formatCount(25000)).toBe('25.000');
    expect(formatCount(-3)).toBe('0');
    expect(formatCount(12.7)).toBe('12');
  });
});

describe('continue gate', () => {
  it('opens only after the result has been shown for CONTINUE_DELAY', () => {
    const gate = createContinueGate();
    expect(canContinue(gate)).toBe(false);
    stepContinueGate(gate, CONTINUE_DELAY / 2, true);
    expect(canContinue(gate)).toBe(false);
    stepContinueGate(gate, CONTINUE_DELAY / 2, true);
    expect(canContinue(gate)).toBe(true);
  });

  it('closes again as soon as the result is gone', () => {
    const gate = createContinueGate();
    stepContinueGate(gate, CONTINUE_DELAY, true);
    stepContinueGate(gate, 1 / 60, false);
    expect(canContinue(gate)).toBe(false);
    expect(gate.shownFor).toBe(0);
  });

  it('ignores negative frame times', () => {
    const gate = createContinueGate();
    stepContinueGate(gate, -5, true);
    expect(gate.shownFor).toBe(0);
  });
});
