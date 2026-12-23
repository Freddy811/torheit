import { describe, expect, it } from 'vitest';
import { createArmy, type Army } from './army.ts';
import { TANK_WIDTH, addTank } from './tanks.ts';
import { FORMATION_SPACING, formationFor } from './formation.ts';
import {
  OBSTACLE_DEFAULTS,
  createObstacleState,
  hammerLift,
  obstacleReach,
  obstacleRect,
  stepObstacle,
  type Obstacle,
  type ObstacleKind,
} from './obstacles.ts';

const FORMATION = formationFor(FORMATION_SPACING, 2.2);
const STEP = 1 / 240;
const SPEED = 10;
const KINDS = Object.keys(OBSTACLE_DEFAULTS) as ObstacleKind[];
const SIZES = [1, 2, 5, 10, 30, 100, 300, 1000, 5000];

const obstacle = (kind: ObstacleKind, over: Partial<Obstacle> = {}): Obstacle => ({
  kind, z: 30, x: 0, phase: 0, ...OBSTACLE_DEFAULTS[kind], ...over, // prettier-ignore
});
/** Stands still: an abyss of any size. */
const block = (x: number, width: number, depth = 1) => obstacle('abyss', { x, width, depth });

interface Run {
  x?: number | ((army: Army) => number);
  tanks?: number;
  change?: (army: Army) => void;
}

/** Runs an army past the obstacle and returns what is left of it. */
function pass(o: Obstacle, count: number, { x = 0, tanks = 0, change }: Run = {}): number {
  const army = createArmy(count);
  for (let n = 0; n < tanks; n++) addTank(army.tanks);
  const state = createObstacleState(o);
  for (let i = 1; army.distance < 60; i++) {
    army.distance = SPEED * STEP * i;
    army.x = typeof x === 'number' ? x : x(army);
    change?.(army);
    const before = army.count;
    const lost = stepObstacle(state, army, i * STEP, FORMATION);
    // No `expect` in here: thousands of steps per run.
    if (army.count !== before - lost || !Number.isInteger(lost) || lost < 0 || army.count < 0) {
      throw new Error(`lost ${lost} of ${before}, ${army.count} left`);
    }
  }
  expect(state.status).toBe('passed');
  return army.count;
}

describe('obstacle movement', () => {
  it('a saw slides sideways and a roller along the track, both with their period and inside their reach', () => {
    const saw = obstacle('saw', { travel: 1, period: 2 });
    expect([0, 0.5, 1, 1.5, 2].map((t) => Number(obstacleRect(saw, t).x.toFixed(6)) + 0)).toEqual([0, 1, 0, -1, 0]);
    expect(obstacleRect(saw, 0.5).distance).toBe(30);
    const roller = obstacle('roller', { travel: 3, period: 4, phase: 0.25 });
    expect(obstacleRect(roller, 0)).toMatchObject({ x: 0, distance: 33 });
    expect(obstacleRect(roller, 2).distance).toBeCloseTo(27);
    for (const kind of KINDS) {
      const o = obstacle(kind);
      const reach = obstacleReach(o);
      for (let t = 0; t < 10; t += 0.07) {
        const r = obstacleRect(o, t);
        expect(Math.abs(r.x - reach.x) + r.width / 2).toBeLessThanOrEqual(reach.width / 2 + 1e-9);
        expect(Math.abs(r.distance - reach.distance) + r.depth / 2).toBeLessThanOrEqual(reach.depth / 2 + 1e-9);
      }
    }
  });

  it('a hammer lies down, rises, hangs and falls again', () => {
    const hammer = obstacle('hammer', { period: 1 });
    expect([0, 0.2, 0.7, 1.1, 5.2].map((t) => hammerLift(hammer, t))).toEqual([0, 0, 1, 0, 0]);
    expect(hammerLift(hammer, 0.45)).toBeCloseTo(0.5);
    expect(hammerLift(hammer, 0.97)).toBeLessThan(hammerLift(hammer, 0.93));
    expect(hammerLift({ ...hammer, phase: 0.5 }, 0.2)).toBe(1);
  });
});

