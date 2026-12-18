/**
 * The playable levels in the level format (`logic/level-format.ts`).
 *
 * For now three test levels; the 10 hand-built levels follow in #21. Every
 * level must be winnable on its best gate route and losable on a bad one
 * (`levels.test.ts` plays all routes).
 */

import { DEFAULT_BOSS } from './logic/boss.ts';
import { loadLevel, type Level, type LevelData } from './logic/level-format.ts';

const MG = { kind: 'weapon', weapon: 'machineGun' } as const;

export const LEVEL_DATA: readonly LevelData[] = [
  // Level 1: the former demo level with the GDD's trap examples, a weapon
  // crate, a soldier crate, a charge (1:1 contact without the machine gun)
  // and a slow group to shoot down. Tuned for a start army of 1.
  {
    name: 'Test level 1',
    startArmy: 1,
    sections: [
      {
        gates: { at: 30, left: { op: 'add', value: 20 }, right: { op: 'mul', value: 3 } },
        crates: [{ at: 45, hp: 30, content: MG }],
      },
      { gates: { at: 30, left: { op: 'sub', value: 15 }, right: { op: 'add', value: 10 } } },
      {
        gates: { at: 30, left: { op: 'add', value: 50 }, right: { op: 'mul', value: 3 } },
        crates: [{ at: 5, hp: 200, content: { kind: 'soldiers', amount: 10 } }],
        enemies: [
          { at: 10, count: 60, speed: 8 },
          { at: 55, x: -1.5, count: 40, speed: 2 },
        ],
      },
      { gates: { at: 30, left: { op: 'div', value: 4 }, right: { op: 'mul', value: 2 } } },
      { gates: { at: 30, left: { op: 'mul', value: 5 }, right: { op: 'sub', value: 20 } } },
    ],
    finale: { boss: { ...DEFAULT_BOSS, hp: 300 } },
  },
  // Level 2: shorter, two groups in a row, the weapon crate comes later.
  {
    name: 'Test level 2',
    startArmy: 1,
    sections: [
      { gates: { at: 25, left: { op: 'mul', value: 4 }, right: { op: 'add', value: 15 } } },
      {
        gates: { at: 25, left: { op: 'add', value: 30 }, right: { op: 'sub', value: 10 } },
        crates: [{ at: 10, x: 1.2, hp: 60, content: { kind: 'soldiers', amount: 25 } }],
      },
      {
        gates: { at: 25, left: { op: 'mul', value: 2 }, right: { op: 'div', value: 2 } },
        crates: [{ at: 40, x: -1.2, hp: 150, content: MG }],
        enemies: [{ at: 30, count: 30, speed: 2 }],
      },
      {
        gates: { at: 25, left: { op: 'sub', value: 40 }, right: { op: 'mul', value: 4 } },
        enemies: [
          { at: 20, x: 1, count: 45, speed: 4 },
          // starts beyond the track end and walks into the army
          { at: 150, count: 120, speed: 3 },
        ],
      },
    ],
    finale: { boss: { ...DEFAULT_BOSS, hp: 500 } },
  },
  // Level 3: six sections, a big charge before the finale.
  {
    name: 'Test level 3',
    startArmy: 1,
    sections: [
      {
        gates: { at: 30, left: { op: 'add', value: 25 }, right: { op: 'mul', value: 2 } },
        crates: [{ at: 50, hp: 80, content: MG }],
      },
      { gates: { at: 30, left: { op: 'mul', value: 3 }, right: { op: 'sub', value: 5 } } },
      {
        gates: { at: 30, left: { op: 'div', value: 3 }, right: { op: 'add', value: 40 } },
        crates: [{ at: 55, x: 1.2, hp: 300, content: { kind: 'soldiers', amount: 40 } }],
        enemies: [{ at: 0, x: -1, count: 60, speed: 6 }],
      },
      { gates: { at: 30, left: { op: 'mul', value: 2 }, right: { op: 'add', value: 60 } } },
      {
        gates: { at: 30, left: { op: 'sub', value: 50 }, right: { op: 'mul', value: 3 } },
        enemies: [{ at: 0, x: 1, count: 80, speed: 3 }],
      },
      {
        gates: { at: 30, left: { op: 'mul', value: 2 }, right: { op: 'div', value: 2 } },
        enemies: [{ at: 50, count: 250, speed: 8 }],
      },
    ],
    finale: { boss: { ...DEFAULT_BOSS, hp: 800, strikeInterval: 1.5 } },
  },
];

/** The loaded levels, in play order. */
export const LEVELS: readonly Level[] = LEVEL_DATA.map((data, i) => loadLevel(data, i));
