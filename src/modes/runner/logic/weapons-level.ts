import { loadLevel } from './level-format.ts';

/**
 * The test level behind `?weapons` (#26, #164, #171): both weapons from gates in
 * every stage to try out on a phone. An ordinary level, one case per section:
 *
 * 1. Pistol: machine gun or ×3. Then a horde waits and charges.
 * 2. A weapon crate: the weapon in hand rises to stage 2. A long horde.
 * 3. Machine gun or +120: whoever has it reaches stage 3.
 * 4. Rocket launcher at stage 1, or ×2. Behind it a tough crate, a weapon crate
 *    and a long horde.
 * 5. Rocket launcher again, or +200: a stage more, or a change right before the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

export const WEAPONS_LEVEL = loadLevel({
  name: 'Weapons',
  startArmy: 60,
  sections: [
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'machineGun' }, right: { op: 'mul', value: 3 } },
      enemies: [{ at: 58, count: 40, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 20, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 60 } },
      crates: [{ at: 38, hp: 80, content: { kind: 'weapon' } }],
      enemies: [{ at: 59, count: 100, speed: 0 }],
    },
    {
      gates: { at: 20, left: { op: 'add', value: 120 }, right: { op: 'weapon', weapon: 'machineGun' } },
      enemies: [{ at: 58, count: 60, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'mul', value: 2 } },
      crates: [
        { at: 36, x: -1.5, hp: 300, content: { kind: 'soldiers', amount: 40 } },
        { at: 52, x: 1.5, hp: 200, content: { kind: 'weapon' } },
      ],
      enemies: [{ at: 59, x: -1, count: 200, speed: 0 }],
    },
    {
      gates: { at: 30, left: { op: 'add', value: 200 }, right: { op: 'weapon', weapon: 'rocket' } },
    },
  ],
  finale: { boss: { hp: 5000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