describe('who is touched falls', () => {
  it('nobody beside it, everybody if it is wider than the army', () => {
    for (const n of SIZES) {
      expect(pass(block(3.2, 1), n)).toBe(n);
      expect(pass(block(0, 7), n)).toBe(0);
    }
  });

  it('the loss is the share of the formation in its way, for every army size alike', () => {
    const half = block(5, 10); // everything right of the centre
    for (const n of SIZES.filter((s) => s >= 30)) {
      expect(pass(half, n) / n).toBeGreaterThan(0.35);
      expect(pass(half, n) / n).toBeLessThan(0.5); // bodies reach over the edge
    }
    const saw = block(0, 1.2);
    for (const n of SIZES.filter((s) => s >= 100)) {
      expect(pass(saw, n) / n).toBeGreaterThan(0.55);
      expect(pass(saw, n) / n).toBeLessThan(0.7);
    }
    expect(pass(saw, 1)).toBe(0);
  });

  it('up to 300 soldiers exactly the figures in its way fall', () => {
    const at = { x: 0, z: 0 };
    for (const n of [10, 57, 300]) {
      let clear = 0;
      for (let i = 0; i < n; i++) {
        FORMATION.offset(i, n, at);
        if (Math.abs(at.x - 1) > 0.5 + 0.17) clear++;
      }
      expect(pass(block(1, 1), n)).toBe(clear);
    }
  });

  it('only once per obstacle: a longer one costs no more', () => {
    for (const n of SIZES) expect(pass(block(1, 1.5, 12), n)).toBe(pass(block(1, 1.5, 0.5), n));
  });

  it('a soldier more or less changes the loss only a little (#117)', () => {
    for (let n = 20; n < 400; n++) expect(Math.abs(pass(block(1, 1.2), n + 1) - pass(block(1, 1.2), n))).toBeLessThanOrEqual(12);
  });

  it('steering away in time saves those not touched yet', () => {
    const o = block(1, 2);
    const half = pass(o, 300, { x: (a) => (a.distance > 30 ? -3 : 0) });
    expect(half).toBeGreaterThan(pass(o, 300));
    expect(half).toBeLessThan(300);
    expect(pass(o, 300, { x: (a) => (a.distance > 15 ? -3 : 0) })).toBe(300);
  });
});

describe('each kind', () => {
  it('a raised hammer touches nobody, a lowered one does', () => {
    // One soldier reaches it after 2.9 s and has left it after 3.1 s.
    const hammer = (phase: number) => obstacle('hammer', { period: 1, phase });
    expect(pass(hammer(0.1), 1)).toBe(0);
    expect(pass(hammer(0.75), 1)).toBe(1);
  });

  it('a moving saw touches more than a fixed one, a roller as much as its width', () => {
    expect(pass(obstacle('saw', { travel: 1 }), 300)).toBeLessThan(pass(obstacle('saw', { travel: 0 }), 300));
    expect(pass(obstacle('roller'), 300)).toBe(pass(block(0, 2), 300));
  });
});

describe('armies that change on the way past', () => {
  it('reinforcements join at the outside and are touched like everyone else', () => {
    const doubled = (a: Army) => {
      if (Math.abs(a.distance - 30) < 1e-6) a.count *= 2;
    };
    const left = pass(block(5, 10), 100, { change: doubled });
    expect(left).toBeGreaterThan(80);
    expect(left).toBeLessThan(130);
  });

  it('losses elsewhere leave the count consistent', () => {
    for (const n of [40, 900]) {
      let fought = false;
      const fight = (a: Army) => {
        if (a.distance < 30 || fought) return;
        fought = true;
        a.count = 10;
      };
      const left = pass(block(5, 10), n, { change: fight });
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThanOrEqual(10);
    }
  });
});

describe('tanks', () => {
  /** Runs an army with `tanks` tanks past the obstacle: the soldiers and tanks left. */
  const run = (o: Obstacle, count: number, tanks: number, x: NonNullable<Run['x']> = 0) => {
    let left = 0;
    const soldiers = pass(o, count, { tanks, x, change: (army) => (left = army.tanks.length) });
    return { soldiers, tanks: left };
  };

  it.each(['saw', 'hammer', 'abyss', 'roller'] as const)('nothing gets past a %s as wide as the bridge', (kind) => {
    const wall = obstacle(kind, { width: 7, travel: 0, phase: 0, period: 1000 });
    expect(run(wall, 20, 2)).toEqual({ soldiers: 0, tanks: expect.any(Number) });
  });

  it('a tank that is touched is gone, one that is not stays', () => {
    // Close beside the centre line, the single soldier stays clear.
    const near = (gap: number) => block(-(TANK_WIDTH / 2 + gap + 1), 2);
    expect(run(near(-0.01), 1, 1)).toEqual({ soldiers: 1, tanks: 0 });
    expect(run(near(0.01), 1, 1)).toEqual({ soldiers: 1, tanks: 1 });
  });

  it('soldiers fall as without tanks', () => {
    for (const soldiers of [10, 30, 300]) {
      const without = pass(block(2, 2), soldiers);
      expect(without).toBeLessThan(soldiers);
      expect(run(block(2, 2), soldiers, 2).soldiers).toBe(without);
    }
  });

  it('the second tank gets away if the army steers aside after the first', () => {
    const steer = (army: Army) => (army.tanks.some((t) => t.slot === 0) ? 0 : 5);
    expect(run(block(0, 1, 0.2), 10, 2, steer).tanks).toBe(1);
  });
});

it('rejects sizes that make no sense', () => {
  expect(() => createObstacleState(block(0, 0))).toThrow(RangeError);
  expect(() => createObstacleState(obstacle('hammer', { period: 0 }))).toThrow(RangeError);
});
