/** Loudness of everything together. */
const MASTER_VOLUME = 0.7;
/** A context that has not started this long (ms) after it was asked to is given up. */
const STUCK_AFTER = 1000;
/** Up to this level the last stage changes nothing; above it bends towards `CEILING`. */
const KNEE = 0.7;
const CEILING = 0.98;

/** Input events that let a page start its sound; which of them do differs between browsers and between touch and mouse. */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

/**
 * The way to the loudspeaker (#43): owns the `AudioContext` and starts, stops
 * and restarts it. It knows nothing about sounds; whoever plays some connects
 * to a `channel`, which can be made louder or softer on its own.
 *
 * - Browsers allow sound only after an input, so the context is created then.
 * - `setRunning(false)` stops the context's clock: sounds stand still, also
 *   those planned for later, and go on afterwards.
 * - iOS interrupts the context for calls, a locked screen or another app, and
 *   sometimes never lets it run again. Every input therefore asks again, and
 *   if that has not helped for a second, the next one makes a new context.
 */
export class AudioOutput {
  private context: AudioContext | null = null;
  private master: AudioNode | null = null;
  private readonly channels = new Map<string, GainNode>();
  private running = false;
  /** There has been an input: a context may be made. */
  private touched = false;
  /** When the context was asked to run without having done so yet. */
  private askedAt: number | null = null;

  constructor() {
    respectMuteSwitch();
    // Capture: the buttons keep their events to themselves.
    for (const type of GESTURES) window.addEventListener(type, this.onGesture, { capture: true, passive: true });
  }

  /** The context if sound can be heard right now, else null: then there is no point in starting any. */
  get live(): AudioContext | null {
    return this.running && this.context?.state === 'running' ? this.context : null;
  }

  /** Whether sound should be heard. May be called every frame. */
  setRunning(running: boolean): void {
    if (running === this.running) return;
    this.running = running;
    this.askedAt = null;
    // The input may have come just before, e.g. the tap that ends a pause.
    if (running && this.touched) this.start();
    else if (!running) this.context?.suspend().catch(ignore);
  }

  /** Where the sounds of one kind go, e.g. 'effects'. Only while `live`. */
  channel(name: string): GainNode {
    let channel = this.channels.get(name);
    if (!channel) {
      channel = this.context!.createGain();
      channel.connect(this.master!);
      this.channels.set(name, channel);
    }
    return channel;
  }

  private readonly onGesture = (): void => {
    this.touched = true;
    if (!this.running || this.context?.state === 'running') return;
    if (this.askedAt !== null && performance.now() - this.askedAt > STUCK_AFTER) this.drop();
    this.start();
  };

  private start(): void {
    if (!this.context) {
      try {
        this.context = new AudioContext();
      } catch {
        return; // no sound on this device
      }
      this.master = createMaster(this.context);
    }
    this.resume();
  }

  private resume(): void {
    const context = this.context;
    if (!context) return;
    this.askedAt ??= performance.now();
    context.resume().then(() => {
      if (context !== this.context) return;
      this.askedAt = null;
      if (!this.running) context.suspend().catch(ignore); // a pause came in between
    }, ignore);
  }

  private drop(): void {
    this.context?.close().catch(ignore);
    this.context = this.master = this.askedAt = null;
    this.channels.clear();
  }
}

/**
 * Volume, a compressor against many sounds at once, and a last stage that
 * bends what still comes through too loud, so nothing ever clips.
 */
export function createMaster(context: BaseAudioContext): AudioNode {
  const volume = context.createGain();
  volume.gain.value = MASTER_VOLUME;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.15;
  const ceiling = context.createWaveShaper();
  // The curve covers −1 to 1, so it gets half the level: room for peaks up to 2.
  const half = context.createGain();
  half.gain.value = 0.5;
  ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => bend(i / 1024 - 2));
  volume.connect(compressor).connect(half).connect(ceiling).connect(context.destination);
  return volume;
}

function bend(x: number): number {
  const level = Math.abs(x);
  if (level <= KNEE) return x;
  const room = CEILING - KNEE;
  return Math.sign(x) * (KNEE + room * Math.tanh((level - KNEE) / room));
}

/** iPhone: the switch on its side mutes the game, too, and the player's own music plays on. */
function respectMuteSwitch(): void {
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = 'ambient';
}

function ignore(): void {
  // The next input tries again.
}
