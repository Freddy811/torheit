/**
 * Shows a `Hint` (logic/hint.ts) as one big line over the run. Pointers go
 * through to the steering. The DOM is only touched when it appears or goes.
 */
export class HintText {
  private readonly el = document.createElement('div');

  constructor(parent: HTMLElement, text: string) {
    this.el.className = 'hint';
    this.el.hidden = true;
    const line = document.createElement('div');
    line.className = 'hint-text';
    line.textContent = text;
    this.el.append(line);
    parent.append(this.el);
  }

  /** Call every frame. */
  sync(visible: boolean): void {
    if (this.el.hidden === visible) this.el.hidden = !visible;
  }
}
