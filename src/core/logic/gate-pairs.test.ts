import { describe, expect, it } from 'vitest';
import { hitShootingGate, type Gate, type ShootingGate } from './gates.ts';
import {
  createGateRun,
  currentGate,
  pickGate,
  pickGateSide,
  updateGatePairs,
  type GatePair,
} from './gate-pairs.ts';

const add = (value: number): Gate => ({ op: 'add', value });
const sub = (value: number): Gate => ({ op: 'sub', value });
const mul = (value: number): Gate => ({ op: 'mul', value });
const div = (value: number): Gate => ({ op: 'div', value });

const LEFT = -1.5;
const RIGHT = 1.5;

describe('pickGate', () => {
  const pair: GatePair = { distance: 10, left: add(5), right: mul(2) };

  it('chooses by lateral position, left is negative', () => {
    expect(pickGateSide(pair, LEFT)).toBe('left');
    expect(pickGateSide(pair, RIGHT)).toBe('right');
    expect(pickGate(pair, LEFT)).toBe(pair.left);
    expect(pickGate(pair, RIGHT)).toBe(pair.right);
  });

  it('the exact centre goes right, so there is always exactly one gate', () => {
    expect(pickGateSide(pair, 0)).toBe('right');
    expect(pickGateSide(pair, -0.0001)).toBe('left');
  });

  it('honours a shifted divider', () => {
    const shifted: GatePair = { ...pair, splitX: 1 };
    expect(pickGateSide(shifted, 0.5)).toBe('left');
    expect(pickGateSide(shifted, 1)).toBe('right');
  });
});

describe('updateGatePairs – crossing the gate line', () => {
  const pairs: GatePair[] = [{ distance: 10, left: add(20), right: mul(3) }];

  it('does nothing before the line', () => {
    const run = createGateRun({ count: 12 });
    expect(updateGatePairs(pairs, run, 0, 9.99, LEFT)).toEqual([]);
    expect(run.army.count).toBe(12);
  });

  it('applies exactly the gate on the army side', () => {
    const left = createGateRun({ count: 12 });
    const events = updateGatePairs(pairs, left, 9, 11, LEFT);
    expect(left.army.count).toBe(32);
    expect(events).toEqual([
      { type: 'gate', pairIndex: 0, side: 'left', gate: pairs[0]!.left, before: 12, after: 32 },
    ]);

    const right = createGateRun({ count: 12 });
    updateGatePairs(pairs, right, 9, 11, RIGHT);
    expect(right.army.count).toBe(36);
  });

  it('counts landing exactly on the line as crossing', () => {
    const run = createGateRun({ count: 12 });
    updateGatePairs(pairs, run, 9, 10, LEFT);
    expect(run.army.count).toBe(32);
  });

  it('works even when one big step jumps over the line', () => {
    const run = createGateRun({ count: 12 });
    updateGatePairs(pairs, run, 0, 100, RIGHT);
    expect(run.army.count).toBe(36);
  });

  it('does not fire when standing still or moving backwards', () => {
    const run = createGateRun({ count: 12 });
    expect(updateGatePairs(pairs, run, 10, 10, LEFT)).toEqual([]);
    expect(updateGatePairs(pairs, run, 11, 9, LEFT)).toEqual([]);
    expect(run.army.count).toBe(12);
  });
});

describe('updateGatePairs – each pair works at most once', () => {
  const pairs: GatePair[] = [{ distance: 10, left: add(20), right: mul(3) }];

  it('ignores later frames past the same line', () => {
    const run = createGateRun({ count: 12 });
    updateGatePairs(pairs, run, 9, 10.5, LEFT);
    updateGatePairs(pairs, run, 10.5, 11, LEFT);
    updateGatePairs(pairs, run, 11, 50, RIGHT);
    expect(run.army.count).toBe(32);
    expect(run.usedPairs.has(0)).toBe(true);
  });

  it('ignores crossing the same line again after moving back', () => {
    const run = createGateRun({ count: 12 });
    updateGatePairs(pairs, run, 9, 11, LEFT);
    updateGatePairs(pairs, run, 9, 11, RIGHT);
    expect(run.army.count).toBe(32);
  });
});

describe('updateGatePairs – several pairs', () => {
  it('applies pairs in track order, regardless of list order', () => {
    const pairs: GatePair[] = [
      { distance: 20, left: mul(3), right: div(2) },
      { distance: 10, left: add(10), right: sub(5) },
    ];
    const run = createGateRun({ count: 10 });
    const events = updateGatePairs(pairs, run, 0, 30, LEFT);
    // add first, then multiply: (10 + 10) × 3
    expect(run.army.count).toBe(60);
    expect(events.map((e) => e.pairIndex)).toEqual([1, 0]);
  });

  it('lets the army switch sides between pairs', () => {
    const pairs: GatePair[] = [
      { distance: 10, left: add(10), right: sub(5) },
      { distance: 20, left: div(2), right: mul(3) },
    ];
    const run = createGateRun({ count: 10 });
    updateGatePairs(pairs, run, 0, 15, LEFT);
    updateGatePairs(pairs, run, 15, 25, RIGHT);
    expect(run.army.count).toBe(60);
  });
});

