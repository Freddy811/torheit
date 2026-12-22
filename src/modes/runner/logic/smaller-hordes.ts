/**
 * Smaller hordes as help after defeats (#40, app/logic/defeat-help.ts). The
 * level data stays as it is: the level checker and the measure of the bonus
 * stairs know nothing about it.
 *
 * Pure logic: no DOM, no Three.js.
 */

import type { Track } from './track.ts';

/** `track` with every enemy group `percent` smaller, rounded, but never empty. With 0 it is the track itself. */
export function withSmallerHordes(track: Track, percent: number): Track {
  if (percent === 0) return track;
  return {
    ...track,
    sections: track.sections.map((section) =>
      section.enemies
        ? { ...section, enemies: section.enemies.map((g) => ({ ...g, count: Math.max(1, Math.round((g.count * (100 - percent)) / 100)) })) }
        : section,
    ),
  };
}
