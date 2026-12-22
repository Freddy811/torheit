/**
 * Sound around the levels (#43): what the flow sounds like, when there is
 * silence and when the sound button shows. Pure logic.
 */

import type { SoundCue } from '../../core/logic/sound-cues.ts';
import type { GameFlow, Phase } from './game-flow.ts';

/** The sound of getting from phase `before` to where `flow` is now, or null. Resuming a pause repeats nothing. */
export function phaseCue(before: Phase, flow: Pick<GameFlow, 'phase' | 'outcome'>): SoundCue | null {
  if (before !== 'run' && before !== 'finale') return null;
  if (flow.phase === 'stairs') return { sound: 'victory' };
  return flow.phase === 'result' && flow.outcome === 'defeat' ? { sound: 'defeat' } : null;
}

/** Whether anything may be heard: not in a pause, nor while the page is hidden. */
export function isAudible(phase: Phase, pageHidden: boolean, soundOn: boolean): boolean {
  return soundOn && !pageHidden && phase !== 'paused';
}

/** The sound button is in the main menu and in the pause; during the run there is only the pause button (GDD "Look & Feel"). */
export function showsSoundButton(phase: Phase): boolean {
  return phase === 'menu' || phase === 'paused';
}
