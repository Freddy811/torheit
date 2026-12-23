/**
 * The building kit of a level (`level-format.ts`): turns a plan, what stands
 * behind which gate and where the army meets it, into level data. Used by the
 * hand-built levels (levels.ts) and the generator (level-generator.ts).
 *
 * Pure logic: no DOM, no Three.js.
 */

import { SHIELD_ENEMY_HP, groupHalfLength, type EnemyType } from '../../../core/logic/enemies.ts';
import { FORMATION_SPACING } from '../../../core/logic/formation.ts';
import type { Gate } from '../../../core/logic/gates.ts';
import { DEFAULT_FINALE_LENGTH, type CrateData, type EnemyPartData, type LevelData, type MixedGroupData, type ObstacleData } from './level-format.ts';
import { RUN_SPEED } from './runner-config.ts';

export { RUN_SPEED };

/** The army's weapon, one stage up. */
export const STAGE_UP = { kind: 'weapon' } as const;
export const soldiers = (amount: number) => ({ kind: 'soldiers', amount }) as const;
export const add = (value: number) => ({ op: 'add', value }) as const;
export const sub = (value: number) => ({ op: 'sub', value }) as const;
export const mul = (value: number) => ({ op: 'mul', value }) as const;
export const div = (value: number) => ({ op: 'div', value }) as const;

/** A gate stands this far into its section: the first one comes after 1.8 s. */
export const GATE_AT = 18;
/**
 * The last section is shorter, so the boss follows soon after the last gate and
 * group, but long enough for the last horde to wait in front of the boss and
 * storm a good way towards the army (#110).
 */
export const LAST_LENGTH = 50;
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

export interface GroupPlan {
  /**
   * Where the group's centre would meet the army's, measured from the
   * section's gate (may lie beyond the section). With speed 3 the army opens
   * fire 23 units before that point, and contact comes up to 12 units before it.
   */
  readonly meet: number;
  readonly count: number;
  readonly speed: number;
  readonly x?: number;
  /** HP of each enemy. Default: one hit is enough. */
  readonly hp?: number;
  readonly type?: EnemyType;
}

/** A mixed group (#46). It stands on the bridge from the start, all parts behind each other, and sets off as one. */
export interface MixPlan {
  /** Middle of the first part, measured from the section's gate. */
  readonly after: number;
  /** How close the army is to it when they set off. */
  readonly wake: number;
  readonly x?: number;
  readonly mix: readonly EnemyPartData[];
}

export interface CratePlan extends Omit<CrateData, 'at'> {
  /** Distance behind the section's gate (must lie inside the section). */
  readonly after: number;
}

export interface ObstaclePlan extends Omit<ObstacleData, 'at'> {
  /** Distance behind the section's gate, before the next one (may lie in the next section). */
  readonly after: number;
}

/** What stands behind the gate of a section. */
interface TargetsPlan {
  readonly crates?: readonly CratePlan[];
  readonly groups?: readonly (GroupPlan | MixPlan)[];
  readonly obstacles?: readonly ObstaclePlan[];
}

export interface PairPlan extends TargetsPlan {
  readonly left: Gate;
  readonly right: Gate;
}

/** A single gliding gate in place of the pair. */
export interface GlidePlan extends TargetsPlan {
  readonly gate: Gate;
  readonly phase: number;
}

export type SectionPlan = PairPlan | GlidePlan;

export interface BossPlan {
  readonly hp: number;
  readonly strikeInterval: number;
  /** Share of the army a strike takes, default `STRIKE_FRACTION`. */
  readonly strikeFraction?: number;
  /** Soldiers a strike takes at least, default 1. */
  readonly strikeAtLeast?: number;
}

/** Share of the army a boss strike takes up to level 20. */
export const STRIKE_FRACTION = 0.3;

/**
 * Builds level data from a plan with sections of `length`.
 *
 * A group is placed as far behind its meeting point as it walks until the army
 * gets there. Where that is past the end of the bridge (every fast horde), it
 * waits on the bridge instead, the last one at the boss's feet and the others
 * in a row in front of it, and sets off just in time (`wake`). From then on it
 * is exactly where it would have been, so waiting changes nothing in a fight
 * as long as a group sets off before it comes into range (testing/levels-suite.ts).
 */
