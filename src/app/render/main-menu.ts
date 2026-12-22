import type { GameFlow } from '../logic/game-flow.ts';
import { menuContent } from '../logic/main-menu.ts';
import { tapButton } from './tap-button.ts';

export interface MainMenuActions {
  play(): void;
  levels(): void;
  shop(): void;
  askReset(): void;
  cancelReset(): void;
  reset(): void;
}

/**
 * The main menu (#101) and the question before the progress is reset: an HTML
 * overlay over the 9:16 frame. What shows when comes from `menuContent`; the
 * DOM is only touched when that changes.
 *
 * An empty slot keeps room for the choice of mode (#90), so adding it later
 * does not move the rest. The buttons for the levels (#160) and the shop (#37)
 * keep their place while hidden.
 */
export class MainMenu {
  private readonly el = div('main-menu');
  private readonly home = div('menu-home');
  private readonly dialog = div('menu-dialog');
  private readonly stars = div('menu-stars');
  private readonly playButton: HTMLButtonElement;
  private readonly levelsButton: HTMLButtonElement;
  private readonly shopButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private shown: string | undefined;

  constructor(parent: HTMLElement, actions: MainMenuActions) {
    const title = document.createElement('h1');
    title.className = 'menu-title';
    title.textContent = 'Torheit';
    this.playButton = tapButton('menu-play', '', actions.play);
    this.levelsButton = tapButton('menu-shop-button', 'Level', actions.levels);
    this.shopButton = tapButton('menu-shop-button', 'Shop', actions.shop);
    const shop = div('menu-slot menu-shop');
    shop.append(this.levelsButton, this.shopButton);
    this.resetButton = tapButton('menu-reset', 'Fortschritt zurücksetzen', actions.askReset);
    const footer = div('menu-footer');
    footer.append(this.resetButton);
    this.home.append(
      title,
      div('menu-tagline', 'Das Spiel, das dir die Werbung versprochen hat.'),
      this.stars,
      div('menu-slot menu-modes'),
      this.playButton,
      shop,
      footer,
    );

    this.dialog.setAttribute('role', 'alertdialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'Fortschritt zurücksetzen');
    this.cancelButton = tapButton('menu-cancel', 'Abbrechen', actions.cancelReset);
    const card = div('menu-dialog-card');
    card.append(
      div('menu-dialog-title', 'Alles auf Anfang?'),
      div(
        'menu-dialog-text',
        'Dein Fortschritt wird gelöscht, endgültig. Es geht wieder bei Level\u00a01 los. Die Tore freuen sich schon.',
      ),
      this.cancelButton,
      tapButton('menu-confirm', 'Zurücksetzen', actions.reset),
    );
    this.dialog.append(card);

    this.el.append(this.home, this.dialog);
    parent.append(this.el);
    // A press next to the buttons does nothing, not even steer.
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /** Call every frame. */
  sync(flow: GameFlow): void {
    const content = menuContent(flow);
    const key = JSON.stringify(content);
    if (key === this.shown) return;
    this.shown = key;
    this.el.hidden = content === null;
    if (!content) return;
    this.home.hidden = content.confirming;
    this.dialog.hidden = !content.confirming;
    this.playButton.textContent = content.play;
    this.stars.textContent = content.stars ?? '';
    this.levelsButton.hidden = !content.levels;
    this.shopButton.hidden = !content.shop;
    this.resetButton.hidden = !content.canReset;
    if (content.confirming) this.cancelButton.focus(); // Enter takes the harmless answer
  }
}

function div(className: string, text = ''): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
}
