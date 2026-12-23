import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE, SOUND_IDS, renderSound } from './sound-synth.ts';

describe('renderSound', () => {
  it.each(SOUND_IDS)('%s: short, full level, no clicks', (id) => {
    const samples = renderSound(id);
    expect(samples.length / SAMPLE_RATE).toBeLessThan(2);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0)).toBeCloseTo(1, 5);
    expect(samples[0]).toBeCloseTo(0, 5);
    expect(samples.at(-1)).toBeCloseTo(0, 5);
  });

  it('the boss hits the bridge with a short, dull thud: nearly gone after 0.3 s, when the jingle begins (#183)', () => {
    const samples = renderSound('bossFall');
    const loudest = (from: number, to: number) => samples.slice(from * SAMPLE_RATE, to * SAMPLE_RATE).reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
    expect(loudest(0, 0.05)).toBeCloseTo(1, 5);
    expect(loudest(0.3, 0.45)).toBeLessThan(0.1);
  });

  it('gives the same samples every time', () => {
    expect(renderSound('machineGun')).toEqual(renderSound('machineGun'));
  });
});
