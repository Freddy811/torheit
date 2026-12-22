/**
 * The test level behind `?weapons` (#26): every weapon to try out on a phone
 * before any real level has them, from weapon gates and from crates. An
 * ordinary level, one case per section:
 *
 * 1. Pistol: a crate with the shotgun right at the start. The gate behind it is
 *    a shotgun's, too: +10 % fire rate, or ×3 beside it. Then a horde waits and
 *    charges: the shotgun's field, groups that come near.
 * 2. Laser or +40. Behind the gates a tough crate and a long horde (the laser's
 *    field): beams go through the crate into the horde.
 * 3. ×2 or the machine gun, a step back for the laser: at a gate the player
 *    chooses. Then a crate with the laser, out of reach until the gates are
 *    passed. Who has kept the laser gets +10 % fire rate.
 * 4. With the laser: a shooting gate beside a +50. Each beam raises the gate
 *    by 1 and goes through it to the crate with the rocket launcher behind: no
 *    better than the laser, so again +10 % fire rate (#154).
 * 5. Rocket launcher or +100 right before the boss: the rocket's field. The
 *    army stops 20 before the boss.
 *
 * Beside a weapon gate there is always a way without one, so nobody is forced
 * to a weaker weapon.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import { loadLevel } from './level-format.ts';

export const WEAPONS_LEVEL = loadLevel({
  name: 'Weapons',
  startArmy: 30,
  sections: [
    {
      crates: [{ at: 20, hp: 20, content: { kind: 'weapon', weapon: 'shotgun' } }],
      gates: { left: { op: 'weapon', weapon: 'shotgun' }, right: { op: 'mul', value: 3 } },
      enemies: [{ at: 58, count: 40, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 20, left: { op: 'weapon', weapon: 'laser' }, right: { op: 'add', value: 40 } },
      crates: [{ at: 38, x: 1.5, hp: 300, content: { kind: 'soldiers', amount: 40 } }],
      enemies: [{ at: 58, x: -1, count: 200, speed: 0 }],
    },
    {
      gates: { at: 20, left: { op: 'mul', value: 2 }, right: { op: 'weapon', weapon: 'machineGun' } },
      crates: [{ at: 55, hp: 80, content: { kind: 'weapon', weapon: 'laser' } }],
    },
    {
      gates: { at: 30, left: { op: 'shoot', value: -60, max: 120 }, right: { op: 'add', value: 50 } },
      crates: [{ at: 36, x: -1.5, hp: 60, content: { kind: 'weapon', weapon: 'rocket' } }],
      enemies: [{ at: 59, count: 60, speed: 20, wake: 14 }],
    },
    {
      gates: { at: 30, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'add', value: 100 } },
    },
  ],
  finale: { boss: { hp: 1500, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
