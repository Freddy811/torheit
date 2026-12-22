/**
 * The test level behind `?obstacles` (#32): all four obstacles to try out on a
 * phone before any real level has them. An ordinary level, about 35 seconds:
 *
 * 1. Small army: saw on the left, hammer on the right.
 * 2. Small army: abyss on the left, roller on the right.
 * 3. Full army (the gate before adds 500): saw and hammer.
 * 4. Full army: abyss and roller.
 * 5. "Greed is punished": an abyss on the way to the better gate, as close to
 *    it as the level format allows. Whoever changes sides behind it in time
 *    gets the gate without a loss.
 *
 * There is nothing to shoot at before the boss, so every loss comes from an
 * obstacle. Both gates of a pair are the same except for the last. Whoever
 * changes sides in time loses nobody. Not part of `LEVELS`: no balancing, and
 * no one gets here without the switch.
 */

import type { Gate } from '../../../core/logic/gates.ts';
import { loadLevel, type ObstacleData } from './level-format.ts';

const LEFT = -2.5;
const RIGHT = 2.5;
const LENGTH = 70;
const GATE_AT = 62;

const same = (gate: Gate) => ({ at: GATE_AT, left: gate, right: gate });
/** The hammer comes down when the middle of the army is below it, so both army sizes get hit. */
const sawAndHammer = (phase: number): readonly ObstacleData[] => [
  { kind: 'saw', at: 20, x: LEFT },
  { kind: 'hammer', at: 45, x: 2.6, phase },
];
const abyssAndRoller: readonly ObstacleData[] = [
  { kind: 'abyss', at: 20, x: LEFT },
  { kind: 'roller', at: 45, x: RIGHT },
];

export const OBSTACLES_LEVEL = loadLevel({
  name: 'Obstacles',
  startArmy: 20,
  sections: [
    { length: LENGTH, gates: same({ op: 'add', value: 10 }), obstacles: sawAndHammer(0.25) },
    { length: LENGTH, gates: same({ op: 'add', value: 500 }), obstacles: abyssAndRoller },
    { length: LENGTH, gates: same({ op: 'add', value: 100 }), obstacles: sawAndHammer(0.58) },
    { length: LENGTH, gates: same({ op: 'add', value: 100 }), obstacles: abyssAndRoller },
    {
      gates: { at: 40, left: { op: 'add', value: 50 }, right: { op: 'mul', value: 2 } },
      obstacles: [{ kind: 'abyss', at: 26, x: RIGHT }],
    },
  ],
  finale: { boss: { hp: 1500, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
