import type { UpgradeId } from '../../core/logic/upgrades.ts';
import type { GameFlow } from '../logic/game-flow.ts';
import { canContinue, createContinueGate, stepContinueGate } from '../logic/result-screen.ts';
import { shopContent, type ShopRow } from '../logic/shop.ts';
import { tapButton } from './tap-button.ts';

/**
 * The upgrade shop (#37): an HTML overlay over the 9:16 frame, one row per
 * upgrade. What shows comes from `shopContent`; the DOM is only touched when
 * that changes. All rows fit without scrolling, which touch cannot do in the
 * game frame (SteerInput).
 *
 * Buying and the way to the main menu only work once the shop has been up for a moment, so that a double
 * tap on the button to the shop does not buy what appears under the finger.
 */
export class Shop {
  private readonly el = div('shop');
  private readonly purse = div('shop-coins');
  private readonly coins = document.createElement('span');
  private readonly list = div('shop-list');
  private readonly leaveButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly rows = new Map<UpgradeId, RowView>();
  private readonly gate = createContinueGate();
  private shown: string | undefined;

  constructor(
    parent: HTMLElement,
    private readonly onBuy: (id: UpgradeId) => boolean,
    onLeave: () => void,
    onMenu: () => void,
  ) {
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Shop');
    const title = document.createElement('h2');
    title.className = 'shop-title';
    title.textContent = 'Shop';
    this.purse.setAttribute('aria-live', 'polite');
    const unit = document.createElement('span');
    unit.className = 'shop-coins-unit';
    unit.textContent = 'Münzen';
    this.purse.append(coinIcon(), this.coins, unit);
    this.leaveButton = tapButton('shop-leave', '', onLeave);
    this.menuButton = tapButton('shop-menu', 'Menü', () => {
      if (canContinue(this.gate)) onMenu();
    });
    const actions = div('shop-actions');
    actions.append(this.menuButton, this.leaveButton);
    this.el.append(title, this.purse, this.list, actions);
    parent.append(this.el);
    // A press next to the buttons does nothing, not even steer.
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  /** Call every frame. `dt`: real seconds. */
  sync(flow: GameFlow, dt: number): void {
    const content = shopContent(flow);
    stepContinueGate(this.gate, dt, content !== null);
    const key = JSON.stringify(content);
    if (key === this.shown) return;
    this.shown = key;
    this.el.hidden = content === null;
    if (!content) return;
    this.coins.textContent = content.coins;
    this.purse.classList.toggle('long', content.coins.length > 11); // from 1.000.000.000 on
    this.leaveButton.textContent = content.leave;
    this.menuButton.hidden = !content.menu;
    for (const row of content.rows) this.rowView(row.id).show(row);
  }

  private rowView(id: UpgradeId): RowView {
    let view = this.rows.get(id);
    if (!view) {
      const created = new RowView(() => {
        if (canContinue(this.gate) && this.onBuy(id)) created.celebrate();
      });
      view = created;
      this.rows.set(id, view);
      this.list.append(view.el);
    }
    return view;
  }
}

class RowView {
  readonly el = div('shop-row');
  private readonly name = div('shop-name');
  private readonly step = div('shop-step');
  private readonly now = document.createElement('span');
  private readonly next = document.createElement('span');
  private readonly note = div('shop-note');
  private readonly price = document.createElement('span');
  private readonly missing = div('shop-missing');
  private readonly buyButton: HTMLButtonElement;

  constructor(onBuy: () => void) {
    this.next.className = 'shop-next';
    const effect = div('shop-effect');
    effect.append(this.now, this.next);
    const text = div('shop-text');
    text.append(this.name, this.step, effect, this.note);
    this.buyButton = tapButton('shop-buy', '', onBuy);
    this.buyButton.append(coinIcon(), this.price);
    const max = div('shop-max');
    max.textContent = 'Voll ausgebaut';
    const side = div('shop-side');
    side.append(this.buyButton, this.missing, max);
    this.el.append(text, side);
  }

  show(row: ShopRow): void {
    this.el.dataset.state = row.state;
    this.name.textContent = row.name;
    this.step.textContent = row.step;
    this.now.textContent = row.now;
    this.next.textContent = row.next === null ? '' : ` → ${row.next}`;
    this.note.textContent = row.note;
    this.price.textContent = row.price ?? '';
    this.missing.textContent = row.missing ?? '';
    // Not `disabled`: a tap on it must still stop here.
    this.buyButton.setAttribute('aria-disabled', String(row.state !== 'affordable'));
    this.buyButton.setAttribute('aria-label', `${row.name} kaufen, ${row.price ?? ''} Münzen`);
  }

  /** A short flash: this is what was just bought. */
  celebrate(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.el.animate([{ background: 'rgb(255 210 63 / 70%)', scale: 1.03 }, {}], { duration: 350, easing: 'ease-out' });
  }
}

function coinIcon(): HTMLSpanElement {
  const icon = document.createElement('span');
  icon.className = 'shop-coin';
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}
