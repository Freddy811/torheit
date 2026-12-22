/**
 * All levels of the game (`LEVELS`). Levels 11 to 20 come from the generator
 * (generated-levels.ts); here are the 10 hand-built ones of the MVP in the level format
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
 * Ads": the obvious gate is the wrong one. `testing/levels-suite.ts` names them and
 * checks them, plays every gate route of every level (the best one must
 * win, a bad one must lose) and checks the pace: 30–45 s for levels 1–3, up
 * to 60 s after that, and never long without anything happening.
 *
 * Horde sizes (#98): with N soldiers a slow wave is about N (pistol) to 3N
 * (machine gun) and just gets shot down by an army on the best route; a
 * charge is sized so that about 5–10 % of that army fall in the contact
 * fight. Both depend on the army at that point, so changing a gate, a crate
 * or a weapon means resizing every horde behind it.
 *
 * From level 4 on the charges carry shields (`shieldCharge`), so a soldier
 * less costs about a soldier and not the whole army; the slow waves are what
 * stops a wrong gate (#117).
 *
 * Timing: the army runs 10 units/s. A level has sections of one length (4–6 s
 * each, the last one shorter) with the gate near the start; behind it come two or three targets,
 * so there is always something to shoot between two gates. Targets come into
 * range 3 s ahead of the army.
 */

