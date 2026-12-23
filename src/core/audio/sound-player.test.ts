import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOUND_IDS } from '../logic/sound-synth.ts';
import type { AudioOutput } from './audio-output.ts';
import { SoundPlayer } from './sound-player.ts';

let started = 0;
const node = () => ({ gain: { value: 0 }, connect: (to: unknown) => to, disconnect: () => {} });
const context = {
  createGain: node,
  createBufferSource: () => ({ ...node(), playbackRate: { value: 1 }, start: () => started++, stop: () => {} }),
};
let live: unknown = context;
const output = {
  get live() {
    return live;
  },
  channel: node,
} as unknown as AudioOutput;

function player(): SoundPlayer {
  const sounds = new SoundPlayer(output);
  for (let i = 0; i < SOUND_IDS.length; i++) sounds.prepare();
  return sounds;
}

beforeEach(() => {
  started = 0;
  live = context;
  vi.stubGlobal('AudioBuffer', class {
    copyToChannel(): void {}
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('SoundPlayer: a delay counts in game time (#42)', () => {
  it('plays at once without a delay, else when the game has got there', () => {
    const sounds = player();
    sounds.play({ sound: 'crate' });
    expect(started).toBe(1);
    sounds.play({ sound: 'explosion', delay: 0.2 });
    for (let i = 0; i < 100; i++) sounds.advance(0); // a pause
    sounds.advance(0.1);
    expect(started).toBe(1);
    sounds.advance(0.1);
    expect(started).toBe(2);
    sounds.advance(1);
    expect(started).toBe(2);
  });

  it('forgets what waits when it is stopped, and drops what comes due unheard', () => {
    const sounds = player();
    sounds.play({ sound: 'explosion', delay: 0.2 });
    sounds.stop();
    sounds.advance(1);
    sounds.play({ sound: 'explosion', delay: 0.2 });
    live = null;
    sounds.advance(1);
    live = context;
    sounds.advance(1);
    expect(started).toBe(0);
  });

  it('counts those that wait as playing', () => {
    const sounds = player();
    for (let i = 0; i < 50; i++) sounds.play({ sound: 'explosion', delay: 0.2 });
    sounds.advance(1);
    expect(started).toBe(12);
  });
});
