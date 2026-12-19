import type { GameFlow, Phase } from '../logic/game-flow.ts';
import { tapButton } from './tap-button.ts';

/**
 * Minimal text overlay for the game flow: "tap to start" (between
 * levels) and pause, with a button to the main menu (#101). The result has its own screen (ResultScreen, #20), the level number and the
 * pause button are the HUD's (Hud, #8). The DOM is only touched when the
 * phase changes. A tap anywhere but on the button calls `onTap`.
 */
export class FlowOverlay {
  private readonly el = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly menuButton: HTMLButtonElement;
  private shownPhase: Phase | null = null;
  private shownLevel = -1;

  constructor(parent: HTMLElement, onTap: () => void, onMenu: () => void) {
    this.el.className = 'flow-overlay';
    this.title.className = 'flow-title';
    this.hint.className = 'flow-hint';
    this.menuButton = tapButton('flow-menu', 'Hauptmenü', onMenu);
    this.el.append(this.title, this.hint, this.menuButton);
    parent.append(this.el);

    // pointerdown + stopPropagation: the tap does not also start a steering drag.
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onTap();
    });
  }

  /** Call every frame; updates the DOM only when what is shown changes. */
  sync(flow: GameFlow): void {
    if (flow.phase === this.shownPhase && flow.level === this.shownLevel) return;
    this.shownPhase = flow.phase;
    this.shownLevel = flow.level;
    const [title, hint] = texts(flow.phase, flow);
    this.el.hidden = title === null;
    this.menuButton.hidden = flow.phase !== 'paused';
    this.title.textContent = title ?? '';
    this.hint.textContent = hint;
  }
}

function texts(phase: Phase, flow: GameFlow): [string | null, string] {
  switch (phase) {
    case 'start':
      return [`Level ${flow.level + 1}`, 'Tippen zum Starten'];
    case 'paused':
      return ['Pause', 'Tippen zum Weiterspielen'];
    default:
      return [null, ''];
  }
}
