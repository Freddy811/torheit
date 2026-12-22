/**
 * The sounds of the game, computed instead of loaded (#43): no files, no
 * licences. `renderSound` gives the samples of one sound, mono at
 * `SAMPLE_RATE`, with a peak of 1; how loud it plays is up to sound-cues.ts.
 *
 * Pure logic: no Web Audio (that is core/audio/).
 */

import { createRandom, mixSeed } from './random.ts';

export const SAMPLE_RATE = 44100;
const TAU = Math.PI * 2;

/** Seconds → sample. */
type Wave = (t: number) => number;
/** One sample in, one out; keeps its state in between. */
type Filter = (x: number) => number;

/** White noise in [−1, 1), always the same for the same seed. */
function noise(seed: number): () => number {
  const random = createRandom(mixSeed(seed));
  return () => random() * 2 - 1;
}

function lowpass(hz: number): Filter {
  const k = 1 - Math.exp((-TAU * hz) / SAMPLE_RATE);
  let y = 0;
  return (x) => (y += k * (x - y));
}

function highpass(hz: number): Filter {
  const low = lowpass(hz);
  return (x) => x - low(x);
}

function bandpass(hz: number, q: number): Filter {
  const f = 2 * Math.sin((Math.PI * hz) / SAMPLE_RATE);
  let low = 0;
  let band = 0;
  return (x) => {
    low += f * band;
    band += f * (x - low - band / q);
    return band / q;
  };
}

/** 1 at t = 0, fading with time constant `time`; 0 before. */
const decay = (t: number, time: number): number => (t < 0 ? 0 : Math.exp(-t / time));
/** Sine, `cycles` counted in whole waves. */
const sine = (cycles: number): number => Math.sin(TAU * cycles);
const saw = (cycles: number): number => 2 * (cycles - Math.floor(cycles)) - 1;
/** Cycles of a tone that glides from `from` to `to` Hz with time constant `k`. */
const glide =
  (from: number, to: number, k: number): Wave =>
  (t) =>
    to * t + (from - to) * k * (1 - Math.exp(-t / k));

/** Overtones of the bell: multiple of the pitch, volume, time to fade. */
const BELL = [
  [1, 1, 0.28],
  [2, 0.45, 0.2],
  [3.01, 0.22, 0.11],
  [5.4, 0.12, 0.05],
] as const;

function bell(t: number, hz: number): number {
  if (t < 0) return 0;
  let sum = 0;
  for (const [multiple, volume, time] of BELL) sum += volume * sine(hz * multiple * t) * decay(t, time);
  return sum;
}

/** A brass note of `length` seconds; overtones come in with the attack. */
function brass(t: number, hz: number, length: number): number {
  const release = 0.15;
  if (t < 0 || t > length + release) return 0;
  const envelope = Math.min(1, t / 0.03) * (t > length ? 1 - (t - length) / release : 1);
  let sum = 0;
  for (let k = 1; k < 9; k++) sum += (sine(hz * k * t) / k) * Math.exp(-k * 0.22 * (1.6 - envelope));
  return sum * envelope;
}

/** Start, pitch and length of the notes of the two tunes. */
const VICTORY_TUNE = [
  [0, 523.25, 0.12],
  [0.15, 523.25, 0.12],
  [0.3, 659.25, 0.12],
  [0.45, 783.99, 0.75],
] as const;
const DEFEAT_TUNE = [
  [0, 233.1, 0.24],
  [0.3, 220, 0.24],
  [0.6, 207.7, 0.24],
  [0.9, 196, 0.75],
] as const;
/** The last note of a defeat wobbles this often per second. */
const DEFEAT_WOBBLE = 6;

const POWER_UP = [392, 523.25, 659.25, 783.99] as const;
/** When the boards of a crate crack. */
const CRACKS = [0, 0.035, 0.08, 0.15, 0.23] as const;

interface Recipe {
  readonly seconds: number;
  /** Starts the sound: a new wave with fresh filters. */
  readonly start: () => Wave;
}

const recipe = (seconds: number, start: () => Wave): Recipe => ({ seconds, start });

