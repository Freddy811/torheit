/**
 * Lateral steering input: pointer drag (mouse and touch) plus A/D and arrow keys.
 *
 * Produces a lateral delta in track units that the game adds to its target
 * position. Knows nothing about Three.js.
 *
 * Dragging is relative: putting a finger down never moves anything. With
 * several fingers down the latest one steers; when it lifts, the remaining
 * one carries on, so changing thumbs works without a gap.
 */

export interface SteerInputOptions {
  /** Track units the army moves when dragging across the full element width. */
  dragRange: number;
  /** Track units per second while a key is held. */
  keySpeed: number;
}

export class SteerInput {
  private pendingDrag = 0;
  /** Pointers held down → their last x, oldest first. The newest one steers. */
  private readonly pointers = new Map<number, number>();
  /** Steering keys held down (key codes, so A and ← are told apart). */
  private readonly keys = new Set<string>();
  /** Keys pressed since the last consume: a tap shorter than a frame still counts. */
  private readonly tapped = new Set<string>();

  constructor(
    private readonly element: HTMLElement,
    private readonly options: SteerInputOptions,
  ) {
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('touchstart', preventDefault, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  /** Returns the lateral movement requested since the last call. */
  consume(dt: number): number {
    let dx = this.pendingDrag;
    this.pendingDrag = 0;

    const isDown = (code: string): boolean => this.keys.has(code) || this.tapped.has(code);
    const dir = Number(RIGHT_KEYS.some(isDown)) - Number(LEFT_KEYS.some(isDown));
    this.tapped.clear();
    dx += dir * this.options.keySpeed * dt;

    return dx;
  }

  /** Whether the player is holding on: a finger or the mouse button, moving or not, or a steering key. */
  get held(): boolean {
    return this.pointers.size > 0 || this.keys.size > 0;
  }

  dispose(): void {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    this.element.removeEventListener('touchstart', preventDefault);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return; // a right click opens no drag
    this.pointers.set(e.pointerId, e.clientX);
    this.element.setPointerCapture(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const lastX = this.pointers.get(e.pointerId);
    if (lastX === undefined) return;
    this.pointers.set(e.pointerId, e.clientX); // keeps its place in the order
    if (e.pointerId !== [...this.pointers.keys()].at(-1)) return;
    const width = this.element.clientWidth || 1;
    this.pendingDrag += ((e.clientX - lastX) / width) * this.options.dragRange;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!isSteerKey(e.code)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts such as Ctrl+D
    this.keys.add(e.code);
    this.tapped.add(e.code);
    e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.tapped.clear();
    this.pointers.clear();
  };
}

const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];

function isSteerKey(code: string): boolean {
  return LEFT_KEYS.includes(code) || RIGHT_KEYS.includes(code);
}

/**
 * On touchstart this stops what iOS Safari does despite `touch-action` and
 * `user-select`: the text loupe on double-tap-and-hold. Pointer events still
 * arrive; only the emulated mouse events and clicks are gone.
 */
function preventDefault(e: Event): void {
  e.preventDefault();
}
