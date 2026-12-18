/**
 * Test levels until the level format (#18) and the 10 hand-built levels
 * (#21) exist. Each level is a plain `Track` plus the boss of the same
 * index in `LEVEL_BOSSES`; #18 brings both into one level format.
 */

import { DEFAULT_BOSS, type BossConfig } from './logic/boss.ts';
import type { Crate } from './logic/crates.ts';
import type { EnemyGroupInit } from './logic/enemies.ts';
import type { GatePair } from './logic/gate-pairs.ts';
import type { Track } from './logic/track.ts';

const TRACK_WIDTH = 7;
const SECTION_LENGTH = 60;

/**
 * Puts gates, crates and groups (absolute positions) into sections of equal
 * length; anything beyond the last section goes into the last one.
 */
function level(gatePairs: GatePair[], crates: Crate[], enemies: EnemyGroupInit[]): Track {
  const section = (z: number) => Math.min(Math.floor(z / SECTION_LENGTH), gatePairs.length - 1);
  return {
    width: TRACK_WIDTH,
    sections: gatePairs.map((gatePair, i) => ({
      length: SECTION_LENGTH,
      gatePair,
      crates: crates.filter((c) => section(c.z) === i),
      enemies: enemies.filter((g) => section(g.z) === i),
    })),
    finale: { length: 20 },
  };
}

export const LEVELS: readonly Track[] = [
  // Level 1: the former demo level with the GDD's trap examples, a weapon
  // crate, a soldier crate, a charge (1:1 contact without the machine gun)
  // and a slow group to shoot down. Tuned for a start army of 1.
  level(
    [
      { distance: 30, left: { op: 'add', value: 20 }, right: { op: 'mul', value: 3 } },
      { distance: 90, left: { op: 'sub', value: 15 }, right: { op: 'add', value: 10 } },
      { distance: 150, left: { op: 'add', value: 50 }, right: { op: 'mul', value: 3 } },
      { distance: 210, left: { op: 'div', value: 4 }, right: { op: 'mul', value: 2 } },
      { distance: 270, left: { op: 'mul', value: 5 }, right: { op: 'sub', value: 20 } },
    ],
    [
      { z: 45, x: 0, width: 1.6, hp: 30, content: { kind: 'weapon', weapon: 'machineGun' } },
      { z: 125, x: 0, width: 1.6, hp: 200, content: { kind: 'soldiers', amount: 10 } },
    ],
    [
      { z: 130, x: 0, count: 60, speed: 8 },
      { z: 175, x: -1.5, count: 40, speed: 2 },
    ],
  ),
  // Level 2: shorter, two groups in a row, the weapon crate comes later.
  // Groups walk from the start: one at z with speed v meets the army at z·6/(6+v).
  level(
    [
      { distance: 25, left: { op: 'mul', value: 4 }, right: { op: 'add', value: 15 } },
      { distance: 85, left: { op: 'add', value: 30 }, right: { op: 'sub', value: 10 } },
      { distance: 145, left: { op: 'mul', value: 2 }, right: { op: 'div', value: 2 } },
      { distance: 205, left: { op: 'sub', value: 40 }, right: { op: 'mul', value: 4 } },
    ],
    [
      { z: 70, x: 1.2, width: 1.6, hp: 60, content: { kind: 'soldiers', amount: 25 } },
      { z: 160, x: -1.2, width: 1.6, hp: 150, content: { kind: 'weapon', weapon: 'machineGun' } },
    ],
    [
      { z: 150, x: 0, count: 30, speed: 2 },
      { z: 200, x: 1, count: 45, speed: 4 },
      { z: 330, x: 0, count: 120, speed: 3 },
    ],
  ),
  // Level 3: six sections, a big charge before the finale.
  level(
    [
      { distance: 30, left: { op: 'add', value: 25 }, right: { op: 'mul', value: 2 } },
      { distance: 90, left: { op: 'mul', value: 3 }, right: { op: 'sub', value: 5 } },
      { distance: 150, left: { op: 'div', value: 3 }, right: { op: 'add', value: 40 } },
      { distance: 210, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 60 } },
      { distance: 270, left: { op: 'sub', value: 50 }, right: { op: 'mul', value: 3 } },
      { distance: 330, left: { op: 'mul', value: 2 }, right: { op: 'div', value: 2 } },
    ],
    [
      { z: 50, x: 0, width: 1.6, hp: 80, content: { kind: 'weapon', weapon: 'machineGun' } },
      { z: 175, x: 1.2, width: 1.6, hp: 300, content: { kind: 'soldiers', amount: 40 } },
    ],
    [
      { z: 120, x: -1, count: 60, speed: 6 },
      { z: 240, x: 1, count: 80, speed: 3 },
      { z: 350, x: 0, count: 250, speed: 8 },
    ],
  ),
];

/** The boss of each test level (same index as `LEVELS`). */
export const LEVEL_BOSSES: readonly BossConfig[] = [
  { ...DEFAULT_BOSS, hp: 300 },
  { ...DEFAULT_BOSS, hp: 500 },
  { ...DEFAULT_BOSS, hp: 800, strikeInterval: 1.5 },
];
