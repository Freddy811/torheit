/**
 * The army gets squeezed while the player pushes it against the bridge's edge
 * and holds it there (#96): narrower, longer, and springing back afterwards.
 * Looks only; steering and collision never read it. Pure logic, frame-rate
 * independent, no allocations per frame.
 */
import type { SteeringState } from './steering.ts';

/** A damped spring: where it is and how fast it moves. */
export interface Spring {
  value: number;
  velocity: number;
}

export interface EdgeSqueeze {
  /** How far the player pushes past the edge, in track units (+ = right). Capped. */
  push: number;
  /** How squeezed the army is: 0 = not, 1 = fully; a bit below 0 while bouncing back. */
  amount: Spring;
  /** The same with the side as its sign. A spring of its own, so changing sides never jumps. */
  lean: Spring;
}

/** How the squeezed army is drawn. */
export interface SqueezeShape {
  /** Factors for the formation's width and length. */
  width: number;
  length: number;
  /** Sideways shift that keeps the outer side at the edge. */
  shiftX: number;
  /** Factors for every single figure; subtle, as this is all a lone soldier shows. */
  figureWidth: number;
  figureHeight: number;
}

/** Pushing this far past the edge (track units) squeezes fully; more is not remembered. */
export const FULL_PUSH = 0.8;
/** The squeeze has faded out this far from the edge (track units). */
export const EDGE_REACH = 0.4;
/** Shares of the width lost and the length gained when fully squeezed. */
export const NARROWING = 0.3;
export const LENGTHENING = 0.25;
const FIGURE_NARROWING = 0.14;
const FIGURE_STRETCH = 0.08;
/** Spring stiffness (1/s) and damping (1 = no bounce at all). */
const FREQUENCY = 16;
const DAMPING = 0.55;

export function createEdgeSqueeze(): EdgeSqueeze {
  return { push: 0, amount: { value: 0, velocity: 0 }, lean: { value: 0, velocity: 0 } };
}

export function createSqueezeShape(): SqueezeShape {
  return { width: 1, length: 1, shiftX: 0, figureWidth: 1, figureHeight: 1 };
}

export function resetEdgeSqueeze(s: EdgeSqueeze): void {
  s.push = 0;
  s.amount.value = s.amount.velocity = s.lean.value = s.lean.velocity = 0;
}

/**
 * Advances the squeeze by dt seconds; dt = 0 (pause) changes nothing.
 *
 * @param cutOff This frame's input beyond the edge, from `steerBy`.
 * @param held Whether the player still holds a finger, button or key.
 * @param halfWidth The steering limit, as in `SteeringConfig`.
 */
export function stepEdgeSqueeze(
  s: EdgeSqueeze,
  cutOff: number,
  held: boolean,
  steering: Readonly<SteeringState>,
  halfWidth: number,
  dt: number,
): void {
  if (!(dt > 0)) return;
  if (cutOff * s.push < 0) s.push = 0; // now pushing against the other edge
  s.push = Math.max(-FULL_PUSH, Math.min(FULL_PUSH, s.push + cutOff));
  // Steered clearly away: the next squeeze needs a new push.
  if (!held || nearEdge(s.push, steering.targetX, halfWidth) === 0) s.push = 0;

  // Only squeezed once the army itself has arrived at the edge.
  const goal = (s.push / FULL_PUSH) * nearEdge(s.push, steering.x, halfWidth);
  stepSpring(s.amount, Math.abs(goal), dt);
  stepSpring(s.lean, goal, dt);
}

/** 1 at the edge the push goes to, 0 from `EDGE_REACH` away from it. */
function nearEdge(push: number, x: number, halfWidth: number): number {
  const gap = halfWidth - Math.sign(push) * x;
  return Math.max(0, Math.min(1, 1 - gap / EDGE_REACH));
}

/** Exact solution of the damped spring for a goal that is constant during dt. */
function stepSpring(spring: Spring, goal: number, dt: number): void {
  const decay = DAMPING * FREQUENCY;
  const omega = FREQUENCY * Math.sqrt(1 - DAMPING * DAMPING);
  const e = spring.value - goal;
  const v = spring.velocity;
  const f = Math.exp(-decay * dt);
  const c = Math.cos(omega * dt);
  const n = Math.sin(omega * dt) / omega;
  spring.value = goal + f * (e * c + (v + decay * e) * n);
  spring.velocity = f * (v * c - (FREQUENCY * FREQUENCY * e + decay * v) * n);
}

/**
 * Writes the shape for a formation that reaches `formationHalfWidth` to each
 * side. At an edge its outermost figure there stays exactly where it was.
 */
export function squeezeShape(s: Readonly<EdgeSqueeze>, formationHalfWidth: number, out: SqueezeShape): void {
  const a = s.amount.value;
  out.width = 1 - NARROWING * a;
  out.length = 1 + LENGTHENING * a;
  out.shiftX = NARROWING * s.lean.value * formationHalfWidth;
  out.figureWidth = 1 - FIGURE_NARROWING * a;
  out.figureHeight = 1 + FIGURE_STRETCH * a;
}
