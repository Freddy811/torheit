import type { GameFlow } from '../logic/game-flow.ts';
import { hudState } from '../logic/hud.ts';

/**
 * In-run HUD (#8): the level number on top and the pause button top right,
 * nothing else (GDD "Look & Feel"). What shows when comes from `hudState`.
 * The DOM is only touched when that changes.
 *
 * The HUD layer lets pointers through to the steering, except on the button.
 * The button reacts on pointerdown and stops it there, so the tap neither
 * starts a steering drag nor lands on the pause screen as "continue".
 */
export class Hud {
  private readonly el = document.createElement('div');
  private readonly level = document.createElement('div');
  private readonly pauseButton = document.createElement('button');
  private shownLevel: string | null | undefined;
  private shownButton: boolean | undefined;

  constructor(parent: HTMLElement, onPause: () => void) {
    this.el.className = 'hud';
    this.level.className = 'hud-level';
    this.pauseButton.className = 'hud-pause';
    this.pauseButton.type = 'button';
    this.pauseButton.tabIndex = -1; // Esc is the keyboard way; no focus, so Space / Enter stay with the game
    this.pauseButton.setAttribute('aria-label', 'Pause');
    this.el.append(this.level, this.pauseButton);
    parent.append(this.el);

    this.pauseButton.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault(); // no focus, no emulated mouse events after a touch
      onPause();
    });
  }

  /** Call every frame. */
  sync(flow: GameFlow): void {
    const { level, pauseButton } = hudState(flow);
    if (level !== this.shownLevel) {
      this.shownLevel = level;
      this.level.hidden = level === null;
      this.level.textContent = level ?? '';
    }
    if (pauseButton !== this.shownButton) {
      this.shownButton = pauseButton;
      this.pauseButton.hidden = !pauseButton;
    }
  }
}
