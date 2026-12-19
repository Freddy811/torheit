import type * as THREE from 'three';

/** Small FPS / frame-time / draw-call overlay, updated twice a second. */
export class FpsMeter {
  private readonly el = document.createElement('div');
  private frames = 0;
  private elapsed = 0;
  private worstFrame = 0;

  constructor(
    parent: HTMLElement,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.el.className = 'fps';
    this.el.textContent = '– fps';
    parent.appendChild(this.el);
  }

  /** Call once per frame with the frame's duration in seconds. */
  tick(dt: number): void {
    this.frames++;
    this.elapsed += dt;
    this.worstFrame = Math.max(this.worstFrame, dt);
    if (this.elapsed < 0.5) return;

    const fps = this.frames / this.elapsed;
    const calls = this.renderer.info.render.calls;
    this.el.textContent = `${fps.toFixed(0)} fps · max ${(this.worstFrame * 1000).toFixed(1)} ms · ${calls} draws`;
    this.frames = 0;
    this.elapsed = 0;
    this.worstFrame = 0;
  }
}
