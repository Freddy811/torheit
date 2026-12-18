import type { GameFlow, Phase } from '../logic/game-flow.ts';

/**
 * Minimal text overlay for the game flow until the real screens (#20) and
 * the HUD with pause (#8) exist: "tap to start", pause and the result. The
 * DOM is only touched when the phase changes. A tap on the overlay calls
 * `onTap`; the pause button calls `onPause`.
 */
export class FlowOverlay {
  private readonly el = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly pauseButton = document.createElement('button');
  private shownPhase: Phase | null = null;
  private shownLevel = -1;
  private shownOutcome: GameFlow['outcome'] = null;

  constructor(parent: HTMLElement, onTap: () => void, onPause: () => void) {
    this.el.className = 'flow-overlay';
    this.title.className = 'flow-title';
    this.hint.className = 'flow-hint';
    this.el.append(this.title, this.hint);
    this.pauseButton.className = 'flow-pause';
    this.pauseButton.type = 'button';
    this.pauseButton.textContent = 'II';
    this.pauseButton.setAttribute('aria-label', 'Pause');
    parent.append(this.el, this.pauseButton);

    // pointerdown + stopPropagation: the tap does not also start a steering drag.
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onTap();
    });
    this.pauseButton.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onPause();
    });
  }

  /** Call every frame; updates the DOM only when what is shown changes. */
  sync(flow: GameFlow): void {
    if (flow.phase === this.shownPhase && flow.level === this.shownLevel && flow.outcome === this.shownOutcome) return;
    this.shownPhase = flow.phase;
    this.shownLevel = flow.level;
    this.shownOutcome = flow.outcome;
    const [title, hint] = texts(flow.phase, flow);
    this.el.hidden = title === null;
    this.title.textContent = title ?? '';
    this.hint.textContent = hint;
    this.pauseButton.hidden = flow.phase !== 'run' && flow.phase !== 'finale';
  }
}

function texts(phase: Phase, flow: GameFlow): [string | null, string] {
  const level = `Level ${flow.level + 1}`;
  switch (phase) {
    case 'start':
      return [level, 'Tippen zum Starten'];
    case 'paused':
      return ['Pause', 'Tippen zum Weiterspielen'];
    case 'result':
      return flow.outcome === 'victory'
        ? ['Sieg!', `${flow.armyLeft} Soldaten übrig · Tippen für das nächste Level`]
        : ['Niederlage', `Tippen, um ${level} neu zu starten`];
    default:
      return [null, ''];
  }
}
