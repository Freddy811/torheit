/**
 * The 10 hand-built levels of the MVP in the level format
 * (`logic/level-format.ts`), following the GDD "Schwierigkeitskurve":
 *
 * - Levels 1–3: only +N and ×N gates (learn to steer).
 * - Levels 4–6: −N and ÷N gates, the first enemy groups (learn to count).
 * - Levels 7–10: weapon crates, level 10 is the first real boss (understand
 *   firepower).
 *
 * From level 4 on every level has at least one trap from "Fallen wie in den
 * Ads": the obvious gate is the wrong one. `levels.test.ts` names them and
 * checks them, plays every gate route of every level (the best one must
 * win, a bad one must lose) and keeps every level between 60 and 120
 * seconds long.
 *
 * Timing: the army runs 6 units/s, so a level of 360–720 units of sections
 * takes 60–120 s before the finale. Enemy groups walk from the start: a
 * group at absolute z with speed v meets the army at about z·6/(6+v).
 */

import { loadLevel, type Level, type LevelData } from './logic/level-format.ts';

const MG = { kind: 'weapon', weapon: 'machineGun' } as const;
const add = (value: number) => ({ op: 'add', value }) as const;
const sub = (value: number) => ({ op: 'sub', value }) as const;
const mul = (value: number) => ({ op: 'mul', value }) as const;
const div = (value: number) => ({ op: 'div', value }) as const;

