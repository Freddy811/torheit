/**
 * Gate arithmetic (GDD "Mechaniken > Tore").
 *
 * Pure logic: no DOM, no Three.js. The army is just a number here.
 */

export type GateOp = 'add' | 'sub' | 'mul' | 'div';

export interface Gate {
  readonly op: GateOp;
  /** The number shown on the gate. Must be a non-negative integer. */
  readonly value: number;
}

/**
 * Returns the army size after passing through a gate.
 *
 * - add: count + N
 * - sub: count − N, never below 0
 * - mul: count × N
 * - div: count ÷ N, rounded down; ÷0 leaves the army at 0
 *
 * The result is always a non-negative integer.
 */
export function applyGate(count: number, gate: Gate): number {
  assertCount(count, 'count');
  assertCount(gate.value, 'gate value');

  switch (gate.op) {
    case 'add':
      return count + gate.value;
    case 'sub':
      return Math.max(0, count - gate.value);
    case 'mul':
      return count * gate.value;
    case 'div':
      return gate.value === 0 ? 0 : Math.floor(count / gate.value);
  }
}

/** True for gates that are drawn blue (good), false for red (bad). */
export function isGoodGate(gate: Gate): boolean {
  return gate.op === 'add' || gate.op === 'mul';
}

/** Label shown on the gate, e.g. "+20", "−15", "×3", "÷4". */
export function gateLabel(gate: Gate): string {
  const symbol = { add: '+', sub: '−', mul: '×', div: '÷' }[gate.op];
  return `${symbol}${gate.value}`;
}

function assertCount(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`${name} must be a non-negative integer, got ${n}`);
  }
}
