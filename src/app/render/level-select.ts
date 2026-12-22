import type { GameFlow } from '../logic/game-flow.ts';
import { LEVELS_PER_PAGE, levelSelectContent, tileLabel, type LevelTile } from '../logic/level-select.ts';
import { MAX_STARS } from '../logic/stars.ts';
import { canContinue, createContinueGate, stepContinueGate } from '../logic/result-screen.ts';
import { tapButton } from './tap-button.ts';

export interface LevelSelectActions {
  /** `level` is 0-based. */
  choose(level: number): void;
  turnPage(by: number): void;
  back(): void;
}

/**
 * The level selection (#160): an HTML overlay over the 9:16 frame. Pages
 * instead of scrolling, because the game takes every touch for itself. The
 * arrows sit beside "Zurück", so a full page needs no further row. What shows
 * comes from `levelSelectContent`; the DOM is only touched when that changes.
 *
 * Tiles wait a moment after opening, so that a double tap on the result does
 * not start a level.
 */
export class LevelSelect {
  private readonly layer = div('level-select-layer');
  private readonly title = document.createElement('h2');
  private readonly stars = div('level-select-stars');
  private readonly tiles: TileView[];
  private readonly backArrow: HTMLButtonElement;
  private readonly forwardArrow: HTMLButtonElement;
  private readonly gate = createContinueGate();
  private shown: string | undefined;

  constructor(parent: HTMLElement, actions: LevelSelectActions) {
    this.title.className = 'level-select-title';
    const grid = div('level-grid');
    this.tiles = Array.from({ length: LEVELS_PER_PAGE }, () => {
      const tile = new TileView((level) => {
        if (canContinue(this.gate)) actions.choose(level);
      });
      grid.append(tile.el);
      return tile;
    });
    this.backArrow = arrow('‹', 'Vorige Level', () => actions.turnPage(-1));
    this.forwardArrow = arrow('›', 'Weitere Level', () => actions.turnPage(1));
    const footer = div('level-select-footer');
    footer.append(this.backArrow, tapButton('menu-shop-button', 'Zurück', actions.back), this.forwardArrow);
    const page = div('level-select');
    page.append(this.title, this.stars, grid, footer);
    this.layer.append(page);
    this.layer.hidden = true;
    parent.append(this.layer);
    // A press next to the buttons does nothing, not even steer.
    this.layer.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /** Call every frame. */
  sync(flow: GameFlow, dt: number): void {
    const content = levelSelectContent(flow);
    stepContinueGate(this.gate, dt, content !== null);
    const key = JSON.stringify(content);
    if (key === this.shown) return;
    this.shown = key;
    this.layer.hidden = content === null;
    if (!content) return;
    this.title.textContent = content.title;
    this.stars.textContent = content.stars;
    this.tiles.forEach((tile, i) => tile.show(content.tiles[i]));
    for (const [button, on] of [[this.backArrow, content.back], [this.forwardArrow, content.forward]] as const) {
      button.hidden = !content.paged;
      button.setAttribute('aria-disabled', String(!on));
    }
  }
}

class TileView {
  readonly el: HTMLButtonElement;
  private readonly number = document.createElement('span');
  private readonly below = document.createElement('span');
  private level = 0;

  constructor(onTap: (level: number) => void) {
    this.el = tapButton('level-tile', '', () => onTap(this.level));
    this.number.className = 'level-tile-number';
    this.below.className = 'level-tile-below';
    this.el.append(this.number, this.below);
  }

  /** Without a tile the place stays empty. */
  show(tile: LevelTile | undefined): void {
    this.el.hidden = !tile;
    if (!tile) return;
    this.level = tile.level;
    this.el.dataset.state = tile.state;
    this.el.setAttribute('aria-label', tileLabel(tile));
    this.el.setAttribute('aria-disabled', String(tile.state === 'locked')); // not `disabled`: a tap must still stop here
    this.number.textContent = String(tile.level + 1);
    this.below.replaceChildren(...below(tile));
  }
}

/** The lock, "Neu" or the stars. */
function below({ state, stars }: LevelTile): (Node | string)[] {
  if (state === 'locked') return [lock()];
  if (stars === 0) return ['Neu'];
  return Array.from({ length: MAX_STARS }, (_, i) => {
    const star = document.createElement('span');
    star.textContent = '★';
    star.className = i < stars ? 'won' : 'missed';
    return star;
  });
}

function lock(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 10V7a6 6 0 0 1 12 0v3h1v11H5V10zm3 0h6V7a3 3 0 0 0-6 0z');
  svg.append(path);
  return svg;
}

function arrow(sign: string, label: string, onTap: () => void): HTMLButtonElement {
  const el = tapButton('level-arrow', sign, onTap);
  el.setAttribute('aria-label', label);
  return el;
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}
