import { loadLevel } from './level-format.ts';

/**
 * The test level behind `?weapons` (#26, #164): every weapon and every stage to
 * try out on a phone. An ordinary level, one case per section:
 *
 * 1. Pistol: shotgun or machine gun. Then a horde waits and charges.
 * 2. A weapon crate: the weapon in hand rises to stage 2. A long horde.
 * 3. Shotgun or machine gun again: the own one rises to stage 3, the other one
 *    starts at stage 1.
 * 4. Rocket launcher or laser, both at stage 1. Behind the gates a tough crate
 *    and a long horde (the laser's field: beams go through the crate), then a
 *    weapon crate.
 * 5. Laser or rocket launcher: stage 3, or a change right before the boss (the
 *    rocket's field). The army stops 20 before the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

export const WEAPONS_LEVEL = loadLevel({
  name: 'Weapons',
  startArmy: 60,
  sections: [
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'shotgun' }, right: { op: 'weapon', weapon: 'machineGun' } },
      enemies: [{ at: 58, count: 40, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 20, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 60 } },
      crates: [{ at: 38, hp: 80, content: { kind: 'weapon' } }],
      enemies: [{ at: 59, count: 100, speed: 0 }],
    },
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'shotgun' }, right: { op: 'weapon', weapon: 'machineGun' } },
      enemies: [{ at: 58, count: 60, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'weapon', weapon: 'laser' } },
      crates: [
        { at: 36, x: 1.5, hp: 300, content: { kind: 'soldiers', amount: 40 } },
        { at: 48, x: -1.5, hp: 200, content: { kind: 'weapon' } },
      ],
      enemies: [{ at: 59, x: -1, count: 200, speed: 0 }],
    },
    {
      gates: { at: 30, left: { op: 'weapon', weapon: 'laser' }, right: { op: 'weapon', weapon: 'rocket' } },
    },
  ],
  finale: { boss: { hp: 5000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
