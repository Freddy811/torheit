/**
 * The test level behind `?tanks` (#29, #171): tanks to try out on a phone. An
 * ordinary level, about 40 seconds:
 *
 * 1. Small army: a crate with a tank, then ×2 or +27.
 * 2. Small army: −N on both sides takes nearly all soldiers. The tank stays and
 *    shoots down a good part of the horde behind the gates.
 * 3. A crate with the second tank, then the gates that make the army big (+500
 *    or +400).
 * 4. Big army: a long horde for the shells, now with a much bigger blast. Then
 *    an abyss on the right: whoever runs into it loses the tanks.
 * 5. Big army: a tough crate and another long horde. Then the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import { loadLevel } from './level-format.ts';

export const TANKS_LEVEL = loadLevel({
  name: 'Tanks',
  startArmy: 12,
  sections: [
    {
      length: 70,
      crates: [{ at: 28, x: -1.5, hp: 24, content: { kind: 'tank' } }],
      gates: { at: 60, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 27 } },
    },
    {
      length: 70,
      gates: { at: 20, left: { op: 'sub', value: 15 }, right: { op: 'sub', value: 20 } },
      enemies: [{ at: 60, count: 24, speed: 4, wake: 30 }],
    },
    {
      length: 80,
      crates: [{ at: 35, x: -1.5, hp: 40, content: { kind: 'tank' } }],
      gates: { at: 66, left: { op: 'add', value: 500 }, right: { op: 'add', value: 400 } },
    },
    {
      length: 75,
      enemies: [{ at: 25, count: 250, speed: 4, wake: 30 }],
      obstacles: [{ kind: 'abyss', at: 48, x: 2.5 }],
      gates: { at: 66, left: { op: 'add', value: 50 }, right: { op: 'add', value: 50 } },
    },
    {
      length: 70,
      crates: [{ at: 25, x: -1.5, hp: 1000, content: { kind: 'soldiers', amount: 100 } }],
      enemies: [{ at: 50, count: 200, speed: 4, wake: 30 }],
      gates: { at: 10, left: { op: 'add', value: 50 }, right: { op: 'sub', value: 20 } },
    },
  ],
  finale: { boss: { hp: 2500, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
