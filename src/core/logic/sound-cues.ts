/**
 * What sounds when, how loud and how high (#43, GDD "Look & Feel > Sound").
 * A cue is one sound to play; core/audio/sound-player.ts plays it.
 *
 * Shots are throttled: however many soldiers fire, each kind of shooter is
 * heard at most `SHOTS[…].perSecond` times a second. A bigger army sounds
 * denser, a little fuller and deeper, never like one sound per soldier.
 *
 * Pure logic: no Web Audio.
 */

import { isGoodGate, type Gate } from './gates.ts';
import type { SoundId } from './sound-synth.ts';
import type { VehicleKind } from './vehicles.ts';
import { WEAPONS, isWeaponId, type HitEvent, type WeaponId } from './weapons.ts';

export interface SoundCue {
  readonly sound: SoundId;
  /** Share of the sound's own volume (`VOLUME`). Default 1. */
  readonly gain?: number;
  /** Pitch, in semitones above the sound as it was made. Default 0. */
  readonly semitones?: number;
  /** Seconds until it plays. Default 0. */
  readonly delay?: number;
}

/** How loud each sound is next to the others. */
export const VOLUME: Readonly<Record<SoundId, number>> = {
  pling: 0.5,
  badGate: 0.4,
  weapon: 0.35,
  pistol: 0.3,
  mp: 0.22,
  shotgun: 0.4,
  machineGun: 0.22,
  rocket: 0.35,
  explosion: 0.28,
  laser: 0.2,
  tank: 0.5,
  helicopter: 0.22,
  crate: 0.5,
  loss: 0.5,
  bossStrike: 0.7,
  coin: 0.4,
  victory: 0.45,
  defeat: 0.45,
};

/** Who shoots: the soldiers with a weapon, or a vehicle with its own gun. */
export type Shooter = WeaponId | VehicleKind;

/** At most this many shots per second are heard. */
const SHOTS: Readonly<Record<Shooter, number>> = {
  pistol: 8,
  mp: 14,
  shotgun: 5,
  machineGun: 14,
  rocket: 4,
  laser: 7,
  tank: 4,
  helicopter: 6,
};

/** Sounds playing at the same time; shots leave room for everything else. */
export const MAX_VOICES = 20;
export const MAX_VOICES_FOR_SHOTS = 12;

const BACKGROUND: ReadonlySet<SoundId> = new Set<SoundId>([...(Object.keys(SHOTS) as Shooter[]), 'explosion']);

/** Whether `sound` may start while `voices` others play. */
export function hasRoom(sound: SoundId, voices: number): boolean {
  return voices < (BACKGROUND.has(sound) ? MAX_VOICES_FOR_SHOTS : MAX_VOICES);
}

/** Pentatonic: any two plings in a row sound right together. */
const SCALE = [0, 2, 4, 7, 9] as const;
const LOWEST_STEP = -2;
const HIGHEST_STEP = 12;

/**
 * Pitch of the pling of a good gate in semitones: the bigger its number, the
 * higher. "+5" is the sound as it was made; a "×" gate starts where "+100" is.
 */
export function plingPitch(gate: Gate): number {
  if (gate.op === 'weapon') return 0;
  const value = Math.max(1, gate.value);
  const step = gate.op === 'mul' ? 5 + 2 * Math.log2(value) : 1.3 * Math.log2(value / 5);
  const whole = Math.round(Math.max(LOWEST_STEP, Math.min(HIGHEST_STEP, step)));
  const octave = Math.floor(whole / SCALE.length);
  return 12 * octave + SCALE[whole - octave * SCALE.length]!;
}

/** The army went through `gate` (a shooting gate with its value at that moment). */
export function gateCues(gate: Gate): SoundCue[] {
  if (gate.op === 'weapon') return [{ sound: 'weapon' }];
  if (!isGoodGate(gate)) return [{ sound: 'badGate' }];
  const semitones = plingPitch(gate);
  const pling: SoundCue = { sound: 'pling', semitones };
  if (gate.op !== 'mul') return [pling];
  // A "×" gate is worth a chord.
  return [
    pling,
    { sound: 'pling', gain: 0.7, semitones: semitones + 4, delay: 0.07 },
    { sound: 'pling', gain: 0.7, semitones: semitones + 7, delay: 0.14 },
  ];
}

/** Throttles the shots. One for the whole game; `resetShotSounds` for a new level. */
export interface ShotSounds {
  /** Per shooter: seconds until its next shot may be heard, and shots since the last one that was. */
  readonly wait: Record<Shooter, number>;
  readonly unheard: Record<Shooter, number>;
}

const perShooter = (): Record<Shooter, number> => ({
  pistol: 0,
  mp: 0,
  shotgun: 0,
  machineGun: 0,
  rocket: 0,
  laser: 0,
  tank: 0,
  helicopter: 0,
});

export function createShotSounds(): ShotSounds {
  return { wait: perShooter(), unheard: perShooter() };
}

export function resetShotSounds(sounds: ShotSounds): void {
  Object.assign(sounds.wait, perShooter());
  Object.assign(sounds.unheard, perShooter());
}

/** Shots behind the hits of `e`: a shotgun and a laser report several hits per shot. */
function shotsOf(e: HitEvent, shooter: Shooter): number {
  if (!isWeaponId(shooter)) return e.shots;
  const { pellets, pierce } = WEAPONS[shooter];
  return e.shots / (pellets * pierce);
}

/**
 * Adds what is heard of a frame's shots to `out`. `weapon`: the one the
 * soldiers are seen shooting with. `flightTime`: how long a shot is seen on
 * its way over a distance; a rocket explodes that much later. `random` in
 * [0, 1) keeps the shots from sounding like a machine.
 */
export function shotCues(
  sounds: ShotSounds,
  hits: readonly HitEvent[],
  weapon: WeaponId,
  armyDistance: number,
  dt: number,
  flightTime: (shooter: Shooter, distance: number) => number,
  random: () => number,
  out: SoundCue[],
): void {
  for (const key in sounds.wait) sounds.wait[key as Shooter] -= dt;
  for (const e of hits) {
    const shooter = e.by ?? weapon;
    sounds.unheard[shooter] += shotsOf(e, shooter);
    if (sounds.wait[shooter] > 0) continue;
    // 0 for a single shot, 1 for some 30 at once.
    const dense = Math.min(1, Math.log10(Math.max(1, sounds.unheard[shooter])) / 1.5);
    sounds.unheard[shooter] = 0;
    sounds.wait[shooter] = (0.9 + 0.2 * random()) / SHOTS[shooter];
    const semitones = 3 * random() - 1.5 - 2 * dense;
    out.push({ sound: shooter, gain: (0.75 + 0.25 * dense) * (0.85 + 0.15 * random()), semitones });
    if (shooter === 'rocket') out.push({ sound: 'explosion', semitones, delay: flightTime(shooter, e.z - armyDistance) });
  }
}