const RECIPES = {
  /** Gate that brings something. At normal speed a C5; sound-cues.ts sets the pitch. */
  pling: recipe(0.9, () => (t) => bell(t, 523.25) + 0.35 * sine(261.6 * t) * decay(t, 0.12)),
  badGate: recipe(0.55, () => {
    const low = lowpass(900);
    const first = glide(233, 180, 0.06);
    const second = glide(175, 98, 0.12);
    return (t) => low(t < 0.17 ? saw(first(t)) * Math.min(1, (0.17 - t) / 0.02) : saw(second(t - 0.17)) * decay(t - 0.17, 0.16));
  }),
  /** A new weapon or an upgrade for it. */
  weapon: recipe(0.6, () => (t) => {
    let sum = 0;
    POWER_UP.forEach((hz, i) => {
      const since = t - i * 0.065;
      sum += (sine(hz * since) + 0.4 * Math.sign(sine(hz * since))) * decay(since, i === 3 ? 0.16 : 0.06);
    });
    return sum;
  }),
  pistol: recipe(0.11, () => {
    const hiss = noise(11);
    const high = highpass(900);
    const tone = glide(720, 150, 0.018);
    return (t) => high(hiss()) * decay(t, 0.013) + 0.8 * sine(tone(t)) * decay(t, 0.025);
  }),
  shotgun: recipe(0.3, () => {
    const hiss = noise(12);
    const low = lowpass(2600);
    const tone = glide(260, 60, 0.03);
    return (t) => low(hiss()) * 1.4 * (decay(t, 0.05) + 0.35 * decay(t - 0.018, 0.07)) + 0.9 * sine(tone(t)) * decay(t, 0.06);
  }),
  mp: recipe(0.06, () => {
    const hiss = noise(23);
    const band = bandpass(2400, 1.2);
    const tone = glide(620, 200, 0.01);
    return (t) => band(hiss()) * 1.5 * decay(t, 0.009) + 0.7 * sine(tone(t)) * decay(t, 0.013);
  }),
  machineGun: recipe(0.07, () => {
    const hiss = noise(13);
    const band = bandpass(1700, 1.2);
    const tone = glide(420, 130, 0.01);
    return (t) => band(hiss()) * 1.6 * decay(t, 0.011) + 0.7 * sine(tone(t)) * decay(t, 0.016);
  }),
  rocket: recipe(0.38, () => {
    const hiss = noise(14);
    const low = lowpass(1500);
    const tone = glide(140, 420, 0.2);
    return (t) => low(hiss()) * 1.6 * Math.min(1, t / 0.03) * decay(t, 0.12) + 0.25 * saw(tone(t)) * decay(t, 0.08);
  }),
  /** A rocket lands. */
  explosion: recipe(0.65, () => {
    const hiss = noise(15);
    const low = lowpass(700);
    const tone = glide(130, 38, 0.07);
    return (t) => low(hiss()) * 2.2 * decay(t, 0.13) + sine(tone(t)) * decay(t, 0.18);
  }),
  laser: recipe(0.2, () => {
    const tone = glide(2100, 380, 0.045);
    return (t) => (sine(tone(t)) + 0.3 * sine(2.01 * tone(t))) * decay(t, 0.055);
  }),
  tank: recipe(0.5, () => {
    const hiss = noise(16);
    const low = lowpass(500);
    const tone = glide(170, 45, 0.05);
    return (t) => sine(tone(t)) * decay(t, 0.14) + low(hiss()) * 2.4 * decay(t, 0.07);
  }),
  /** Two shots, one from each gun. */
  helicopter: recipe(0.12, () => {
    const hiss = noise(17);
    const band = bandpass(2600, 2);
    return (t) => band(hiss()) * (decay(t, 0.008) + 0.8 * decay(t - 0.045, 0.008));
  }),
  crate: recipe(0.42, () => {
    const hiss = noise(18);
    const band = bandpass(900, 1.5);
    const high = highpass(2500);
    const tone = glide(190, 80, 0.03);
    return (t) => {
      const n = hiss();
      let cracks = 0;
      CRACKS.forEach((at, i) => (cracks += decay(t - at, 0.014) / (1 + i * 0.5)));
      return band(n) * 3 * cracks + high(n) * 0.25 * decay(t, 0.1) + 0.8 * sine(tone(t)) * decay(t, 0.06);
    };
  }),
  /** Soldiers fall. */
  loss: recipe(0.26, () => {
    const hiss = noise(19);
    const low = lowpass(420);
    const tone = glide(150, 62, 0.04);
    return (t) => sine(tone(t)) * decay(t, 0.06) + low(hiss()) * 2 * decay(t, 0.05);
  }),
  bossStrike: recipe(0.9, () => {
    const hiss = noise(20);
    const low = lowpass(260);
    const tone = glide(95, 32, 0.12);
    return (t) => Math.tanh(2 * sine(tone(t)) * decay(t, 0.28)) + low(hiss()) * 3 * decay(t, 0.2);
  }),
  /** Something bought in the shop. */
  coin: recipe(0.6, () => (t) => bell(t, 1318.5) * 0.5 * decay(t, 0.1) + bell(t - 0.075, 1760) * 0.8),
  victory: recipe(1.4, () => (t) => {
    let sum = 0;
    for (const [at, hz, length] of VICTORY_TUNE) sum += brass(t - at, hz, length) + 0.5 * brass(t - at, hz * 0.75, length);
    return sum;
  }),
  defeat: recipe(1.85, () => {
    const low = lowpass(1100);
    return (t) => {
      let sum = 0;
      DEFEAT_TUNE.forEach(([at, hz, length], i) => {
        const wobble = i === 3 ? 1 + 0.3 * sine(DEFEAT_WOBBLE * (t - at)) : 1;
        sum += brass(t - at, hz, length) * wobble;
      });
      return low(sum);
    };
  }),
} as const satisfies Record<string, Recipe>;

export type SoundId = keyof typeof RECIPES;
export const SOUND_IDS = Object.keys(RECIPES) as readonly SoundId[];

/** Samples faded in and out, so no sound begins or ends with a click. */
const FADE_IN = 60;
const FADE_OUT = 900;

export function renderSound(id: SoundId): Float32Array<ArrayBuffer> {
  const { seconds, start } = RECIPES[id];
  const wave = start();
  const n = Math.round(seconds * SAMPLE_RATE);
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    out[i] = wave(i / SAMPLE_RATE) * Math.min(1, i / FADE_IN, (n - 1 - i) / FADE_OUT);
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  for (let i = 0; i < n; i++) out[i]! /= peak;
  return out;
}
