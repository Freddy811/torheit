import type { GameFlow } from '../logic/game-flow.ts';
import {
  canContinue,
  continueHint,
  createContinueGate,
  resultContent,
  stepContinueGate,
  type ResultContent,
} from '../logic/result-screen.ts';
import { tapButton } from './tap-button.ts';

/**
 * The victory / defeat screen (#20): an HTML overlay over the 9:16 frame.
 * A tap or click anywhere on it, or the space bar (handled by the caller),
 * continues once `ready` is true. The shop button (#37) keeps its tap to itself
 * and waits for `ready` too: a late steering tap must not open the shop.
 *
 * An empty slot keeps room for the stars (phase 3), so adding them later does
 * not move the rest.
 */
export class ResultScreen {
  private readonly el = document.createElement('div');
  private readonly level = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly armyCount = document.createElement('div');
  private readonly armyLabel = document.createElement('div');
  private readonly coins = document.createElement('div');
  private readonly coinsWon = document.createElement('span');
  private readonly coinsLine = document.createElement('div');
  private readonly quip = document.createElement('div');
  private readonly button = document.createElement('button');
  private readonly hint = document.createElement('div');
  private readonly gate = createContinueGate();
  private shown: ResultContent | null = null;
  private shownReady = false;

  constructor(parent: HTMLElement, onContinue: () => void, onShop: () => void) {
    this.el.className = 'result-screen';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-live', 'polite');

    const card = div('result-card');
    this.level.className = 'result-level';
    this.title.className = 'result-title';
    const army = div('result-army');
    this.armyCount.className = 'result-army-count';
    this.armyLabel.className = 'result-army-label';
    army.append(this.armyCount, this.armyLabel);
    this.quip.className = 'result-quip';
    this.button.className = 'result-continue';
    this.button.type = 'button';
    this.hint.className = 'result-hint';
    this.hint.textContent = continueHint(matchMedia('(pointer: coarse)').matches);

    // Keeps its room after a defeat, so both results have the same layout.
    this.coins.className = 'result-coins';
    const won = div('result-coins-won');
    const icon = document.createElement('span');
    icon.className = 'result-coin-icon';
    icon.setAttribute('aria-hidden', 'true');
    const unit = document.createElement('span');
    unit.textContent = 'Münzen';
    won.append(icon, this.coinsWon, unit);
    this.coinsLine.className = 'result-coins-line';
    this.coins.append(won, this.coinsLine);

    // Slot for a later phase: stars (1–3 by army left).
    const stars = slot('result-stars');
    const actions = div('result-actions');
    const shopButton = tapButton('result-shop', 'Shop', () => {
      if (this.ready) onShop();
    });
    actions.append(this.button, shopButton);

    card.append(this.level, this.title, stars, army, this.quip, this.coins, actions, this.hint);
    this.el.append(card);
    parent.append(this.el);

    // pointerdown + stopPropagation: the tap does not also start a steering drag.
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      onContinue();
    });
  }

  /** True once the screen has been up long enough to be left. */
  get ready(): boolean {
    return this.shown !== null && canContinue(this.gate);
  }

  /** Call every frame; updates the DOM only when what is shown changes. */
  sync(flow: GameFlow, dt: number): void {
    const content = resultContent(flow);
    stepContinueGate(this.gate, dt, content !== null);
    const ready = this.ready;
    if (ready !== this.shownReady) {
      this.shownReady = ready;
      this.el.classList.toggle('ready', ready);
    }
    if (same(content, this.shown)) return;
    this.shown = content;
    this.el.hidden = content === null;
    if (!content) return;
    this.el.dataset.outcome = content.outcome;
    this.level.textContent = content.levelLine;
    this.title.textContent = content.title;
    this.armyCount.textContent = content.army ?? '';
    this.armyLabel.textContent = content.armyLabel;
    this.armyCount.parentElement!.hidden = content.army === null;
    this.coins.classList.toggle('none', content.coins === null);
    this.coinsWon.textContent = content.coins ?? '';
    this.coinsLine.textContent = content.coinsLine;
    this.quip.textContent = content.quip;
    this.button.textContent = content.action;
    this.el.setAttribute('aria-label', `${content.title} – ${content.levelLine}`);
  }
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

/** An empty, reserved place for a later feature. */
function slot(className: string): HTMLDivElement {
  const el = div(`result-slot ${className}`);
  el.setAttribute('aria-hidden', 'true');
  return el;
}

function same(a: ResultContent | null, b: ResultContent | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.outcome === b.outcome &&
    a.levelLine === b.levelLine &&
    a.army === b.army &&
    a.coins === b.coins &&
    a.coinsLine === b.coinsLine &&
    a.quip === b.quip
  );
}
