/**
 * Obstacles (GDD "Mechaniken > Hindernisse", #31): saw blade, hammer, abyss
 * and roller. They take the soldiers that touch them and push the army
 * sideways. They cannot be destroyed, and shots pass over them.
 *
 * Every obstacle is a rectangle on the ground. Where it is depends on the
 * time alone (`obstacleRect`), so it moves the same at any frame rate and the
 * view can ask for any moment:
 *
 * - saw: slides from side to side (`travel` to each side of `x`)
 * - hammer: stays in place and only hurts while its head is down (`hammerLift`)
 * - abyss: a hole, does not move
 * - roller: rolls back and forth along the track (`travel` around `z`)
 *
 * The rule for losses: whoever is touched falls, at most once per obstacle.
 * The army is only a number and a position, so the places of its formation
 * (formation.ts, one per drawn figure) stand in for the soldiers. Up to
 * `MAX_FIGURES` soldiers each place is one soldier; above, each place stands
 * for an equal share of them. The loss is therefore the share of the formation
 * that the obstacle overlaps while the army passes, for small and big armies
 * alike, and steering away in time saves everyone not touched yet.
 *
 * Places stay empty until the obstacle is passed: survivors do not move into
 * them and get caught in turn, however long the obstacle is.
 *
 * Vehicles (#29): helicopters fly over obstacles. A tank is touched where it
 * drives (`tankOffset`) and is then gone with all it counts for.
 *
 * Pure logic: no DOM, no Three.js. Coordinates as in `army.ts`.
 */

import type { Army } from './army.ts';
import { rectsOverlap, type TrackRect } from './collision.ts';
import { MAX_FIGURES, type Formation } from './formation.ts';
import { swingCycle, swingShift } from './swing.ts';
import { TANK_LENGTH, TANK_WIDTH, soldierCount, tankOffset, type Vehicle } from './vehicles.ts';

export type ObstacleKind = 'saw' | 'hammer' | 'abyss' | 'roller';

/** An obstacle as placed on the track (level data). */
export interface Obstacle {
  readonly kind: ObstacleKind;
  /** Forward centre; for a roller the middle of its way. */
  readonly z: number;
  /** Lateral centre; for a saw the middle of its way. */
  readonly x: number;
  readonly width: number;
  readonly depth: number;
  /** How far a saw or roller moves to each side of its centre. 0 for the others. */
  readonly travel: number;
  /** Seconds for a saw or roller to go there and back, or between two strikes of a hammer. */
  readonly period: number;
  /** Share of the period by which it is ahead at time 0: a hammer with 0 strikes right then. */
  readonly phase: number;
}

type Shape = Pick<Obstacle, 'width' | 'depth' | 'travel' | 'period'>;

/** Size and movement of each kind where the level says nothing else. */
export const OBSTACLE_DEFAULTS: Readonly<Record<ObstacleKind, Shape>> = {
  saw: { width: 1.2, depth: 0.3, travel: 0.4, period: 1.6 },
  hammer: { width: 1.8, depth: 1.8, travel: 0, period: 1.2 },
  abyss: { width: 2, depth: 4, travel: 0, period: 1 },
  roller: { width: 2, depth: 1, travel: 2, period: 3 },
};

/** A figure's body reaches this far around its place (its widest part, render/figure.ts). */
export const FIGURE_RADIUS = 0.17;

/** A hammer's cycle: it lies on the ground for the first part, then rises, hangs and falls during the last. */
const HAMMER_DOWN = 0.3;
const HAMMER_UP = 0.6;
const HAMMER_FALL = 0.9;

/** How high a hammer's head is at `time`: 0 = on the ground (it hurts), 1 = all the way up. 0 for other kinds. */
export function hammerLift(o: Obstacle, time: number): number {
  if (o.kind !== 'hammer') return 0;
  const c = swingCycle(o, time);
  if (c < HAMMER_DOWN) return 0;
  if (c < HAMMER_UP) return (c - HAMMER_DOWN) / (HAMMER_UP - HAMMER_DOWN);
  if (c < HAMMER_FALL) return 1;
  const fall = (c - HAMMER_FALL) / (1 - HAMMER_FALL);
  return 1 - fall * fall; // faster and faster
}

/** How far a saw (sideways) or roller (forwards) is from its centre at `time`. 0 for the others. */
export function obstacleShift(o: Obstacle, time: number): number {
  return swingShift(o.travel, o, time);
}

/** The ground the obstacle covers at `time`. */
export function obstacleRect(o: Obstacle, time: number): TrackRect {
  const shift = obstacleShift(o, time);
  return {
    x: o.kind === 'roller' ? o.x : o.x + shift,
    distance: o.kind === 'roller' ? o.z + shift : o.z,
    width: o.width,
    depth: o.depth,
  };
}

/** All the ground the obstacle ever covers. */
export function obstacleReach(o: Obstacle): TrackRect {
  const along = o.kind === 'roller';
  return {
    x: o.x,
    distance: o.z,
    width: o.width + (along ? 0 : 2 * o.travel),
    depth: o.depth + (along ? 2 * o.travel : 0),
  };
}

