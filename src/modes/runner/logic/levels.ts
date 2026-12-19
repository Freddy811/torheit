/**
 * The 10 hand-built levels of the MVP in the level format
 * (`level-format.ts`), following the GDD "Schwierigkeitskurve":
 *
 * - Levels 1–3: only +N and ×N gates; enemy hordes and soldier crates to
 *   shoot; one small charge right at the start shows what contact costs, and
 *   a single wrong gate never costs the victory (learn to steer).
 * - Levels 4–6: −N and ÷N gates; in almost every section a horde charges and
 *   part of it gets through, also on the best route (learn to count).
 * - Levels 7–10: weapon crates, level 10 is the first real boss (understand
 *   firepower).
 *
 * From level 4 on every level has at least one trap from "Fallen wie in den
 * Ads": the obvious gate is the wrong one. `levels.test.ts` names them and
 * checks them, plays every gate route of every level (the best one must
 * win, a bad one must lose) and checks the pace: 30–45 s for levels 1–3, up
 * to 60 s after that, and never long without anything happening.
 *
 * Horde sizes (#98): with N soldiers a slow wave is about N (pistol) to 3N
 * (machine gun) and just gets shot down by an army on the best route; a
 * `charge` is sized so that about 5–10 % of that army fall in the contact
 * fight. Both depend on the army at that point, so changing a gate, a crate
 * or a weapon means resizing every horde behind it.
 *
 * Timing: the army runs 10 units/s. A level has sections of one length (4–6 s
 * each, the last one shorter) with the gate near the start; behind it come two or three targets,
 * so there is always something to shoot between two gates. Targets come into
 * range 3 s ahead of the army.
 */

import { groupHalfLength } from '../../../core/logic/enemies.ts';
import { FORMATION_SPACING } from '../../../core/logic/formation.ts';
import type { Gate } from '../../../core/logic/gates.ts';
import { DEFAULT_FINALE_LENGTH, loadLevel, type CrateData, type Level, type LevelData } from './level-format.ts';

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
/**
 * The last section is shorter, so the boss follows soon after the last gate and
 * group, but long enough for the last horde to wait in front of the boss and
 * storm a good way towards the army (#110).
 */
const LAST_LENGTH = 50;
/** Kept free between the last horde's rear row and the end of the bridge: the boss stands there. */
const BOSS_ROOM = 4.5;
/** Kept free between two hordes that wait one behind the other. */
const WAIT_GAP = 1.5;
/**
 * A waiting horde meets the army this much (nothing anyone sees) later than
 * planned: the planned moment it comes into range falls right between two
 * steps of the logic, and rounding alone would decide who shoots first.
 */
const TIE_BREAK = 1e-6;

