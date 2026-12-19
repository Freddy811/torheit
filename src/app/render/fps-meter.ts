import type * as THREE from 'three';
import { FrameStats, SLOW_FRAME_MS, type FrameCost, type FrameSummary } from '../logic/frame-stats.ts';

/** Seconds between two updates of the text. */
const LIVE_TIME = 0.5;
/** Seconds at the start of a measurement that do not count: shaders are compiled, the browser optimises the code. */
const WARM_UP = 3;
const RUNNING = 'Messung läuft …';

/**
 * Overlay with the frame rate, slowest frame, computing time and draw calls of
 * the last half second (`tick`), and below it a measurement over a longer time
 * (`measure`), which stays readable once it is finished.
 */
export class FpsMeter {
  private readonly el = document.createElement('div');
  private readonly liveEl = document.createElement('div');
  private readonly reportEl = document.createElement('div');
  private readonly live = new FrameStats();
  private liveTime = 0;

  private readonly long = new FrameStats();
  private measuring = false;
  private warmUp = 0;
  private maxCalls = 0;
  private maxTriangles = 0;

  constructor(
    parent: HTMLElement,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.el.className = 'fps';
    this.liveEl.textContent = '– fps';
    this.el.append(this.liveEl, this.reportEl);
    parent.appendChild(this.el);
  }

  /** Call once per frame, after rendering, with the frame's duration in seconds and its computing time. */
  tick(dt: number, cost: FrameCost): void {
    this.live.add(dt, cost);
    this.liveTime += dt;
    if (this.liveTime < LIVE_TIME) return;
    this.liveTime = 0;
    const s = this.live.summary();
    this.live.reset();
    if (!s) return;
    const { calls } = this.renderer.info.render;
    this.liveEl.textContent = `${s.fps.toFixed(0)} fps · max ${s.worstMs.toFixed(1)} ms · JS ${total(s.cost).toFixed(1)} ms · ${calls} draws`;
  }

  /** Starts a new measurement; the last report disappears. */
  startMeasuring(): void {
    this.long.reset();
    this.measuring = true;
    this.warmUp = WARM_UP;
    this.maxCalls = this.maxTriangles = 0;
    this.reportEl.textContent = RUNNING; // no numbers before the end: sorting all frames would disturb the measurement
  }

  /** Adds a frame to the running measurement. Leave out paused frames. */
  measure(dt: number, cost: FrameCost): void {
    if (!this.measuring) return;
    if (this.warmUp > 0) {
      this.warmUp -= dt;
      return;
    }
    this.long.add(dt, cost);
    const { calls, triangles } = this.renderer.info.render;
    this.maxCalls = Math.max(this.maxCalls, calls);
    this.maxTriangles = Math.max(this.maxTriangles, triangles);
  }

  /** Ends the measurement and leaves its report on screen. */
  finishMeasuring(): void {
    if (!this.measuring) return;
    this.measuring = false;
    const s = this.long.summary();
    this.reportEl.textContent = s ? this.report(s) : 'Messung zu kurz';
  }

  private report(s: FrameSummary): string {
    const { width, height } = this.renderer.domElement;
    const slowShare = ((100 * s.slowFrames) / s.frames).toFixed(1);
    return [
      `MESSUNG FERTIG (${s.seconds.toFixed(0)} s)`,
      `Schnitt ${s.fps.toFixed(1)} fps`,
      `langsamste 1 %: ${s.lowFps.toFixed(1)} fps`,
      `längstes Bild: ${s.worstMs.toFixed(0)} ms`,
      `über ${SLOW_FRAME_MS} ms: ${s.slowFrames} von ${s.frames} (${slowShare} %)`,
      `JS ${total(s.cost).toFixed(2)} ms (99 %: ${s.costHighMs.toFixed(2)} ms)`,
      `  Logik ${s.cost.logic.toFixed(2)} · Szene ${s.cost.scene.toFixed(2)} · Render ${s.cost.render.toFixed(2)}`,
      `max ${this.maxCalls} draws · ${Math.round(this.maxTriangles / 1000)}k Dreiecke`,
      `${width}×${height} px`,
    ].join('\n');
  }
}

const total = (cost: FrameCost): number => cost.logic + cost.scene + cost.render;
