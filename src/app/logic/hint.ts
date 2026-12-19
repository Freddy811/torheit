/**
 * A short text during the run that explains something the first time the
 * player meets it, and never again (#129). That it was seen is kept with the
 * progress, so "Fortschritt zurücksetzen" brings it back.
 *
 * The game does not stop for it. Pure logic: the caller says when the thing to
 * explain is there (`due`); render/hint-text.ts shows it.
 */

import type { ProgressStore } from './game-flow.ts';

/** Seconds a hint stays up. */
export const HINT_TIME = 2.2;

export interface Hint {
  /** Name under which the store remembers that it was seen. */
  readonly id: string;
  readonly store: ProgressStore;
  seen: boolean;
  /** Seconds it is still up, 0 = not shown. */
  left: number;
}

export function createHint(id: string, store: ProgressStore): Hint {
  return { id, store, seen: store.hintSeen(id), left: 0 };
}

/** Call whenever a level is built anew: hides the hint and looks up whether it was seen (the progress may be gone). */
export function resetHint(hint: Hint): void {
  hint.left = 0;
  hint.seen = hint.store.hintSeen(hint.id);
}

/** Call every frame of the run with the game clock's `dt`: shows the hint the first time it is `due`. */
export function updateHint(hint: Hint, dt: number, due: boolean): void {
  if (hint.left > 0) {
    hint.left = Math.max(0, hint.left - dt);
  } else if (due && !hint.seen) {
    hint.seen = true;
    hint.left = HINT_TIME;
    hint.store.saveHintSeen(hint.id);
  }
}
