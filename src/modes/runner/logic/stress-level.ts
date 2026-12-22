/**
 * The stress scene behind `?stress` (#22): a minute of the most the game has
 * to draw at once, to measure the frame rate on a phone. It is an ordinary
 * level, so logic, views and camera are the ones of the real game.
 *
 * - 300 soldiers with machine guns, the most figures an army is drawn with.
 * - Hordes of 300 figures every 25 units: 4 to 5 of them in sight, about as many
 *   figures as the fullest moments of the real levels (testing/levels-suite.ts: ≤ 1200).
 * - Shots without a break: between two hordes stands a crate that comes into
 *   range just as the horde in front of it has fallen.
 * - Nobody gets through, so the army keeps its size. The soldier from every
 *   crate is taken away again by the next gate.
 *
 * Not part of `LEVELS`: no balancing, and no one gets here without the switch.
 */

import { MAX_FIGURES } from '../../../core/logic/formation.ts';
import { WEAPONS } from '../../../core/logic/weapons.ts';
import { loadLevel, type SectionData } from './level-format.ts';

const SECTIONS = 6;
const SECTION_LENGTH = 100;
const HORDES_PER_SECTION = 4;
const HORDE_EVERY = SECTION_LENGTH / HORDES_PER_SECTION;
/** What 300 machine guns shoot in the 1.25 s until the next target is in range, less a little reserve. */
const SHOTS_PER_TARGET = 1100;

const hordeX = (i: number): number => (i % 2 === 0 ? -0.8 : 0.8);

/**
 * `first`: targets 0 … first − 1 are left out (they would stand right in front of the army at the start).
 * `more`: additional hordes behind the section's end.
 */
const section = (first: number, more: number): SectionData => ({
  length: SECTION_LENGTH,
  gates: {
    at: 1,
    left: { op: 'sub', value: HORDES_PER_SECTION },
    right: { op: 'sub', value: HORDES_PER_SECTION },
  },
  enemies: Array.from({ length: HORDES_PER_SECTION + more }, (_, i) => ({
    at: HORDE_EVERY * (i + 0.5),
    x: hordeX(i),
    count: SHOTS_PER_TARGET,
    speed: 0,
  })).slice(first),
  crates: Array.from({ length: HORDES_PER_SECTION }, (_, i) => ({
    at: HORDE_EVERY * (i + 1) - 0.5,
    x: -1.5 * hordeX(i),
    hp: SHOTS_PER_TARGET * WEAPONS.machineGun.damage,
    content: { kind: 'soldiers', amount: 1 } as const,
  })).slice(first),
});

export const STRESS_LEVEL = loadLevel({
  name: 'Stress',
  startArmy: MAX_FIGURES + 2 * HORDES_PER_SECTION, // the gates take some before the crates give them back
  sections: Array.from({ length: SECTIONS }, (_, i) => section(i === 0 ? 1 : 0, i === SECTIONS - 1 ? HORDES_PER_SECTION : 0)),
  // Hordes also stand in the finale, so as many are in sight up to the end. The measurement stops there.
  finale: { length: SECTION_LENGTH, boss: { hp: 3000, strikeInterval: 10, strike: { kind: 'fixed', amount: 0 } } },
});
