/**
 * The test level behind `?gates` (#24): shooting gates to try out on a phone
 * without playing up to level 11, the first real one with some. An ordinary level,
 * one case per section:
 *
 * 1. Pistol: the left gate turns positive, the right one gets better but
 *    stays negative. Behind it a crate that helps after the wrong choice.
 * 2. Pistol: both gates reach their maximum, the left one much sooner. From
 *    then on the shots go to the crate behind the gate.
 * 3. A weapon crate in front of the gate takes the first shots, then the
 *    left gate counts up fast with stage 2 of the pistol. From the right side the shots pass it and go to
 *    the horde behind.
 * 4. Pistol stage 2, big numbers: a horde in front of the gate takes the first
 *    shots. The left gate reaches its maximum.
 *
 * Every route wins, as long as the army does not change sides right before a
 * gate (then neither gate got enough shots). Not part of `LEVELS`:
 * no balancing, and no one gets here without the switch.
 */

import { loadLevel } from './level-format.ts';

const GATE_AT = 40;

export const GATES_LEVEL = loadLevel({
  name: 'Gates',
  startArmy: 10,
  sections: [
    {
      gates: { at: GATE_AT, left: { op: 'shoot', value: -15, max: 40 }, right: { op: 'shoot', value: -36, max: 10 } },
      crates: [{ at: GATE_AT + 15, x: -1.5, hp: 4, content: { kind: 'soldiers', amount: 20 } }],
    },
    {
      gates: { at: GATE_AT, left: { op: 'shoot', value: -5, max: 10 }, right: { op: 'shoot', value: -5, max: 30 } },
      crates: [{ at: GATE_AT + 8, x: 1.5, hp: 40, content: { kind: 'soldiers', amount: 10 } }],
    },
    {
      crates: [{ at: GATE_AT - 8, x: 0, hp: 40, content: { kind: 'weapon' } }],
      gates: { at: GATE_AT, left: { op: 'shoot', value: -20, max: 500 }, right: { op: 'add', value: 100 } },
      enemies: [{ at: GATE_AT + 12, count: 60, speed: 0 }],
    },
    {
      enemies: [{ at: GATE_AT - 12, count: 100, speed: 0 }],
      gates: { at: GATE_AT, left: { op: 'shoot', value: -100, max: 200 }, right: { op: 'shoot', value: -150, max: 1000 } },
    },
  ],
  finale: { boss: { hp: 1000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
