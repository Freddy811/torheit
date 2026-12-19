/**
 * The 10 hand-built levels of the MVP in the level format
 * (`logic/level-format.ts`), following the GDD "Schwierigkeitskurve":
 *
 * - Levels 1–3: only +N and ×N gates; small enemy groups and soldier crates
 *   to shoot that cannot hurt a well-steered army (learn to steer).
 * - Levels 4–6: −N and ÷N gates, enemy groups that hurt (learn to count).
 * - Levels 7–10: weapon crates, level 10 is the first real boss (understand
 *   firepower).
 *
 * From level 4 on every level has at least one trap from "Fallen wie in den
 * Ads": the obvious gate is the wrong one. `levels.test.ts` names them and
 * checks them, plays every gate route of every level (the best one must
 * win, a bad one must lose) and checks the pace: 30–45 s for levels 1–3, up
 * to 60 s after that, and never long without anything happening.
 *
 * Timing: the army runs 10 units/s. A level has sections of one length (4–6 s
 * each, the last one shorter) with the gate near the start; behind it come two or three targets,
 * so there is always something to shoot between two gates. Targets come into
 * range 3 s ahead of the army.
 */

import type { Gate } from './logic/gates.ts';
import { loadLevel, type CrateData, type Level, type LevelData } from './logic/level-format.ts';

/** Forward speed of the army in track units per second. */
export const RUN_SPEED = 10;

const MG = { kind: 'weapon', weapon: 'machineGun' } as const;
const soldiers = (amount: number) => ({ kind: 'soldiers', amount }) as const;
const add = (value: number) => ({ op: 'add', value }) as const;
const sub = (value: number) => ({ op: 'sub', value }) as const;
const mul = (value: number) => ({ op: 'mul', value }) as const;
const div = (value: number) => ({ op: 'div', value }) as const;

/** A gate stands this far into its section: the first one comes after 1.8 s. */
const GATE_AT = 18;
/** The last section is shorter, so the boss follows soon after the last gate and group. */
const LAST_LENGTH = 42;

interface GroupPlan {
  /**
   * Where the group's centre would meet the army's, measured from the
   * section's gate (may lie beyond the section). With speed 3 the army opens
   * fire 23 units before that point, and contact comes up to 10 units before it.
   */
  readonly meet: number;
  readonly count: number;
  readonly speed: number;
  readonly x?: number;
}

interface CratePlan extends Omit<CrateData, 'at'> {
  /** Distance behind the section's gate (must lie inside the section). */
  readonly after: number;
}

interface SectionPlan {
  readonly left: Gate;
  readonly right: Gate;
  readonly crates?: readonly CratePlan[];
  readonly groups?: readonly GroupPlan[];
}

/**
 * Builds level data from a plan with sections of `length`. Groups walk from
 * the moment the level starts, so each is placed as far behind its meeting
 * point as it walks until the army gets there.
 */
function level(
  name: string,
  length: number,
  boss: { hp: number; strikeInterval: number },
  sections: readonly SectionPlan[],
): LevelData {
  return {
    name,
    startArmy: 1,
    sections: sections.map(({ left, right, crates = [], groups = [] }, i) => ({
      length: i === sections.length - 1 ? LAST_LENGTH : length,
      gates: { at: GATE_AT, left, right },
      crates: crates.map(({ after, ...crate }) => ({ ...crate, at: GATE_AT + after })),
      enemies: groups.map(({ meet, ...group }) => ({
        ...group,
        at: GATE_AT + meet + ((i * length + GATE_AT + meet) * group.speed) / RUN_SPEED,
      })),
    })),
    finale: { boss: { ...boss, strike: { kind: 'fraction', fraction: 0.3 } } },
  };
}

/** Enemies of a section in waves of 18 units (about 2 s) one after another; 0 leaves a wave out. */
const waves = (speed: number, ...counts: number[]): GroupPlan[] =>
  counts
    .map((count, i) => ({ meet: 25 + 18 * i, count, speed, x: i % 2 === 0 ? -0.8 : 0.8 }))
    .filter((group) => group.count > 0);

