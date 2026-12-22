import { describe, expect, it } from 'vitest';
import type { Phase } from './game-flow.ts';
import { isAudible, phaseCue, showsSoundButton } from './sound.ts';

const PHASES: Phase[] = ['menu', 'confirmReset', 'start', 'run', 'finale', 'stairs', 'paused', 'result', 'shop'];

describe('phaseCue', () => {
  it('plays the jingle once the stairs begin and the trombone with a defeat', () => {
    expect(phaseCue('finale', { phase: 'stairs', outcome: 'victory' })).toEqual({ sound: 'victory' });
    expect(phaseCue('run', { phase: 'result', outcome: 'defeat' })).toEqual({ sound: 'defeat' });
    expect(phaseCue('finale', { phase: 'result', outcome: 'defeat' })).toEqual({ sound: 'defeat' });
  });

  it('repeats nothing: not after a pause, on the result of a victory or after the shop', () => {
    expect(phaseCue('paused', { phase: 'stairs', outcome: 'victory' })).toBeNull();
    expect(phaseCue('stairs', { phase: 'result', outcome: 'victory' })).toBeNull();
    for (const phase of PHASES) expect(phaseCue(phase, { phase, outcome: null })).toBeNull();
  });
});

describe('isAudible', () => {
  it('is silent in a pause, on a hidden page and when turned off', () => {
    for (const phase of PHASES) {
      expect(isAudible(phase, false, true)).toBe(phase !== 'paused');
      expect(isAudible(phase, true, true)).toBe(false);
      expect(isAudible(phase, false, false)).toBe(false);
    }
  });
});

it('the sound button shows in the main menu and in the pause only', () => {
  expect(PHASES.filter(showsSoundButton)).toEqual(['menu', 'paused']);
});