interface GroupPlan {
  /**
   * Where the group's centre would meet the army's, measured from the
   * section's gate (may lie beyond the section). With speed 3 the army opens
   * fire 23 units before that point, and contact comes up to 12 units before it.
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
 * Builds level data from a plan with sections of `length`.
 *
 * A group is placed as far behind its meeting point as it walks until the army
 * gets there. Where that is past the end of the bridge (every fast horde), it
 * waits on the bridge instead, the last one at the boss's feet and the others
 * in a row in front of it, and sets off just in time (`wake`). From then on it
 * is exactly where it would have been, so waiting changes nothing in a fight
 * as long as a group sets off before it comes into range (levels.test.ts).
 */
function level(
  name: string,
  length: number,
  boss: { hp: number; strikeInterval: number },
  sections: readonly SectionPlan[],
): LevelData {
  // From the last group to the first: each waits in front of the one behind it.
  const placed = new Map<GroupPlan, { at: number; wake?: number }>();
  let free = (sections.length - 1) * length + LAST_LENGTH + DEFAULT_FINALE_LENGTH - BOSS_ROOM;
  const all = sections.flatMap(({ groups = [] }, i) =>
    groups.map((group) => ({ group, start: i * length, meet: i * length + GATE_AT + group.meet })),
  );
  for (const { group, start, meet } of all.sort((a, b) => b.meet - a.meet)) {
    const half = groupHalfLength(group.count, FORMATION_SPACING);
    const walkFrom = meet * (1 + group.speed / RUN_SPEED);
    const waitAt = free - half;
    if (walkFrom <= waitAt) {
      placed.set(group, { at: walkFrom - start });
    } else {
      placed.set(group, { at: waitAt - start, wake: (waitAt - meet - TIE_BREAK) * (1 + RUN_SPEED / group.speed) });
      free = waitAt - half - WAIT_GAP;
    }
  }

  return {
    name,
    startArmy: 1,
    sections: sections.map(({ left, right, crates = [], groups = [] }, i) => ({
      length: i === sections.length - 1 ? LAST_LENGTH : length,
      gates: { at: GATE_AT, left, right },
      crates: crates.map(({ after, ...crate }) => ({ ...crate, at: GATE_AT + after })),
      enemies: groups.map((group) => {
        const { meet: _, ...data } = group;
        return { ...data, ...placed.get(group)! };
      }),
    })),
    finale: { boss: { ...boss, strike: { kind: 'fraction', fraction: 0.3 } } },
  };
}

/** Enemies of a section in slow waves of 18 units (about 2 s) one after another; 0 leaves a wave out. */
const waves = (speed: number, ...counts: number[]): GroupPlan[] =>
  counts
    .map((count, i) => ({ meet: 25 + 18 * i, count, speed, x: i % 2 === 0 ? -0.8 : 0.8 }))
    .filter((group) => group.count > 0);

/**
 * Where a charging horde meets the army, as the section's 1st, 2nd or 3rd
 * wave. The 3rd is a bit early, so the fight is over before the next gate.
 */
const CHARGE_MEET = { 1: 25, 2: 43, 3: 53 } as const;

/**
 * The charge of the last section meets the army sooner: it storms as soon as
 * the army is through the gate, so it can wait in front of the boss.
 */
const LAST_CHARGE_MEET = 13;

/**
 * A horde that storms towards the army as the `slot`-th wave of a section. It
 * is under fire for a much shorter time than a slow wave, so part of it gets
 * through. The speed also sets how hard a mistake hits: the faster the horde,
 * the less its losses depend on the army's size, and the milder the fight
 * goes for an army that is a little too small.
 */
const charge = (speed: number, slot: keyof typeof CHARGE_MEET, count: number): GroupPlan => ({
  meet: CHARGE_MEET[slot],
  count,
  speed,
  x: slot === 2 ? 0.8 : -0.8,
});

/** The last section's charge, which the boss sends from his feet. */
const lastCharge = (speed: number, count: number): GroupPlan => ({ meet: LAST_CHARGE_MEET, count, speed, x: 0 });

export const LEVEL_DATA: readonly LevelData[] = [
  // Level 1: only + and ×. A first small charge costs a soldier or two, then one horde after the other falls.
  level('Level 1', 46, { hp: 3700, strikeInterval: 2.5 }, [
    { left: add(12), right: mul(12), groups: [...waves(3, 14), charge(20, 2, 14)] },
    { left: mul(3), right: add(15), groups: waves(3, 43, 50) },
    { left: add(70), right: mul(4), groups: waves(3, 150, 175) },
    { left: mul(2), right: add(100), groups: waves(3, 255, 290) },
    { left: add(200), right: mul(2), groups: waves(3, 495, 570) },
    { left: mul(2), right: add(400), groups: waves(3, 1400) },
  ]),
  // Level 2: + and ×, the first crates: shoot them for more soldiers.
  level('Level 2', 44, { hp: 7700, strikeInterval: 2.5 }, [
    { left: mul(8), right: add(8), groups: [charge(20, 1, 16)], crates: [{ after: 25, x: 1.2, hp: 13, content: soldiers(5) }] },
    { left: add(28), right: mul(4), groups: waves(3, 52, 59) },
    { left: mul(3), right: add(60), groups: waves(3, 135, 200), crates: [{ after: 25, x: -1.2, hp: 100, content: soldiers(40) }] },
    { left: add(150), right: mul(2), groups: waves(3, 295, 340) },
    { left: mul(3), right: add(400), groups: waves(3, 920, 1060) },
    { left: add(700), right: mul(2), groups: waves(3, 2450) },
  ]),
  // Level 3: + and ×, groups and crates mixed.
  level('Level 3', 46, { hp: 12900, strikeInterval: 2.5 }, [
    { left: add(12), right: mul(12), groups: [...waves(3, 14), charge(20, 2, 14)] },
    { left: mul(4), right: add(25), groups: waves(3, 55, 81), crates: [{ after: 27, x: -1.2, hp: 40, content: soldiers(20) }] },
    { left: mul(2), right: add(80), groups: waves(3, 160, 160) },
    { left: mul(3), right: add(200), groups: waves(3, 400, 400) },
    { left: add(600), right: mul(2), groups: waves(3, 860, 1180), crates: [{ after: 27, x: 1.2, hp: 750, content: soldiers(200) }] },
    { left: mul(3), right: add(1200), groups: waves(3, 3550) },
  ]),
  // Level 4: the first red gates; from here on a charge in almost every section gets through.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +100 next to ×3 at about 59 soldiers.
  level('Level 4', 48, { hp: 2650, strikeInterval: 2 }, [
    { left: add(20), right: mul(15), groups: waves(4, 23, 24) },
    { left: mul(3), right: sub(10), groups: [...waves(4, 68), charge(22, 2, 54)] },
    { left: add(100), right: mul(3), groups: [...waves(4, 160), charge(22, 2, 140)] },
    { left: sub(60), right: div(2), groups: [...waves(4, 110), charge(22, 2, 92)] },
    { left: mul(4), right: add(250), groups: [...waves(4, 325), charge(22, 2, 270)] },
    { left: add(600), right: mul(3), groups: [lastCharge(22, 790)] },
  ]),
  // Level 5: the lesser evil between two red gates.
  // Trap (gate 2): "Kleine Armee, falscher Multiplikator" – ×5 next to +40 at 3 soldiers.
  level('Level 5', 48, { hp: 3650, strikeInterval: 2 }, [
    { left: mul(2), right: add(2), groups: waves(2, 4, 4) },
    { left: mul(5), right: add(40), groups: [...waves(4, 47), charge(22, 2, 38)] },
    { left: mul(4), right: add(90), groups: [...waves(4, 150), charge(22, 2, 130)] },
    { left: div(2), right: sub(40), groups: [...waves(4, 115), charge(22, 2, 93)] },
    { left: add(220), right: mul(4), groups: [...waves(4, 335), charge(22, 2, 270)] },
    { left: mul(4), right: add(900), groups: [lastCharge(24, 1040)] },
  ]),
  // Level 6: groups all the way, a red last gate.
  // Trap (gate 4): "Reihenfolge zählt" – +130 beats ×2 at about 105 soldiers, the × comes after.
  level('Level 6', 50, { hp: 1960, strikeInterval: 2 }, [
    { left: add(15), right: mul(12), groups: waves(3, 20, 20) },
    { left: mul(4), right: sub(5), groups: [...waves(4, 70), charge(22, 2, 55)] },
    { left: div(2), right: add(50), groups: [...waves(4, 115), charge(22, 2, 93)] },
    { left: mul(2), right: add(130), groups: [...waves(4, 200), charge(22, 2, 175)] },
    { left: mul(5), right: add(800), groups: [...waves(4, 900), charge(22, 2, 720)] },
    { left: sub(200), right: div(2), groups: [lastCharge(24, 540)] },
  ]),
  // Level 7: the first weapon crate – shoot it and the machine gun mows the groups down.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +120 next to ×3 at about 78 soldiers.
  level('Level 7', 56, { hp: 10000, strikeInterval: 2 }, [
    { left: mul(15), right: add(20), groups: waves(4, 20, 20, 25) },
    { left: add(40), right: mul(4), groups: [...waves(4, 74, 0), charge(20, 3, 205)], crates: [{ after: 36, hp: 100, content: MG }] },
    { left: add(120), right: mul(3), groups: [...waves(5, 465, 465), charge(28, 3, 380)] },
    { left: div(2), right: sub(60), groups: [...waves(5, 335, 335), charge(28, 3, 280)] },
    { left: mul(4), right: add(410), groups: [...waves(5, 1140, 1140), charge(28, 3, 940)] },
    { left: add(800), right: mul(3), groups: [lastCharge(28, 2800)] },
  ]),
  // Level 8: a soldier crate early, the weapon crate late.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator" (×4 next to +50), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 8', 56, { hp: 11900, strikeInterval: 2 }, [
    { left: add(6), right: mul(5), groups: waves(2, 10, 10, 14) },
    { left: mul(4), right: add(50), groups: [...waves(4, 62, 0), charge(22, 3, 75)], crates: [{ after: 36, x: -1.5, hp: 75, content: soldiers(30) }] },
    { left: sub(20), right: div(2), groups: [...waves(4, 67, 67), charge(22, 3, 53)] },
    { left: mul(4), right: add(150), groups: [...waves(4, 195, 0), charge(28, 3, 380)], crates: [{ after: 36, hp: 300, content: MG }] },
    { left: add(200), right: mul(2), groups: [...waves(5, 970, 970), charge(28, 3, 670)] },
    { left: mul(5), right: add(1400), groups: [lastCharge(28, 3350)] },
  ]),
  // Level 9: the weapon crate comes first, then the hordes get huge.
  // Traps: gate 3 "Reihenfolge zählt" (+50 before the ×4), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 9', 58, { hp: 16500, strikeInterval: 1.8 }, [
    { left: mul(8), right: add(10), groups: waves(3, 0, 39, 40), crates: [{ after: 28, x: 1.2, hp: 23, content: MG }] },
    { left: add(20), right: mul(3), groups: [...waves(5, 99, 99), charge(28, 3, 70)] },
    { left: mul(2), right: add(50), groups: [...waves(5, 215, 215), charge(28, 3, 165)] },
    { left: mul(4), right: div(2), groups: [...waves(5, 660, 660), charge(28, 3, 450)] },
    { left: add(200), right: mul(2), groups: [...waves(6, 1200, 1200), charge(28, 3, 880)] },
    { left: mul(5), right: add(2000), groups: [lastCharge(28, 4300)] },
  ]),
  // Level 10: the first real boss – big HP, fast strikes. Without the machine gun it stands.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator", gate 6 "Große Zahl, schlechte Wahl".
  level('Level 10', 60, { hp: 39000, strikeInterval: 1.5 }, [
    { left: add(5), right: mul(4), groups: waves(2, 7, 7, 7) },
    { left: mul(5), right: add(60), groups: [...waves(4, 60, 0), charge(20, 3, 165)], crates: [{ after: 36, x: -1.2, hp: 90, content: MG }] },
    { left: mul(3), right: add(100), groups: [...waves(5, 390, 390), charge(28, 3, 320)] },
    { left: div(2), right: sub(80), groups: [...waves(5, 215, 215), charge(28, 3, 195)] },
    { left: add(250), right: mul(4), groups: [...waves(6, 630, 0), charge(28, 3, 1040)], crates: [{ after: 40, hp: 1200, content: soldiers(300) }] },
    { left: mul(10), right: add(4500), groups: [lastCharge(28, 10000)] },
  ]),
];

/** The loaded levels, in play order. */
export const LEVELS: readonly Level[] = LEVEL_DATA.map((data, i) => loadLevel(data, i));
