import { describe, expect, it } from 'vitest';
import { applyGate, gateLabel, hitShootingGate, isGoodGate, type Gate, type ShootingGate } from './gates.ts';

const add = (value: number): Gate => ({ op: 'add', value });
const sub = (value: number): Gate => ({ op: 'sub', value });
const mul = (value: number): Gate => ({ op: 'mul', value });
const div = (value: number): Gate => ({ op: 'div', value });

describe('applyGate – GDD table examples', () => {
  it('12 through +20 → 32', () => expect(applyGate(12, add(20))).toBe(32));
  it('12 through −15 → 0 (level lost)', () => expect(applyGate(12, sub(15))).toBe(0));
  it('12 through ×3 → 36', () => expect(applyGate(12, mul(3))).toBe(36));
  it('12 through ÷4 → 3', () => expect(applyGate(12, div(4))).toBe(3));
});

describe('applyGate – GDD traps', () => {
  it('+50 vs ×3 at 30 soldiers: ×3 wins', () => {
    expect(applyGate(30, add(50))).toBe(80);
    expect(applyGate(30, mul(3))).toBe(90);
  });

  it('×5 at 2 soldiers loses to +20', () => {
    expect(applyGate(2, mul(5))).toBe(10);
    expect(applyGate(2, add(20))).toBe(22);
  });

  it('adding before multiplying beats the reverse', () => {
    const addThenMul = applyGate(applyGate(10, add(10)), mul(3));
    const mulThenAdd = applyGate(applyGate(10, mul(3)), add(10));
    expect(addThenMul).toBe(60);
    expect(mulThenAdd).toBe(40);
  });
});

describe('applyGate – edge cases', () => {
  it('subtraction stops exactly at 0', () => {
    expect(applyGate(5, sub(5))).toBe(0);
    expect(applyGate(0, sub(3))).toBe(0);
  });

  it('division rounds down', () => {
    expect(applyGate(7, div(2))).toBe(3);
    expect(applyGate(1, div(3))).toBe(0);
    expect(applyGate(9, div(3))).toBe(3);
  });

  it('÷0 leaves nothing, ×0 leaves nothing', () => {
    expect(applyGate(12, div(0))).toBe(0);
    expect(applyGate(12, mul(0))).toBe(0);
  });

  it('identity gates', () => {
    expect(applyGate(12, add(0))).toBe(12);
    expect(applyGate(12, sub(0))).toBe(12);
    expect(applyGate(12, mul(1))).toBe(12);
    expect(applyGate(12, div(1))).toBe(12);
  });

  it('an empty army stays empty', () => {
    expect(applyGate(0, mul(5))).toBe(0);
    expect(applyGate(0, div(2))).toBe(0);
  });

  it('rejects negative or fractional input', () => {
    expect(() => applyGate(-1, add(1))).toThrow(RangeError);
    expect(() => applyGate(1.5, add(1))).toThrow(RangeError);
    expect(() => applyGate(1, add(-1))).toThrow(RangeError);
    expect(() => applyGate(1, mul(2.5))).toThrow(RangeError);
  });
});

describe('shooting gate', () => {
  const start: ShootingGate = { op: 'shoot', value: -30, max: 40 };

  it('GDD example: starts at −30, 45 hits make it +15', () => {
    const gate = hitShootingGate(start, 45);
    expect(gate.value).toBe(15);
    expect(applyGate(12, gate)).toBe(27);
    expect(start.value).toBe(-30);
  });

  it('takes soldiers away while negative, never below 0', () => {
    expect(applyGate(50, start)).toBe(20);
    expect(applyGate(12, start)).toBe(0);
    expect(applyGate(12, hitShootingGate(start, 30))).toBe(12);
  });

  it('stops at its maximum', () => {
    expect(hitShootingGate(start, 70).value).toBe(40);
    expect(hitShootingGate(start, 5000).value).toBe(40);
  });

  it('turns from red to blue once it is above 0', () => {
    const shown = [29, 30, 31].map((hits) => hitShootingGate(start, hits)).map((g) => [gateLabel(g), isGoodGate(g)]);
    expect(shown).toEqual([
      ['−1', false],
      ['0', false],
      ['+1', true],
    ]);
  });
});

describe('gate presentation', () => {
  it('blue for + and ×, red for − and ÷', () => {
    expect(isGoodGate(add(1))).toBe(true);
    expect(isGoodGate(mul(2))).toBe(true);
    expect(isGoodGate(sub(1))).toBe(false);
    expect(isGoodGate(div(2))).toBe(false);
  });

  it('labels', () => {
    expect(gateLabel(add(20))).toBe('+20');
    expect(gateLabel(sub(15))).toBe('−15');
    expect(gateLabel(mul(3))).toBe('×3');
    expect(gateLabel(div(4))).toBe('÷4');
  });
});