export const LEVEL_DATA: readonly LevelData[] = [
  // Level 1: only + and ×. From 1 to over 1000 soldiers, mowing down one group after the other.
  level('Level 1', 46, { hp: 6500, strikeInterval: 2.5 }, [
    { left: add(10), right: mul(5), groups: waves(3, 5, 6) },
    { left: mul(3), right: add(10), groups: waves(3, 22, 28) },
    { left: add(20), right: mul(4), groups: waves(3, 90, 110) },
    { left: mul(2), right: add(50), groups: waves(3, 180, 220) },
    { left: add(150), right: mul(2), groups: waves(3, 320, 400) },
    { left: mul(2), right: add(300), groups: waves(3, 700) },
  ]),
  // Level 2: + and ×, the first crates: shoot them for more soldiers.
  level('Level 2', 44, { hp: 19000, strikeInterval: 2.5 }, [
    { left: mul(5), right: add(8), groups: waves(3, 5), crates: [{ after: 25, x: 1.2, hp: 25, content: soldiers(5) }] },
    { left: add(15), right: mul(4), groups: waves(3, 28, 36) },
    { left: mul(3), right: add(40), groups: waves(3, 120, 160), crates: [{ after: 25, x: -1.2, hp: 200, content: soldiers(40) }] },
    { left: add(150), right: mul(2), groups: waves(3, 280, 350) },
    { left: mul(3), right: add(300), groups: waves(3, 700, 900) },
    { left: add(500), right: mul(2), groups: waves(3, 1500) },
  ]),
  // Level 3: + and ×, groups and crates mixed.
  level('Level 3', 46, { hp: 30000, strikeInterval: 2.5 }, [
    { left: add(12), right: mul(5), groups: waves(3, 7, 8) },
    { left: mul(4), right: add(25), groups: waves(3, 35, 45), crates: [{ after: 27, x: -1.2, hp: 80, content: soldiers(20) }] },
    { left: mul(2), right: add(80), groups: waves(3, 120, 160) },
    { left: mul(3), right: add(150), groups: waves(3, 350, 450) },
    { left: add(600), right: mul(2), groups: waves(3, 700, 900), crates: [{ after: 27, x: 1.2, hp: 1500, content: soldiers(200) }] },
    { left: mul(3), right: add(900), groups: waves(3, 2400) },
  ]),
  // Level 4: the first red gates, the first groups that hurt.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +100 next to ×3 at 63 soldiers.
  level('Level 4', 48, { hp: 11000, strikeInterval: 2 }, [
    { left: add(20), right: mul(5), groups: waves(3, 8, 10) },
    { left: mul(3), right: sub(10), groups: waves(3, 55, 65) },
    { left: add(100), right: mul(3), groups: waves(3, 200, 240) },
    { left: sub(60), right: div(2), groups: waves(3, 150, 180) },
    { left: mul(4), right: add(250), groups: waves(3, 480, 580) },
    { left: add(400), right: mul(3), groups: waves(3, 1500) },
  ]),
  // Level 5: the lesser evil between two red gates.
  // Trap (gate 2): "Kleine Armee, falscher Multiplikator" – ×5 next to +40 at 3 soldiers.
  level('Level 5', 48, { hp: 14500, strikeInterval: 2 }, [
    { left: mul(2), right: add(2), groups: waves(2, 3, 4) },
    { left: mul(5), right: add(40), groups: waves(3, 40, 50) },
    { left: mul(4), right: add(60), groups: waves(3, 170, 200) },
    { left: div(2), right: sub(40), groups: waves(3, 130, 150) },
    { left: add(150), right: mul(4), groups: waves(4, 500, 580) },
    { left: mul(4), right: add(500), groups: waves(4, 1800) },
  ]),
  // Level 6: groups all the way, a red last gate.
  // Trap (gate 4): "Reihenfolge zählt" – +150 beats ×2 at about 110 soldiers, the × comes after.
  level('Level 6', 50, { hp: 7000, strikeInterval: 2 }, [
    { left: add(15), right: mul(5), groups: waves(2, 5, 7) },
    { left: mul(4), right: sub(5), groups: waves(3, 45, 60) },
    { left: div(2), right: add(50), groups: waves(3, 100, 120) },
    { left: mul(2), right: add(150), groups: waves(3, 250, 300) },
    { left: mul(5), right: sub(100), groups: waves(4, 1000, 1300) },
    { left: sub(300), right: div(3), groups: waves(4, 650) },
  ]),
  // Level 7: the first weapon crate – shoot it and the machine gun mows the groups down.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +150 next to ×3 at about 84 soldiers.
  level('Level 7', 56, { hp: 52000, strikeInterval: 2 }, [
    { left: mul(5), right: add(20), groups: waves(3, 6, 8, 8) },
    { left: add(40), right: mul(4), groups: waves(3, 80, 0, 300), crates: [{ after: 36, hp: 200, content: MG }] },
    { left: add(150), right: mul(3), groups: waves(3, 700, 850, 1000) },
    { left: div(2), right: sub(60), groups: waves(4, 500, 650, 750) },
    { left: mul(4), right: add(400), groups: waves(4, 2000, 2400, 2800) },
    { left: add(700), right: mul(3), groups: waves(4, 7000) },
  ]),
  // Level 8: a soldier crate early, the weapon crate late.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator" (×4 next to +50), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 8', 56, { hp: 60000, strikeInterval: 2 }, [
    { left: add(6), right: mul(2), groups: waves(2, 4, 6, 7) },
    { left: mul(4), right: add(50), groups: waves(3, 45, 0, 90), crates: [{ after: 36, x: -1.5, hp: 150, content: soldiers(30) }] },
    { left: sub(20), right: div(2), groups: waves(3, 75, 85, 95) },
    { left: mul(4), right: add(120), groups: waves(3, 260, 0, 800), crates: [{ after: 36, hp: 600, content: MG }] },
    { left: add(200), right: mul(2), groups: waves(4, 1500, 1800, 2100) },
    { left: mul(5), right: add(1000), groups: waves(4, 8000) },
  ]),
  // Level 9: the weapon crate comes first, then the groups come fast.
  // Traps: gate 3 "Reihenfolge zählt" (+60 before the ×4), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 9', 58, { hp: 75000, strikeInterval: 1.8 }, [
    { left: mul(5), right: add(10), groups: waves(3, 0, 12, 18), crates: [{ after: 28, x: 1.2, hp: 45, content: MG }] },
    { left: add(20), right: mul(3), groups: waves(4, 80, 100, 120) },
    { left: mul(2), right: add(60), groups: waves(5, 220, 270, 320) },
    { left: mul(4), right: div(2), groups: waves(4, 900, 1100, 1300) },
    { left: add(200), right: mul(2), groups: waves(5, 1700, 2100, 2500) },
    { left: mul(5), right: add(1000), groups: waves(5, 11000) },
  ]),
  // Level 10: the first real boss – big HP, fast strikes. Without the machine gun it stands.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator", gate 6 "Große Zahl, schlechte Wahl".
  level('Level 10', 60, { hp: 125000, strikeInterval: 1.5 }, [
    { left: add(5), right: mul(2), groups: waves(2, 4, 6, 6) },
    { left: mul(5), right: add(60), groups: waves(3, 50, 0, 180), crates: [{ after: 36, x: -1.2, hp: 180, content: MG }] },
    { left: mul(3), right: sub(20), groups: waves(4, 500, 600, 700) },
    { left: div(2), right: sub(80), groups: waves(4, 280, 330, 380) },
    { left: add(200), right: mul(4), groups: waves(4, 1300, 0, 2300), crates: [{ after: 40, hp: 5000, content: soldiers(300) }] },
    { left: mul(10), right: add(2000), groups: waves(5, 12000) },
  ]),
];

/** The loaded levels, in play order. */
export const LEVELS: readonly Level[] = LEVEL_DATA.map((data, i) => loadLevel(data, i));
