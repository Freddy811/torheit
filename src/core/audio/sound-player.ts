import { VOLUME, hasRoom, type SoundCue } from '../logic/sound-cues.ts';
import { SAMPLE_RATE, SOUND_IDS, renderSound, type SoundId } from '../logic/sound-synth.ts';
import type { AudioOutput } from './audio-output.ts';

/** Name of its channel, next to a later one for the music (#44). */
const CHANNEL = 'effects';

/**
 * Plays sound cues (#43). Every sound is computed once (`prepare`) and then
 * only played back, so a cue costs next to nothing. Cues are dropped, not
 * kept, while nothing can be heard or too much is playing already. A delay
 * counts in game time (`advance`), so a sound still fits the picture in slow
 * motion and waits through a pause (#42).
 */
export class SoundPlayer {
  private readonly buffers = new Map<SoundId, AudioBuffer>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  /** Cues whose delay is not over yet. */
  private waiting: { readonly cue: SoundCue; left: number }[] = [];

  constructor(private readonly output: AudioOutput) {}

  /** Computes the next sound that is still missing. Call every frame: one at a time holds up nothing. */
  prepare(): void {
    if (this.buffers.size === SOUND_IDS.length || typeof AudioBuffer === 'undefined') return;
    const id = SOUND_IDS[this.buffers.size]!;
    const samples = renderSound(id);
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE });
    buffer.copyToChannel(samples, 0);
    this.buffers.set(id, buffer);
  }

  play(cue: SoundCue): void {
    if (!this.output.live || !hasRoom(cue.sound, this.voices.size + this.waiting.length)) return;
    const { delay = 0 } = cue;
    if (delay > 0) this.waiting.push({ cue, left: delay });
    else this.start(cue);
  }

  /** Lets `dt` seconds of game time pass for the cues that wait. Call every frame. */
  advance(dt: number): void {
    if (this.waiting.length === 0 || !(dt > 0)) return;
    const due: SoundCue[] = [];
    this.waiting = this.waiting.filter((w) => {
      w.left -= dt;
      if (w.left <= 1e-9) due.push(w.cue);
      return w.left > 1e-9;
    });
    for (const cue of due) this.start(cue);
  }

  private start({ sound, gain = 1, semitones = 0 }: SoundCue): void {
    const context = this.output.live;
    const buffer = this.buffers.get(sound);
    if (!context || !buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** (semitones / 12);
    const volume = context.createGain();
    volume.gain.value = VOLUME[sound] * gain;
    source.connect(volume).connect(this.output.channel(CHANNEL));
    source.onended = () => {
      this.voices.delete(source);
      volume.disconnect();
    };
    this.voices.add(source);
    source.start();
  }

  /** Ends everything that plays or is still to come. */
  stop(): void {
    for (const source of this.voices) source.stop();
    this.voices.clear();
    this.waiting = [];
  }
}
