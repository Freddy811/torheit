/**
 * Frame times of one measurement (#22): average, slowest frames and how the
 * computing time splits up. Pure logic; render/fps-meter.ts shows it.
 *
 * The frame rate alone hides the reserve: a display shows 60 fps whether a
 * frame takes 2 or 16 ms to compute. And it does not tell who is too slow: long
 * frames with little computing time mean that the GPU cannot keep up.
 */

/** Computing time of one frame in milliseconds. */
export interface FrameCost {
  /** Game logic (fixed steps). */
  readonly logic: number;
  /** Placing figures, shots and numbers. */
  readonly scene: number;
  /** Handing the picture over to the GPU (not the GPU's own work). */
  readonly render: number;
}

/** A frame longer than this (ms) missed its turn on a 60 Hz display. */
export const SLOW_FRAME_MS = 25;

export interface FrameSummary {
  readonly frames: number;
  readonly seconds: number;
  /** Average frames per second. */
  readonly fps: number;
  /** Frames per second over the slowest 1 % of the frames. */
  readonly lowFps: number;
  readonly worstMs: number;
  /** Frames longer than `SLOW_FRAME_MS`. */
  readonly slowFrames: number;
  /** Average computing time per frame. */
  readonly cost: FrameCost;
  /** Computing time that 99 % of the frames stay within. */
  readonly costHighMs: number;
}

export class FrameStats {
  private readonly times: number[] = [];
  private readonly costs: number[] = [];
  private logic = 0;
  private scene = 0;
  private render = 0;

  /** Adds one frame: `dt` seconds since the last one. A frame without duration is left out. */
  add(dt: number, cost: FrameCost): void {
    if (!(dt > 0)) return;
    this.times.push(dt * 1000);
    this.costs.push(cost.logic + cost.scene + cost.render);
    this.logic += cost.logic;
    this.scene += cost.scene;
    this.render += cost.render;
  }

  reset(): void {
    this.times.length = 0;
    this.costs.length = 0;
    this.logic = this.scene = this.render = 0;
  }

  /** Null as long as there are no frames. Sorts all frames, so do not call it every frame. */
  summary(): FrameSummary | null {
    const frames = this.times.length;
    if (frames === 0) return null;
    const slowest = [...this.times].sort((a, b) => b - a);
    const ms = sum(slowest);
    const few = slowest.slice(0, Math.ceil(frames / 100));
    const costs = [...this.costs].sort((a, b) => a - b);
    return {
      frames,
      seconds: ms / 1000,
      fps: (frames * 1000) / ms,
      lowFps: (few.length * 1000) / sum(few),
      worstMs: slowest[0]!,
      slowFrames: slowest.filter((t) => t > SLOW_FRAME_MS).length,
      cost: { logic: this.logic / frames, scene: this.scene / frames, render: this.render / frames },
      costHighMs: costs[Math.ceil(frames * 0.99) - 1]!,
    };
  }
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);