import BEST_ARMIES from './best-armies.json';
import { GENERATED_LEVELS } from './generated-levels.ts';
import { loadLevel, type Level, type LevelData } from './level-format.ts';
import { MG, add, charge, div, lastCharge, mul, planLevel as level, shieldCharge, soldiers, sub, waves } from './level-plan.ts';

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
  level('Level 4', 48, { hp: 3300, strikeInterval: 2 }, [
    { left: add(20), right: mul(15), groups: waves(4, 36, 33) },
    { left: mul(3), right: sub(10), groups: [...waves(4, 59), shieldCharge(22, 2, 13)] },
    { left: add(100), right: mul(3), groups: [...waves(4, 160), shieldCharge(22, 2, 36)] },
    { left: sub(60), right: div(2), groups: [...waves(4, 170), shieldCharge(22, 2, 20)] },
    { left: mul(4), right: add(250), groups: [...waves(4, 500), shieldCharge(22, 2, 65)] },
    { left: add(600), right: mul(3), groups: [lastCharge(22, 240)] },
  ]),
  // Level 5: the lesser evil between two red gates.
  // Trap (gate 2): "Kleine Armee, falscher Multiplikator" – ×5 next to +40 at 3 soldiers.
  level('Level 5', 48, { hp: 4300, strikeInterval: 2 }, [
    { left: mul(2), right: add(2), groups: waves(2, 4, 4) },
    { left: mul(5), right: add(40), groups: [...waves(4, 47), shieldCharge(22, 2, 8)] },
    { left: mul(4), right: add(90), groups: [...waves(4, 160), shieldCharge(22, 2, 31)] },
    { left: div(2), right: sub(40), groups: [...waves(4, 170), shieldCharge(22, 2, 25)] },
    { left: add(220), right: mul(4), groups: [...waves(4, 550), shieldCharge(22, 2, 100)] },
    { left: mul(4), right: add(900), groups: [lastCharge(24, 270)] },
  ]),
  // Level 6: groups all the way, a red last gate.
  // Trap (gate 4): "Reihenfolge zählt" – +130 beats ×2 at about 105 soldiers, the × comes after.
  level('Level 6', 50, { hp: 3100, strikeInterval: 2 }, [
    { left: add(15), right: mul(12), groups: waves(3, 26, 25) },
    { left: mul(4), right: sub(5), groups: [...waves(4, 98), shieldCharge(22, 2, 15)] },
    { left: div(2), right: add(50), groups: [...waves(4, 170), shieldCharge(22, 2, 27)] },
    { left: mul(2), right: add(130), groups: [...waves(4, 200), shieldCharge(22, 2, 47)] },
    { left: mul(5), right: add(800), groups: [...waves(4, 1300), shieldCharge(22, 2, 190)] },
    { left: sub(200), right: div(2), groups: [lastCharge(24, 140)] },
  ]),
  // Level 7: the first weapon crate – shoot it and the machine gun mows the groups down.
  // Trap (gate 3): "Große Zahl, schlechte Wahl" – +120 next to ×3 at about 78 soldiers.
  level('Level 7', 56, { hp: 16000, strikeInterval: 2 }, [
    { left: mul(15), right: add(20), groups: waves(4, 24, 25, 29) },
    { left: add(40), right: mul(4), groups: [...waves(4, 87, 0), shieldCharge(20, 3, 45)], crates: [{ after: 36, hp: 68, content: MG }] },
    { left: add(120), right: mul(3), groups: [...waves(5, 730, 660), shieldCharge(28, 3, 77)] },
    { left: div(2), right: sub(40), groups: [...waves(5, 510, 470), shieldCharge(28, 3, 90)] },
    { left: mul(4), right: add(410), groups: [...waves(5, 2300, 2000), shieldCharge(28, 3, 250)] },
    { left: add(800), right: mul(3), groups: [lastCharge(28, 830)] },
  ]),
  // Level 8: a soldier crate early, the weapon crate late.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator" (×4 next to +50), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 8', 56, { hp: 17000, strikeInterval: 2 }, [
    { left: add(6), right: mul(5), groups: waves(2, 12, 11, 17) },
    { left: mul(4), right: add(50), groups: [...waves(4, 73, 0), shieldCharge(22, 3, 17)], crates: [{ after: 36, x: -1.5, hp: 51, content: soldiers(30) }] },
    { left: sub(20), right: div(2), groups: [...waves(4, 71, 60), shieldCharge(22, 3, 13)] },
    { left: mul(4), right: add(150), groups: [...waves(4, 320, 0), shieldCharge(28, 3, 94)], crates: [{ after: 36, hp: 300, content: MG }] },
    { left: add(200), right: mul(2), groups: [...waves(5, 840, 820), shieldCharge(28, 3, 170)] },
    { left: mul(5), right: add(1400), groups: [lastCharge(28, 850)] },
  ]),
  // Level 9: the weapon crate comes first, then the hordes get huge.
  // Traps: gate 3 "Reihenfolge zählt" (+50 before the ×4), gate 5 "Große Zahl, schlechte Wahl".
  level('Level 9', 58, { hp: 21000, strikeInterval: 1.8 }, [
    { left: mul(8), right: add(10), groups: waves(3, 0, 54, 47), crates: [{ after: 28, x: 1.2, hp: 21, content: MG }] },
    { left: add(20), right: mul(3), groups: [...waves(5, 130, 140), shieldCharge(28, 3, 15)] },
    { left: mul(2), right: add(50), groups: [...waves(5, 230, 200), shieldCharge(28, 3, 37)] },
    { left: mul(4), right: div(2), groups: [...waves(5, 570, 530), shieldCharge(28, 3, 120)] },
    { left: add(200), right: mul(2), groups: [...waves(6, 1900, 1600), shieldCharge(28, 3, 190)] },
    { left: mul(5), right: add(2000), groups: [lastCharge(28, 1100)] },
  ]),
  // Level 10: the first real boss – big HP, fast strikes. Without the machine gun it stands.
  // Traps: gate 2 "Kleine Armee, falscher Multiplikator", gate 6 "Große Zahl, schlechte Wahl".
  level('Level 10', 60, { hp: 39000, strikeInterval: 1.5 }, [
    { left: add(5), right: mul(4), groups: waves(2, 8, 7, 12) },
    { left: mul(5), right: add(60), groups: [...waves(4, 66, 0), shieldCharge(20, 3, 28)], crates: [{ after: 36, x: -1.2, hp: 85, content: MG }] },
    { left: mul(3), right: add(100), groups: [...waves(5, 440, 480), shieldCharge(28, 3, 86)] },
    { left: div(2), right: sub(70), groups: [...waves(5, 320, 270), shieldCharge(28, 3, 50)] },
    { left: add(250), right: mul(4), groups: [...waves(6, 1300, 0), shieldCharge(28, 3, 250)], crates: [{ after: 40, hp: 720, content: soldiers(300) }] },
    { left: mul(10), right: add(4500), groups: [lastCharge(28, 2700)] },
  ]),
];

/**
 * The loaded levels, in play order: the hand-built ones, then 11 to 20 from the
 * generator. `bestArmy` is stored, as the level checker is too slow for the
 * game: after a change to a level or the game rules `npm run levels` writes
 * best-armies.json anew; levels-1-10.test.ts and so on fail as long as it is out of date.
 */
export const LEVELS: readonly Level[] = [...LEVEL_DATA, ...GENERATED_LEVELS.map(({ data }) => data)].map((data, i) => ({
  ...loadLevel(data, i),
  bestArmy: BEST_ARMIES[i]!,
}));