export const LEVEL_DATA: readonly LevelData[] = [
  // Level 1: only + and ×, the good side switches every gate.
  {
    name: 'Level 1',
    startArmy: 1,
    sections: [
      { length: 80, gates: { left: add(3), right: mul(2) } },
      { length: 80, gates: { left: mul(2), right: add(2) } },
      { length: 80, gates: { left: add(5), right: mul(3) } },
      { length: 80, gates: { left: mul(2), right: add(10) } },
      { length: 80, gates: { left: add(20), right: mul(2) } },
    ],
    finale: { boss: { hp: 850, strikeInterval: 2.5, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 2: + and ×, bigger numbers.
  {
    name: 'Level 2',
    startArmy: 1,
    sections: [
      { length: 84, gates: { left: mul(2), right: add(4) } },
      { length: 84, gates: { left: add(6), right: mul(3) } },
      { length: 84, gates: { left: mul(3), right: add(10) } },
      { length: 84, gates: { left: add(15), right: mul(2) } },
      { length: 84, gates: { left: mul(2), right: add(30) } },
    ],
    finale: { boss: { hp: 1800, strikeInterval: 2.5, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 3: six gates, + and ×.
  {
    name: 'Level 3',
    startArmy: 1,
    sections: [
      { length: 72, gates: { left: add(4), right: mul(2) } },
      { length: 72, gates: { left: mul(3), right: add(5) } },
      { length: 72, gates: { left: add(10), right: mul(2) } },
      { length: 72, gates: { left: mul(2), right: add(12) } },
      { length: 72, gates: { left: add(25), right: mul(3) } },
      { length: 72, gates: { left: mul(2), right: add(40) } },
    ],
    finale: { boss: { hp: 3000, strikeInterval: 2.5, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 4: the first red gates and the first enemy group.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +50 next to ×3 at 33 soldiers.
  {
    name: 'Level 4',
    startArmy: 1,
    sections: [
      { length: 90, gates: { left: add(10), right: mul(2) } },
      { length: 90, gates: { left: mul(3), right: sub(5) } },
      {
        length: 90,
        gates: { left: add(50), right: mul(3) },
        enemies: [{ at: 75, count: 25, speed: 2 }],
      },
      { length: 90, gates: { left: sub(20), right: div(2) } },
      { length: 90, gates: { left: mul(2), right: add(40) } },
    ],
    finale: { boss: { hp: 1800, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 5: two groups, the lesser evil between two red gates.
  // Trap (gate 2): "Kleine Armee, falscher Multiplikator" – ×5 next to +20 at 2 soldiers.
  {
    name: 'Level 5',
    startArmy: 1,
    sections: [
      { length: 90, gates: { left: mul(2), right: add(1) } },
      { length: 90, gates: { left: mul(5), right: add(20) } },
      {
        length: 90,
        gates: { left: mul(3), right: add(30) },
        enemies: [{ at: 80, x: -1, count: 30, speed: 2 }],
      },
      { length: 90, gates: { left: div(2), right: sub(15) } },
      {
        length: 90,
        gates: { left: add(40), right: mul(2) },
        enemies: [{ at: 120, x: 1, count: 50, speed: 3 }],
      },
    ],
    finale: { boss: { hp: 1300, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 6: six gates, three groups.
  // Trap (gate 4): "Reihenfolge zählt" – +40 beats ×2 at 30 soldiers, the × comes after.
  {
    name: 'Level 6',
    startArmy: 1,
    sections: [
      { length: 70, gates: { left: add(5), right: mul(2) } },
      { length: 70, gates: { left: mul(3), right: sub(2) } },
      {
        length: 70,
        gates: { left: div(2), right: add(12) },
        enemies: [{ at: 60, count: 15, speed: 2 }],
      },
      { length: 70, gates: { left: mul(2), right: add(40) } },
      {
        length: 70,
        gates: { left: mul(3), right: sub(30) },
        enemies: [{ at: 60, x: -1, count: 40, speed: 2 }],
      },
      {
        length: 70,
        gates: { left: sub(60), right: div(3) },
        enemies: [{ at: 90, x: 1, count: 60, speed: 3 }],
      },
    ],
    finale: { boss: { hp: 1800, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 7: the first weapon crate – shoot it and the machine gun mows the groups down.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +60 next to ×3 at 36 soldiers.
  {
    name: 'Level 7',
    startArmy: 1,
    sections: [
      { length: 90, gates: { left: mul(2), right: add(8) } },
      {
        length: 90,
        gates: { left: add(10), right: mul(4) },
        crates: [{ at: 70, hp: 40, content: MG }],
      },
      {
        length: 90,
        gates: { left: add(60), right: mul(3) },
        enemies: [{ at: 80, count: 60, speed: 3 }],
      },
      { length: 90, gates: { left: div(2), right: sub(40) } },
      {
        length: 90,
        gates: { left: mul(2), right: add(50) },
        enemies: [{ at: 100, x: -1, count: 120, speed: 3 }],
      },
    ],
    finale: { boss: { hp: 4500, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 8: a soldier crate, a later weapon crate and a big group.
  // Trap (gate 2): "Kleine Armee, falscher Multiplikator" – ×4 next to +25 at 5 soldiers.
  {
    name: 'Level 8',
    startArmy: 1,
    sections: [
      { length: 80, gates: { left: add(4), right: mul(2) } },
      {
        length: 80,
        gates: { left: mul(4), right: add(25) },
        crates: [{ at: 60, x: -1.5, hp: 30, content: { kind: 'soldiers', amount: 15 } }],
      },
      {
        length: 80,
        gates: { left: sub(10), right: div(2) },
        enemies: [{ at: 60, x: 1, count: 25, speed: 2 }],
      },
      {
        length: 80,
        gates: { left: mul(3), right: add(30) },
        crates: [{ at: 60, hp: 80, content: MG }],
      },
      {
        length: 80,
        gates: { left: add(70), right: mul(2) },
        enemies: [{ at: 70, count: 100, speed: 3 }],
      },
      { length: 80, gates: { left: div(3), right: sub(50) } },
    ],
    finale: { boss: { hp: 5000, strikeInterval: 2, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 9: the weapon crate comes first, then the groups come fast and in pairs.
  // Traps: gate 3 "Reihenfolge zählt" (+30 before the ×3), gate 5 "Große Zahl, schlechte Wahl".
  {
    name: 'Level 9',
    startArmy: 1,
    sections: [
      {
        length: 85,
        gates: { left: mul(3), right: add(6) },
        crates: [{ at: 65, x: 1.2, hp: 30, content: MG }],
      },
      { length: 85, gates: { left: add(12), right: mul(2) } },
      {
        length: 85,
        gates: { left: mul(2), right: add(30) },
        enemies: [{ at: 120, count: 50, speed: 4 }],
      },
      {
        length: 85,
        gates: { left: mul(3), right: div(2) },
        enemies: [
          { at: 70, x: -1.2, count: 40, speed: 2 },
          { at: 110, x: 1.2, count: 60, speed: 2 },
        ],
      },
      {
        length: 85,
        gates: { left: add(100), right: mul(2) },
        enemies: [{ at: 100, count: 150, speed: 4 }],
      },
    ],
    finale: { boss: { hp: 10000, strikeInterval: 1.8, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
  // Level 10: the first real boss – big HP, faster strikes. Without the machine gun it stands.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator", gate 6 "Große Zahl, schlechte Wahl".
  {
    name: 'Level 10',
    startArmy: 1,
    sections: [
      { length: 80, gates: { left: add(2), right: mul(2) } },
      {
        length: 80,
        gates: { left: mul(5), right: add(30) },
        crates: [{ at: 65, x: -1.2, hp: 50, content: MG }],
      },
      {
        length: 80,
        gates: { left: mul(2), right: sub(10) },
        enemies: [{ at: 70, count: 40, speed: 3 }],
      },
      {
        length: 80,
        gates: { left: div(2), right: sub(30) },
        enemies: [{ at: 70, x: 1, count: 80, speed: 3 }],
      },
      {
        length: 80,
        gates: { left: add(80), right: mul(3) },
        crates: [{ at: 60, hp: 400, content: { kind: 'soldiers', amount: 60 } }],
      },
      {
        length: 80,
        gates: { left: mul(2), right: add(100) },
        enemies: [{ at: 90, count: 200, speed: 4 }],
      },
    ],
    finale: { boss: { hp: 13000, strikeInterval: 1.5, strike: { kind: 'fraction', fraction: 0.2 } } },
  },
];

/** The loaded levels, in play order. */
export const LEVELS: readonly Level[] = LEVEL_DATA.map((data, i) => loadLevel(data, i));
