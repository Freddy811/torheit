/**
 * The test level behind `?enemies` (#45): runners and archers to try out on a
 * phone before any real level has them. An ordinary level, about 40 seconds:
 * runners, archers and a mixed group (shields in front, archers behind them
 * and runners from the rear, who overtake both), first for a small army, then for a big one.
 *
 * 1. Small army: runners.
 * 2. Small army: archers. They aim before the army can shoot, and one volley comes the moment it can.
 * 3. Small army: the mixed group. The shields hold long enough for a second volley.
 * 4. The gates make the army big (+800 or +700). Runners again.
 * 5. Big army: machine gun or ×2, then archers.
 * 6. Big army: the mixed group, its runners with shields, or none would get
 *    through to a machine gun. Then the boss.
 *
 * Every route wins. Not part of `LEVELS`: no balancing, and no one gets here
 * without the switch.
 */

import { loadLevel } from './level-format.ts';

export const ENEMIES_LEVEL = loadLevel({
  name: 'Enemies',
  startArmy: 25,
  sections: [
    {
      length: 65,
      gates: { at: 15, left: { op: 'add', value: 10 }, right: { op: 'add', value: 15 } },
      enemies: [{ at: 64, x: -0.8, count: 28, type: 'runner', wake: 45 }],
    },
    {
      length: 65,
      gates: { at: 15, left: { op: 'add', value: 20 }, right: { op: 'add', value: 25 } },
      enemies: [{ at: 64, x: 0.8, count: 14, type: 'archer' }],
    },
    {
      length: 65,
      gates: { at: 15, left: { op: 'add', value: 20 }, right: { op: 'add', value: 25 } },
      enemies: [{ at: 60, wake: 45, mix: [{ count: 6, speed: 4, hp: 20 }, { count: 12, type: 'archer' }, { count: 40, type: 'runner' }] }],
    },
    {
      length: 65,
      gates: { at: 15, left: { op: 'add', value: 800 }, right: { op: 'add', value: 700 } },
      enemies: [{ at: 64, x: 0.8, count: 450, type: 'runner', wake: 45 }],
    },
    {
      length: 65,
      gates: { at: 15, left: { op: 'weapon', weapon: 'machineGun' }, right: { op: 'mul', value: 2 } },
      enemies: [{ at: 64, x: -0.8, count: 150, type: 'archer' }],
    },
    {
      length: 65,
      gates: { at: 15, left: { op: 'add', value: 200 }, right: { op: 'add', value: 300 } },
      enemies: [{ at: 60, wake: 45, mix: [{ count: 80, speed: 4, hp: 20 }, { count: 120, type: 'archer' }, { count: 200, hp: 20, type: 'runner' }] }],
    },
  ],
  finale: { boss: { hp: 4000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.1 } } },
});
