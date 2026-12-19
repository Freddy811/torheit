import type { LevelRun } from './level-run.ts';
import { WEAPONS } from '../../../core/logic/weapons.ts';

/**
 * Whether it is time to tell the player about shooting gates (#129): one is
 * close enough ahead to be shot at, whichever side the army runs on.
 */
export function shootingGateInRange(level: LevelRun): boolean {
  const { range } = WEAPONS[level.armament.weapon];
  for (const { pair } of level.gates.shooting) {
    const ahead = pair.distance - level.army.distance;
    if (ahead > 0 && ahead <= range) return true;
  }
  return false;
}
