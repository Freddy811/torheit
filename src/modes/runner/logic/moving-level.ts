/**
 * The test level behind `?moving` (#25): gliding gates to try out on a phone
 * before any real level has them. An ordinary level, about 35 seconds, one
 * gliding gate per section and nothing beside it:
 *
 * 1. Small army: +20, worth hitting.
 * 2. Small army: ÷3, better missed.
 * 3. Small army: a weapon gate with the machine gun.
 * 4. A crate makes the army big on every route. Then a shooting gate: only who
 *    stays in front of it gets every shot.
 * 5. Big army: ÷2, better missed.
 * 6. Big army: ×2, worth hitting.
 *
 * The gates are 60 apart, 6 s: the player sees each one glide there and back
 * once. `phase` decides where the army meets it: the sections are as long as
 * one period, so it is `phase + 2/3` of the way through its cycle there.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import type { Gate } from '../../../core/logic/gates.ts';
import { loadLevel, type GlidingGateData } from './level-format.ts';

const GATE_AT = 40;
const glide = (gate: Gate, phase: number): GlidingGateData => ({ at: GATE_AT, gate, phase });

export const MOVING_LEVEL = loadLevel({
  name: 'Moving gates',
  startArmy: 10,
  sections: [
    { gates: glide({ op: 'add', value: 20 }, 0.58) }, // at the right end
    { gates: glide({ op: 'div', value: 3 }, 0.98) }, // left, still moving out
    { gates: glide({ op: 'weapon', weapon: 'machineGun' }, 0.23) }, // left, coming back
    {
      // Out of range until the army has passed the weapon gate.
      crates: [{ at: 12, hp: 3, content: { kind: 'soldiers', amount: 400 } }],
      gates: glide({ op: 'shoot', value: -500, max: 800 }, 0.48), // right, still moving out
    },
    { gates: glide({ op: 'div', value: 2 }, 0.95) }, // left, still moving out
    { gates: glide({ op: 'mul', value: 2 }, 0.13) }, // left, just turned
  ],
  finale: { boss: { hp: 2000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
