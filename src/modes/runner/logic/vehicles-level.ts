/**
 * The test level behind `?vehicles` (#30): tanks and helicopters to try out on
 * a phone before any real level has them. An ordinary level, about 40 seconds:
 *
 * 1. Small army: a crate with a tank and one with a helicopter, then ×2 or
 *    +27. Only soldiers join, the vehicles stay one each.
 * 2. Small army: −N on both sides takes nearly all soldiers, the horde behind
 *    it the rest. The tank is damaged and its number goes down.
 * 3. A crate with the second tank and one with the second helicopter, then the
 *    gates that make the army big (+500 or ×20).
 * 4. Big army: an abyss on the right, then a saw on the left. Whoever runs
 *    into them loses tanks at once, the helicopters fly over them.
 * 5. Big army: a tough crate for the helicopters and a long horde for the blast
 *    of the shells. Then the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import { loadLevel } from './level-format.ts';

export const VEHICLES_LEVEL = loadLevel({
  name: 'Vehicles',
  startArmy: 12,
  sections: [
    {
      length: 70,
      crates: [
        { at: 28, x: -1.5, hp: 24, content: { kind: 'vehicle', vehicle: 'tank' } },
        { at: 44, x: 1.5, hp: 50, content: { kind: 'vehicle', vehicle: 'helicopter' } },
      ],
      gates: { at: 60, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 27 } },
    },
    {
      length: 70,
      gates: { at: 20, left: { op: 'sub', value: 32 }, right: { op: 'sub', value: 32 } },
      enemies: [{ at: 60, count: 47, speed: 20, wake: 14 }],
    },
    {
      length: 80,
      crates: [
        { at: 25, x: -1.5, hp: 40, content: { kind: 'vehicle', vehicle: 'tank' } },
        { at: 42, x: 1.5, hp: 60, content: { kind: 'vehicle', vehicle: 'helicopter' } },
      ],
      gates: { at: 66, left: { op: 'add', value: 500 }, right: { op: 'mul', value: 20 } },
    },
    {
      length: 75,
      obstacles: [
        { kind: 'abyss', at: 25, x: 2.5 },
        { kind: 'saw', at: 48, x: -2.5 },
      ],
      gates: { at: 66, left: { op: 'add', value: 50 }, right: { op: 'add', value: 50 } },
    },
    {
      length: 70,
      crates: [{ at: 25, x: -1.5, hp: 1500, content: { kind: 'soldiers', amount: 100 } }],
      enemies: [{ at: 50, count: 250, speed: 4, wake: 30 }],
      gates: { at: 10, left: { op: 'add', value: 50 }, right: { op: 'sub', value: 20 } },
    },
  ],
  finale: { boss: { hp: 2500, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
