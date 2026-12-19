/**
 * Lateral steering with slight inertia (GDD "Steuerung und Kamera").
 *
 * The player sets a target position; the army eases towards it. Pure logic,
 * frame-rate independent.
 */

export interface SteeringState {
  /** Current lateral position of the army centre. */
  x: number;
  /** Where the player wants the army to be. */
  targetX: number;
}

export interface SteeringConfig {
  /** Half of the usable track width; x stays within [-halfWidth, halfWidth]. */
  halfWidth: number;
  /** How fast x catches up with targetX, in 1/s. Higher = snappier. */
  responsiveness: number;
}

/**
 * The game's slight inertia, in 1/s: 90 % of the way after 0.13 s. Enough to
 * smooth out the steps between input events, short enough to feel direct.
 */
export const STEER_RESPONSIVENESS = 18;

/** Keeps a lateral position within [-halfWidth, halfWidth]. */
export function clampToTrack(x: number, config: Pick<SteeringConfig, 'halfWidth'>): number {
  return Math.min(config.halfWidth, Math.max(-config.halfWidth, x));
}

/** Advances the steering by dt seconds (exponential smoothing). */
export function stepSteering(state: SteeringState, dt: number, config: SteeringConfig): void {
  state.targetX = clampToTrack(state.targetX, config);
  const t = 1 - Math.exp(-config.responsiveness * dt);
  state.x += (state.targetX - state.x) * t;
}
