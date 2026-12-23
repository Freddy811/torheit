/**
 * What is heard of a level (#43): turns what `stepLevel` reported into sound
 * cues. The logic is ahead of the screen by the flight of the shots, so the
 * sounds wait for it, like the views do.
 *
 * Pure logic: no Web Audio.
 */

import { createRandom, mixSeed } from '../../../core/logic/random.ts';
import {
  createShotSounds,
  gateCues,
  resetShotSounds,
  shotCues,
  type Shooter,
  type ShotSounds,
  type SoundCue,
} from '../../../core/logic/sound-cues.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import { FALL_TIME, SLAM } from './boss-motion.ts';
import type { LevelRun } from './level-run.ts';

/** An obstacle takes soldiers in every frame; their fall is heard at most this often (seconds). */
const LOSS_PAUSE = 0.15;
/** The new weapon or upgrade is heard this long after its crate bursts. */
const AFTER_BURST = 0.12;

/** To be played when the beaten boss begins to topple: it is heard hitting the bridge. The delay is game time, so it fits in slow motion, too. */
export const BOSS_FALL: SoundCue = { sound: 'bossFall', delay: FALL_TIME };

export interface LevelSounds {
  readonly shots: ShotSounds;
  /** Seconds until falling soldiers may be heard again. */
  lossWait: number;
  readonly random: () => number;
}

export function createLevelSounds(): LevelSounds {
  return { shots: createShotSounds(), lossWait: 0, random: createRandom(mixSeed(43)) };
}

/** For a new level. */
export function resetLevelSounds(sounds: LevelSounds): void {
  resetShotSounds(sounds.shots);
  sounds.lossWait = 0;
}

/** What `level.hits`, `level.gateEvents` … of the last `stepLevel` sound like. `weapon` and `flightTime`: see `shotCues`. */
export function levelCues(
  sounds: LevelSounds,
  level: Pick<LevelRun, 'army' | 'field' | 'hits' | 'gateEvents' | 'contacts' | 'bounces' | 'obstacleHits' | 'arrowHits' | 'strikes'>,
  weapon: WeaponId,
  dt: number,
  flightTime: (shooter: Shooter, distance: number) => number,
): SoundCue[] {
  const cues: SoundCue[] = [];
  const { army, hits } = level;
  for (const e of level.gateEvents) if (e.type === 'gate') cues.push(...gateCues(e.gate));

  shotCues(sounds.shots, hits, weapon, army.distance, dt, flightTime, sounds.random, cues);
  for (const { target, destroyed, by, z } of hits) {
    if (target.kind !== 'crate' || !destroyed) continue;
    const delay = flightTime(by ?? weapon, z - army.distance);
    cues.push({ sound: 'crate', delay });
    const { kind } = level.field.crates[target.index]!.crate.content;
    if (kind === 'weapon' || kind === 'boost') cues.push({ sound: 'weapon', delay: delay + AFTER_BURST });
  }

  sounds.lossWait -= dt;
  const fell = (e: { readonly lost: number }): boolean => e.lost > 0;
  const losses = [level.contacts, level.bounces, level.obstacleHits, level.arrowHits];
  if (sounds.lossWait <= 0 && losses.some((events) => events.some(fell))) {
    sounds.lossWait = LOSS_PAUSE;
    cues.push({ sound: 'loss' });
  }
  for (let i = 0; i < level.strikes.length; i++) cues.push({ sound: 'bossStrike', delay: SLAM });
  return cues;
}
