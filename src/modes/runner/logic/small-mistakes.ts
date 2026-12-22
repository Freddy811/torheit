/**
 * What a small mistake costs (#117): plays a route again with a few soldiers
 * more or fewer and compares what is left at the end. For the level generator,
 * which throws away levels that hang on a single soldier, and the balancing
 * tests.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { GateWay } from '../../../core/logic/gate-pairs.ts';
import { checkLevel } from './level-check.ts';
import type { Level } from './level-format.ts';

export interface SmallMistake {
  readonly name: string;
  /** Gate behind which the army changes, from 0. */
  readonly gate: number;
  readonly army: (count: number) => number;
}

/** One soldier more or less behind the first gate, 5 % behind each of the `gates` − 1 others (behind the first that is less than a soldier). */
export function smallMistakes(gates: number): SmallMistake[] {
  const mistakes: SmallMistake[] = [
    { name: '1 soldier less behind gate 1', gate: 0, army: (n) => n - 1 },
    { name: '1 soldier more behind gate 1', gate: 0, army: (n) => n + 1 },
  ];
  for (let gate = 1; gate < gates; gate++) {
    mistakes.push(
      { name: `5 % less behind gate ${gate + 1}`, gate, army: (n) => Math.round(n * 0.95) },
      { name: `5 % more behind gate ${gate + 1}`, gate, army: (n) => Math.round(n * 1.05) },
    );
  }
  return mistakes;
}

/** Soldiers left at the end of `route` after `mistake`, as a share of `army`, what is left without it; 0 if the level is lost. */
export function shareAfter(level: Level, route: readonly GateWay[], army: number, mistake: SmallMistake): number {
  const { best } = checkLevel(level, { route, change: mistake });
  return best ? best.army / army : 0;
}

/** The biggest change of what is left at the end by any small mistake, as a share: 0.1 = 10 % more or fewer soldiers, 1 = the level is lost. */
export function worstSmallMistake(level: Level, route: readonly GateWay[], army: number): number {
  return Math.max(...smallMistakes(route.length).map((mistake) => Math.abs(shareAfter(level, route, army, mistake) - 1)));
}
