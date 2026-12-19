/**
 * A button inside the game frame. It acts on pointerdown: SteerInput swallows
 * touchstart, so a touch never becomes a click here. Pointer and key stop at
 * the button, so a press neither starts a steering drag nor also counts as
 * "tap to continue" on the screen around it.
 */
export function tapButton(className: string, label: string, onTap: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.className = className;
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault(); // no focus, so Enter / Space stay with the game
    if (e.button === 0) onTap();
  });
  // Keys are handled here and not through the click they cause: a held Enter
  // would repeat it, possibly on the next screen's button.
  el.addEventListener('keydown', (e) => {
    if (e.code !== 'Enter' && e.code !== 'Space') return;
    e.stopPropagation();
    e.preventDefault();
    if (!e.repeat) onTap();
  });
  el.addEventListener('keyup', (e) => {
    if (e.code === 'Space') e.preventDefault();
  });
  el.addEventListener('click', (e) => {
    if (e.detail === 0) onTap(); // screen readers; the mouse has had its pointerdown
  });
  return el;
}
