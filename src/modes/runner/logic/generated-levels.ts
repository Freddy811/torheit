/**
 * Levels 11 to 20 (#39): made by level-generator.ts and shipped as data, so
 * the game never has to wait for the generator and everyone plays exactly the
 * levels that were tested. `npm run levels` writes generated-levels.json anew
 * after a change to the generator, its blocks or the game rules;
 * generated-levels-11-20.test.ts and so on fail as long as the file is out of date.
 *
 * Pure logic: no DOM, no Three.js.
 */

import json from './generated-levels.json';
import type { LevelData } from './level-format.ts';

export interface StoredLevel {
  /** Level number, also the seed it was made with. */
  readonly number: number;
  /** The attempt that passed, so that one level can be made again without all the failed ones. */
  readonly attempt: number;
  readonly data: LevelData;
}

/** `loadLevel` checks the data, so the cast hides nothing. */
export const GENERATED_LEVELS = json as unknown as readonly StoredLevel[];