/** True if a figure at (x, distance) is touched by an obstacle covering `rect`. */
export function touchesFigure(rect: TrackRect, x: number, distance: number): boolean {
  return distanceFrom(rect, x, distance) <= FIGURE_RADIUS;
}

/**
 * How far outside of `rect` a figure at (x, distance) is, along the axis where
 * it is furthest; below 0 inside, at most `FIGURE_RADIUS` if it is touched.
 */
export function distanceFrom(rect: TrackRect, x: number, distance: number): number {
  return Math.max(Math.abs(x - rect.x) - rect.width / 2, Math.abs(distance - rect.distance) - rect.depth / 2);
}

/** Runtime state of one obstacle and the army passing it. */
export interface ObstacleState {
  readonly obstacle: Obstacle;
  /** All the ground it ever covers (`obstacleReach`). */
  readonly reach: TrackRect;
  /** `ahead`: not reached yet, `passing`: some of the army is beside it, `passed`: it does nothing any more. */
  status: 'ahead' | 'passing' | 'passed';
  /** Places of the formation in use while passing: the army's own and those emptied here. */
  places: number;
  /** Places still taken. */
  alive: number;
  /** 1 for every place emptied by this obstacle. */
  readonly fallen: Uint8Array;
}

export function createObstacleState(obstacle: Obstacle): ObstacleState {
  if (!(obstacle.width > 0) || !(obstacle.depth > 0) || !(obstacle.period > 0) || !(obstacle.travel >= 0)) {
    throw new RangeError('obstacle width, depth and period must be positive, travel non-negative');
  }
  return { obstacle, reach: obstacleReach(obstacle), status: 'ahead', places: 0, alive: 0, fallen: new Uint8Array(MAX_FIGURES) };
}

const place = { x: 0, z: 0 };

/**
 * One logic step: takes the soldiers and tanks the obstacle touches at `time`
 * from `army.count` (tanks from `army.vehicles`, too) and returns how much that
 * was. Call it with steps of fixed length. The soldiers stand in the formation
 * without the vehicles.
 */
export function stepObstacle(
  state: ObstacleState,
  army: Army,
  time: number,
  formation: Formation,
): number {
  const { obstacle, reach, fallen } = state;
  if (state.status === 'passed') return 0;
  const ground = soldierCount(army);
  const room = reach.depth / 2 + FIGURE_RADIUS;
  if (state.status === 'ahead') {
    if (army.distance + reachAlong(army.vehicles, formation.halfLength(ground)) < reach.distance - room) return 0;
    state.status = 'passing';
  }

  // The army may have changed elsewhere (a gate, a fight): it grows and
  // shrinks at the outside, places emptied here stay empty.
  while (state.alive < ground && state.places < MAX_FIGURES) if (!fallen[state.places++]) state.alive++;
  while (state.alive > ground) if (!fallen[--state.places]) state.alive--;

  const size = Math.max(state.places, ground);
  if (army.distance - reachAlong(army.vehicles, formation.halfLength(size)) > reach.distance + room) {
    state.status = 'passed';
    return 0;
  }
  if (hammerLift(obstacle, time) > 0) return 0;

  const rect = obstacleRect(obstacle, time);
  const tanks = hitTanks(rect, army, formation.halfLength(size));
  const before = state.alive;
  for (let i = 0; i < state.places; i++) {
    if (fallen[i]) continue;
    formation.offset(i, size, place);
    // As drawn: the front of the formation has the smallest z.
    if (!touchesFigure(rect, army.x + place.x, army.distance - place.z)) continue;
    fallen[i] = 1;
    state.alive--;
  }
  if (state.alive === before) return tanks;
  // Never rounds to 0 while a place is taken, as there is at least one soldier per place.
  const lost = ground - Math.round((ground * state.alive) / before);
  army.count -= lost;
  return lost + tanks;
}

/** How far soldiers (`halfLength`) and tanks reach ahead of and behind the army's centre. */
function reachAlong(vehicles: readonly Vehicle[], halfLength: number): number {
  for (let i = 0; i < vehicles.length; i++) {
    if (vehicles[i]!.kind === 'tank') return Math.max(halfLength, tankOffset(0, halfLength) + TANK_LENGTH / 2);
  }
  return halfLength;
}

const tank = { x: 0, distance: 0, width: TANK_WIDTH, depth: TANK_LENGTH };

/** Takes the tanks touched by an obstacle covering `rect` out of the army and returns what they counted for. */
function hitTanks(rect: TrackRect, army: Army, halfLength: number): number {
  const { vehicles } = army;
  let lost = 0;
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i]!;
    if (v.kind !== 'tank') continue;
    tank.x = army.x;
    tank.distance = army.distance + tankOffset(v.slot, halfLength);
    if (!rectsOverlap(tank, rect)) continue;
    lost += v.strength;
    vehicles.splice(i, 1);
  }
  army.count -= lost;
  return lost;
}
