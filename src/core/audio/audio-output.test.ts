import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioOutput } from './audio-output.ts';

/** A context that starts only when `allowed`, like in a browser. */
class FakeContext {
  static made: FakeContext[] = [];
  static allowed = true;
  state = 'suspended';
  destination = {};
  constructor() {
    FakeContext.made.push(this);
  }
  resume(): Promise<void> {
    if (!FakeContext.allowed) return new Promise(() => {});
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
  createGain = node;
  createWaveShaper = node;
  createDynamicsCompressor = node;
}
function node() {
  const param = () => ({ value: 0 });
  return { gain: param(), threshold: param(), ratio: param(), attack: param(), release: param(), connect: (to: unknown) => to };
}

let gesture: () => void;
let now = 0;
const session = { type: 'auto' };
beforeEach(() => {
  FakeContext.made = [];
  FakeContext.allowed = true;
  now = 0;
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('navigator', { audioSession: session });
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('window', { addEventListener: (_: string, run: () => void) => (gesture = run) });
});
afterEach(() => vi.unstubAllGlobals());

describe('AudioOutput', () => {
  it('starts with the first input, not before', () => {
    const output = new AudioOutput();
    output.setRunning(true);
    expect([FakeContext.made.length, output.live]).toEqual([0, null]);
    gesture();
    expect(output.live).toBe(FakeContext.made[0]);
    gesture();
    expect(FakeContext.made).toHaveLength(1);
  });

  it('starts when the first input came during a pause', () => {
    const output = new AudioOutput();
    gesture();
    expect(FakeContext.made).toHaveLength(0);
    output.setRunning(true);
    expect(output.live).toBe(FakeContext.made[0]);
  });

  it('makes no context while the sound is off', () => {
    new AudioOutput();
    gesture();
    expect(FakeContext.made).toHaveLength(0);
  });

  it('stands still in a pause and goes on afterwards without an input', () => {
    const output = new AudioOutput();
    output.setRunning(true);
    gesture();
    output.setRunning(false);
    expect([output.live, FakeContext.made[0]!.state]).toEqual([null, 'suspended']);
    output.setRunning(true);
    expect(output.live).toBe(FakeContext.made[0]);
  });

  it('comes back with the next input after iOS interrupted it', () => {
    const output = new AudioOutput();
    output.setRunning(true);
    gesture();
    FakeContext.made[0]!.state = 'interrupted';
    expect(output.live).toBeNull();
    gesture();
    expect(output.live).toBe(FakeContext.made[0]);
  });

  it('replaces a context that never comes back', () => {
    const output = new AudioOutput();
    output.setRunning(true);
    gesture();
    FakeContext.made[0]!.state = 'interrupted';
    FakeContext.allowed = false;
    gesture();
    now = 500;
    gesture();
    expect(FakeContext.made).toHaveLength(1); // it may still be starting
    now = 1500;
    FakeContext.allowed = true;
    gesture();
    expect(FakeContext.made).toHaveLength(2);
    expect(FakeContext.made[0]!.state).toBe('closed');
    expect(output.live).toBe(FakeContext.made[1]);
  });

  it('leaves the mute switch and other music alone on the iPhone', () => {
    new AudioOutput();
    expect(session.type).toBe('ambient');
  });
});
