import { describe, expect, it } from 'vitest';
import { glideX, isGliding, type GateWay } from '../../../core/logic/gate-pairs.ts';
import { checkLevel } from './level-check.ts';
import { LOGIC_STEP, createLevelRun, stepLevel } from './level-run.ts';
import { LEVELS } from './levels.ts';
import { MOVING_LEVEL } from './moving-level.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { trackGatePairs } from './track.ts';

const rows = trackGatePairs(MOVING_LEVEL.track);
const check = checkLevel(MOVING_LEVEL);
const armyOf = (sides: readonly GateWay[]) => check.routes.find((r) => r.sides.join() === sides.join())!.army;

/** Plays with the army always at `steer(time)`; the ways it took and its size at each gate. */
function play(steer: (time: number) => number, frame: number) {
  const level = createLevelRun(MOVING_LEVEL.track, MOVING_LEVEL.startArmy, 'pistol', MOVING_LEVEL.boss, RUNNER_CONFIG);
  const ways: GateWay[] = [];
  const sizes: number[] = [];
  while (level.outcome === null && !level.enteredFinale) {
    stepLevel(level, frame, () => steer(level.steps * LOGIC_STEP));
    for (const e of level.gateEvents) {
      if (e.type === 'gate') sizes.push(e.before);
      if (e.type === 'past') sizes.push(level.army.count);
      if (e.type !== 'defeat') ways.push(e.type === 'gate' ? e.side : 'past');
    }
  }
  return { ways, sizes, army: level.army.count };
}
const follow = (time: number) => glideX(rows.filter(isGliding).find((r) => r.distance >= time * RUNNER_CONFIG.speed) ?? rows.filter(isGliding).at(-1)!, time);

describe('the test level for gliding gates', () => {
  it('has only gliding gates: good and bad ones, a shooting gate and a weapon gate', () => {
    expect(rows.every(isGliding)).toBe(true);
    expect(rows.filter(isGliding).map((r) => r.gate.op)).toEqual(['add', 'div', 'weapon', 'shoot', 'div', 'mul']);
  });

  it('every route wins, also if the player decides only 1 s before each gate', () => {
    expect(check.routes).toHaveLength(64);
    expect(check.wins).toBe(64);
    expect(checkLevel(MOVING_LEVEL, { switchLead: 1 }).wins).toBe(64);
  });

  it('is best played through the good gates and past the bad ones', () => {
    expect(check.best!.sides).toEqual(['through', 'past', 'through', 'through', 'past', 'through']);
    expect(armyOf(['past', 'through', 'past', 'past', 'through', 'past'])).toBeLessThan(check.best!.army / 5);
  });

  it('shows small armies first, then big ones', () => {
    const { sizes, ways } = play(follow, 1 / 60);
    expect(ways).toEqual(Array(6).fill('through'));
    expect(Math.max(...sizes.slice(0, 3))).toBeLessThanOrEqual(30);
    expect(Math.min(...sizes.slice(3))).toBeGreaterThan(300);
  });

  it('plays the same at any frame rate', () => {
    expect(play(follow, 1 / 30)).toEqual(play(follow, 1 / 120));
    expect(play(() => 0.5, 1 / 30)).toEqual(play(() => 0.5, 1 / 144));
  });

  it('is not one of the levels, and none before 21 has a gliding gate (#146)', () => {
    expect(LEVELS).not.toContain(MOVING_LEVEL);
    for (const level of LEVELS.slice(0, 20)) expect(trackGatePairs(level.track).some(isGliding)).toBe(false);
  });
});