export function planLevel(
  name: string,
  length: number,
  { hp, strikeInterval, strikeFraction = STRIKE_FRACTION, strikeAtLeast }: BossPlan,
  sections: readonly SectionPlan[],
): LevelData {
  // From the last group to the first: each waits in front of the one behind it.
  const placed = new Map<GroupPlan, { at: number; wake?: number }>();
  let free = (sections.length - 1) * length + LAST_LENGTH + DEFAULT_FINALE_LENGTH - BOSS_ROOM;
  const all = sections.flatMap(({ groups = [] }, i) =>
    groups.flatMap((group) => ('mix' in group ? [] : [group])).map((group) => ({ group, start: i * length, meet: i * length + GATE_AT + group.meet })),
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

  const obstacles = sections.map((): ObstacleData[] => []);
  sections.forEach((section, i) => {
    for (const { after, ...obstacle } of section.obstacles ?? []) {
      const at = GATE_AT + after;
      if (at < length) obstacles[i]!.push({ ...obstacle, at });
      else obstacles[i + 1]!.push({ ...obstacle, at: at - length });
    }
  });

  return {
    name,
    startArmy: 1,
    sections: sections.map(({ crates = [], groups = [], ...section }, i) => ({
      length: i === sections.length - 1 ? LAST_LENGTH : length,
      gates: 'gate' in section ? { at: GATE_AT, gate: section.gate, phase: section.phase } : { at: GATE_AT, left: section.left, right: section.right },
      crates: crates.map(({ after, ...crate }) => ({ ...crate, at: GATE_AT + after })),
      enemies: groups.map((group) => {
        if ('mix' in group) return mixedGroup(group, GATE_AT);
        const { meet: _, ...data } = group;
        return { ...data, ...placed.get(group)! };
      }),
      ...(obstacles[i]!.length > 0 ? { obstacles: obstacles[i]! } : {}),
    })),
    finale: { boss: { hp, strikeInterval, strike: { kind: 'fraction', fraction: strikeFraction, ...(strikeAtLeast ? { atLeast: strikeAtLeast } : {}) } } },
  };
}

/** `plan` as level data, with its gate at `gateAt`. */
export const mixedGroup = ({ after, ...group }: MixPlan, gateAt: number): MixedGroupData => ({ ...group, at: gateAt + after });

/** Enemies of a section in slow waves of 18 units (about 2 s) one after another; 0 leaves a wave out. */
export const waves = (speed: number, ...counts: number[]): GroupPlan[] =>
  counts
    .map((count, i) => ({ meet: 25 + 18 * i, count, speed, x: i % 2 === 0 ? -0.8 : 0.8 }))
    .filter((group) => group.count > 0);

/**
 * Where a charging horde meets the army, as the section's 1st, 2nd or 3rd
 * wave. The 3rd is a bit early, so the fight is over before the next gate.
 */
export const CHARGE_MEET = { 1: 25, 2: 43, 3: 53 } as const;

/**
 * The charge of the last section meets the army sooner: it storms as soon as
 * the army is through the gate, so it can wait in front of the boss.
 */
export const LAST_CHARGE_MEET = 13;

/**
 * A horde that storms towards the army as the `slot`-th wave of a section. It
 * is under fire for a much shorter time than a slow wave, so part of it gets
 * through. Without shields only for levels 1 to 3: see `shieldCharge`.
 */
export const charge = (speed: number, slot: keyof typeof CHARGE_MEET, count: number): GroupPlan => ({
  meet: CHARGE_MEET[slot],
  count,
  speed,
  x: slot === 2 ? 0.8 : -0.8,
});

/**
 * The charge from level 4 on (#117): far fewer enemies, but with shields. Most
 * of them get through whatever the army shoots, so an army that is a little too
 * small loses about as many soldiers as the planned one, not several times as many.
 */
export const shieldCharge = (speed: number, slot: keyof typeof CHARGE_MEET, count: number): GroupPlan => ({
  ...charge(speed, slot, count),
  hp: SHIELD_ENEMY_HP,
});

/** The last section's charge with shields, which the boss sends from his feet. */
export const lastCharge = (speed: number, count: number): GroupPlan => ({
  meet: LAST_CHARGE_MEET,
  count,
  speed,
  x: 0,
  hp: SHIELD_ENEMY_HP,
});
