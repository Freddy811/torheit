/**
 * Lateral steering input: pointer drag (mouse and touch) plus A/D and arrow keys.
 *
 * Produces a lateral delta in track units that the game adds to its target
 * position. Knows nothing about Three.js.
 */

export interface SteerInputOptions {
  /** Track units the army moves when dragging across the full element width. */
  dragRange: number;
  /** Track units per second while a key is held. */
  keySpeed: number;
}

export class SteerInput {
  private pendingDrag = 0;
  private activePointer: number | null = null;
  private lastPointerX = 0;
  private readonly keys = new Set<string>();

  constructor(
    private readonly element: HTMLElement,
    private readonly options: SteerInputOptions,
  ) {
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  /** Returns the lateral movement requested since the last call. */
  consume(dt: number): number {
    let dx = this.pendingDrag;
    this.pendingDrag = 0;

    let dir = 0;
    if (this.keys.has('left')) dir -= 1;
    if (this.keys.has('right')) dir += 1;
    dx += dir * this.options.keySpeed * dt;

    return dx;
  }

  dispose(): void {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    this.lastPointerX = e.clientX;
    this.element.setPointerCapture(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointer) return;
    const width = this.element.clientWidth || 1;
    this.pendingDrag += ((e.clientX - this.lastPointerX) / width) * this.options.dragRange;
    this.lastPointerX = e.clientX;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const dir = keyDirection(e.code);
    if (!dir) return;
    this.keys.add(dir);
    e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const dir = keyDirection(e.code);
    if (dir) this.keys.delete(dir);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.activePointer = null;
  };
}

function keyDirection(code: string): 'left' | 'right' | null {
  switch (code) {
    case 'KeyA':
    case 'ArrowLeft':
      return 'left';
    case 'KeyD':
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}
