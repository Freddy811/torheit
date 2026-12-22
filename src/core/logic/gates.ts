/**
 * Gate arithmetic (GDD "Mechaniken > Tore").
 *
 * Pure logic: no DOM, no Three.js. The army is just a number here.
 */

import { WEAPONS, type WeaponId } from './weapons.ts';

/** Gates whose number never changes. */
export interface FixedGate {
  readonly op: 'add' | 'sub' | 'mul' | 'div';
  /** The number shown on the gate. Must be a non-negative integer. */
  readonly value: number;
}

/**
 * A shooting gate ("Schießtor"): starts negative, every hit raises it by 1
 * until it is at `max`. The gate on the track holds the start value; during a
 * run `currentGate` (gate-pairs.ts) gives the same gate with its live value.
 */
export interface ShootingGate {
  readonly op: 'shoot';
  /** Signed integer: soldiers added (> 0) or taken away (< 0). */
  readonly value: number;
  /** The value never rises above this integer. */
  readonly max: number;
}

/**
 * A weapon gate ("Waffentor", #26): changes the army's weapon instead of its
 * size. Whoever runs through it carries `weapon` from then on, or a stage
 * higher if they had it already (`passWeaponGate`); the number of soldiers stays the same.
 */
export interface WeaponGate {
  readonly op: 'weapon';
  readonly weapon: WeaponId;
}

/** Gates that change the number of soldiers: all but the weapon gate. The level generator builds only these. */
export type CountGate = FixedGate | ShootingGate;
export type Gate = CountGate | WeaponGate;
export type GateOp = Gate['op'];

/** The shooting gate after `hits` more hits: +1 each, whatever their damage, up to its maximum. */
export function hitShootingGate(gate: ShootingGate, hits: number): ShootingGate {
  assertCount(hits, 'hits');
  return { ...gate, value: Math.max(gate.value, Math.min(gate.max, gate.value + hits)) };
}

/**
 * Returns the army size after passing through a gate.
 *
 * - add: count + N
 * - sub: count − N, never below 0
 * - mul: count × N
 * - div: count ÷ N, rounded down; ÷0 leaves the army at 0
 * - shoot: count + value as it stands (negative takes soldiers away), never below 0
 * - weapon: count unchanged (the gate changes the weapon instead)
 *
 * The result is always a non-negative integer.
 */
export function applyGate(count: number, gate: Gate): number {
  assertCount(count, 'count');
  if (gate.op === 'weapon') return count;
  if (gate.op === 'shoot') {
    if (!Number.isInteger(gate.value)) throw new RangeError(`gate value must be an integer, got ${gate.value}`);
    return Math.max(0, count + gate.value);
  }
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

/**
 * True for gates that are drawn blue (good), false for red (bad). A shooting
 * gate turns blue above 0. A weapon gate takes nobody away: true (the view
 * gives it a colour of its own).
 */
export function isGoodGate(gate: Gate): boolean {
  if (gate.op === 'weapon') return true;
  if (gate.op === 'shoot') return gate.value > 0;
  return gate.op === 'add' || gate.op === 'mul';
}

/** Label shown on the gate, e.g. "+20", "−15", "×3", "÷4"; a shooting gate at 0 shows "0", a weapon gate its weapon ("SCHROT"). */
export function gateLabel(gate: Gate): string {
  if (gate.op === 'weapon') return WEAPONS[gate.weapon].label;
  if (gate.op === 'shoot') {
    const sign = gate.value > 0 ? '+' : gate.value < 0 ? '−' : '';
    return `${sign}${Math.abs(gate.value)}`;
  }
  const symbol = { add: '+', sub: '−', mul: '×', div: '÷' }[gate.op];
  return `${symbol}${gate.value}`;
}

function assertCount(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`${name} must be a non-negative integer, got ${n}`);
  }
}
