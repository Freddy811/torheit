import type { Phase } from '../logic/game-flow.ts';
import { showsSoundButton } from '../logic/sound.ts';
import { tapButton } from './tap-button.ts';

/** A loudspeaker; the style sheet shows either its waves or the cross. */
const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true">
<path d="M3 9v6h4l5 4.5v-15L7 9z" fill="currentColor"/>
<path class="sound-waves" d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.2a8.2 8.2 0 0 1 0 11.6"/>
<path class="sound-cross" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>
</svg>`;

/**
 * Turns the sound on and off (#43). It sits top right in the main menu and in
 * the pause, where the pause button is during the run. Has to be added after
 * those screens to lie on top of them.
 */
export class SoundButton {
  private readonly el: HTMLButtonElement;
  private shown: string | undefined;

  constructor(parent: HTMLElement, onToggle: () => void) {
    this.el = tapButton('sound-button', '', onToggle);
    this.el.innerHTML = ICON;
    const layer = document.createElement('div');
    layer.className = 'sound-layer';
    layer.append(this.el);
    parent.append(layer);
  }

  /** Call every frame; the DOM is only touched when something changes. */
  sync(phase: Phase, on: boolean): void {
    const visible = showsSoundButton(phase);
    const key = `${visible} ${on}`;
    if (key === this.shown) return;
    this.shown = key;
    this.el.hidden = !visible;
    this.el.classList.toggle('off', !on);
    this.el.setAttribute('aria-label', on ? 'Ton ausschalten' : 'Ton einschalten');
  }
}
