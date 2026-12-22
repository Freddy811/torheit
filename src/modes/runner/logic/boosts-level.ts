/**
 * The test level behind `?boosts` (#27): upgrades from crates to try out on a
 * phone before any real level has them. An ordinary level, about 35 seconds:
 *
 * 1. Pistol: a crate with fire rate, then one with damage. The gates behind
 *    them make the army bigger.
 * 2. Shotgun or ×3: the upgrades hold for the new weapon, too. Then a crate
 *    with range and a charging horde with shields: with more damage the pistol
 *    needs 4 hits for each instead of 5.
 * 3. A crate with a tank, then the second one with range: the tank gets it,
 *    too. A shooting gate behind it comes into range earlier.
 * 4. The second ones with fire rate and damage close behind each other, one on
 *    each side: all three kinds have been had twice now. Then a long horde.
 * 5. A crate with the machine gun, better than the pistol and the shotgun:
 *    the upgrades stay again. Then the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import type { BoostKind } from '../../../core/logic/weapons.ts';
import { loadLevel } from './level-format.ts';

const boost = (kind: BoostKind) => ({ kind: 'boost', boost: kind }) as const;

export const BOOSTS_LEVEL = loadLevel({
  name: 'Boosts',
  startArmy: 20,
  sections: [
    {
      length: 70,
      crates: [
        { at: 25, x: -1.5, hp: 25, content: boost('fireRate') },
        { at: 45, x: 1.5, hp: 30, content: boost('damage') },
      ],
      gates: { at: 60, left: { op: 'add', value: 30 }, right: { op: 'mul', value: 2 } },
    },
    {
      length: 75,
      gates: { at: 15, left: { op: 'weapon', weapon: 'shotgun' }, right: { op: 'mul', value: 3 } },
      crates: [{ at: 40, hp: 60, content: boost('range') }],
      enemies: [{ at: 68, count: 20, speed: 20, wake: 14, hp: 5 }],
    },
    {
      length: 75,
      crates: [
        { at: 20, x: 1.5, hp: 50, content: { kind: 'vehicle', vehicle: 'tank' } },
        { at: 38, x: -1.5, hp: 80, content: boost('range') },
      ],
      gates: { at: 66, left: { op: 'shoot', value: -60, max: 150 }, right: { op: 'add', value: 60 } },
    },
    {
      length: 70,
      crates: [
        { at: 26, x: -1.5, hp: 90, content: boost('fireRate') },
        { at: 32, x: 1.5, hp: 90, content: boost('damage') },
      ],
      enemies: [{ at: 60, count: 150, speed: 0 }],
      gates: { at: 12, left: { op: 'add', value: 50 }, right: { op: 'add', value: 50 } },
    },
    {
      length: 60,
      gates: { at: 14, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 150 } },
      crates: [{ at: 40, hp: 200, content: { kind: 'weapon', weapon: 'machineGun' } }],
    },
  ],
  finale: { boss: { hp: 4000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