describe('updateGatePairs – defeat', () => {
  it('army 0 after a gate raises the defeat event', () => {
    const pairs: GatePair[] = [{ distance: 10, left: sub(15), right: add(1) }];
    const run = createGateRun({ count: 12 });
    const events = updateGatePairs(pairs, run, 0, 11, LEFT);
    expect(run.army.count).toBe(0);
    expect(run.defeated).toBe(true);
    expect(events).toEqual([
      { type: 'gate', pairIndex: 0, side: 'left', gate: sub(15), before: 12, after: 0 },
      { type: 'defeat', pairIndex: 0 },
    ]);
  });

  it('÷ rounding down to 0 also loses', () => {
    const pairs: GatePair[] = [{ distance: 10, left: div(4), right: add(1) }];
    const run = createGateRun({ count: 3 });
    const events = updateGatePairs(pairs, run, 0, 11, LEFT);
    expect(events.at(-1)).toEqual({ type: 'defeat', pairIndex: 0 });
  });

  it('no defeat while the army survives', () => {
    const pairs: GatePair[] = [{ distance: 10, left: sub(11), right: add(1) }];
    const run = createGateRun({ count: 12 });
    const events = updateGatePairs(pairs, run, 0, 11, LEFT);
    expect(run.army.count).toBe(1);
    expect(run.defeated).toBe(false);
    expect(events.some((e) => e.type === 'defeat')).toBe(false);
  });

  it('stops applying gates after a defeat', () => {
    const pairs: GatePair[] = [
      { distance: 10, left: sub(50), right: sub(50) },
      { distance: 20, left: add(100), right: add(100) },
    ];
    const run = createGateRun({ count: 12 });
    const events = updateGatePairs(pairs, run, 0, 30, LEFT);
    expect(events.map((e) => e.type)).toEqual(['gate', 'defeat']);
    expect(run.army.count).toBe(0);
    expect(updateGatePairs(pairs, run, 30, 40, LEFT)).toEqual([]);
    expect(run.usedPairs.has(1)).toBe(false);
  });
});

describe('updateGatePairs – GDD traps', () => {
  it('+50 next to ×3 at 30 soldiers: ×3 brings 90, +50 only 80', () => {
    const pairs: GatePair[] = [{ distance: 10, left: add(50), right: mul(3) }];

    const greedy = createGateRun({ count: 30 });
    updateGatePairs(pairs, greedy, 0, 11, LEFT);
    expect(greedy.army.count).toBe(80);

    const smart = createGateRun({ count: 30 });
    updateGatePairs(pairs, smart, 0, 11, RIGHT);
    expect(smart.army.count).toBe(90);
  });

  it('×5 at 2 soldiers brings less than +20', () => {
    const pairs: GatePair[] = [{ distance: 10, left: mul(5), right: add(20) }];

    const greedy = createGateRun({ count: 2 });
    updateGatePairs(pairs, greedy, 0, 11, LEFT);
    expect(greedy.army.count).toBe(10);

    const smart = createGateRun({ count: 2 });
    updateGatePairs(pairs, smart, 0, 11, RIGHT);
    expect(smart.army.count).toBe(22);
    expect(greedy.army.count).toBeLessThan(smart.army.count);
  });
});

describe('updateGatePairs – one army, reused events array', () => {
  it('changes the army it was given in place', () => {
    const army = { count: 12, distance: 0, x: 0 };
    const run = createGateRun(army);
    updateGatePairs([{ distance: 10, left: add(20), right: mul(3) }], run, 9, 11, LEFT);
    expect(army.count).toBe(32);
  });

  it('clears and fills the given array instead of allocating one', () => {
    const pairs: GatePair[] = [{ distance: 10, left: add(1), right: add(2) }];
    const run = createGateRun({ count: 1 });
    const out = updateGatePairs(pairs, run, 0, 5, LEFT, []);
    expect(updateGatePairs(pairs, run, 5, 11, LEFT, out)).toBe(out);
    expect(out).toHaveLength(1);
    expect(updateGatePairs(pairs, run, 11, 12, LEFT, out)).toBe(out);
    expect(out).toHaveLength(0);
  });
});

describe('shooting gates in a run', () => {
  const shoot: ShootingGate = { op: 'shoot', value: -30, max: 40 };
  const pairs: GatePair[] = [
    { distance: 10, left: add(5), right: shoot },
    { distance: 20, left: shoot, right: shoot },
  ];

  it('apply their live value, each gate its own', () => {
    const run = createGateRun({ count: 100 }, pairs);
    expect(run.shooting.map((s) => [s.pairIndex, s.side])).toEqual([[0, 'right'], [1, 'left'], [1, 'right']]);
    run.shooting[0]!.gate = hitShootingGate(shoot, 45);
    expect(currentGate(pairs, run, 0, 'right')).toEqual({ op: 'shoot', value: 15, max: 40 });
    expect(currentGate(pairs, run, 0, 'left')).toBe(pairs[0]!.left);

    expect(updateGatePairs(pairs, run, 0, 25, RIGHT)).toMatchObject([
      { gate: { value: 15 }, before: 100, after: 115 },
      { gate: { value: -30 }, before: 115, after: 85 },
    ]);
    expect(shoot.value).toBe(-30); // the level data stays as it is for the next run
  });

  it('lose the level when they take the last soldier', () => {
    const run = createGateRun({ count: 30 }, pairs);
    expect(updateGatePairs(pairs, run, 0, 10, RIGHT).map((e) => e.type)).toEqual(['gate', 'defeat']);
  });

  it('need the pairs when the run is created', () => {
    expect(() => updateGatePairs(pairs, createGateRun({ count: 30 }), 0, 10, RIGHT)).toThrow(/createGateRun/);
  });
});
