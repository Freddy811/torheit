import { hordeCut } from './defeat-help.ts';
import type { GameFlow, Outcome } from './game-flow.ts';

/**
 * What the result screen (GDD "Core Loop und Level-Ablauf", step 6) shows
 * after a level, and when it may be left. Pure logic: no DOM, no Three.js.
 *
 * Victory: level number, the stars (#49), the army left, the coins won and
 * "Weiter". Defeat: the level and "Nochmal", no stars. Both have a button to the
 * shop (#37). A replay (#160) leads back to the level selection and says why it
 * pays less or nothing.
 *
 * Tone (GDD "Entscheidungen"): a fair game meant seriously, with a wink. The
 * wink lives in one short line under the numbers.
 */

/**
 * Seconds the result has to be on screen before a tap, click or key leaves
 * it, so a tap meant for the last moment of the run does not skip it.
 */
export const CONTINUE_DELAY = 0.5;

export interface ResultContent {
  outcome: Outcome;
  title: string;
  /** "Level 3 geschafft" / "Level 3" (1-based for the player). */
  levelLine: string;
  /** Stars won with this victory, 1 to 3; null after a defeat. */
  stars: number | null;
  /** Soldiers left after a victory, formatted; null after a defeat. */
  army: string | null;
  /** Label under the army number ("Soldat übrig" / "Soldaten übrig"). */
  armyLabel: string;
  /** Coins won, "+180"; null after a defeat. */
  coins: string | null;
  /** The multiplier and what is in hand now: "Treppe ×3 · Gesamt 1.240". */
  coinsLine: string;
  /** The wink: one short line. After a defeat that brings help it says so instead (#40). */
  quip: string;
  /** Label of the continue button. */
  action: 'Weiter' | 'Nochmal' | 'Zur Auswahl';
  /** Whether there is a second way to the level selection: after a defeat in a replay. */
  levels: boolean;
}

/** The result screen's content, or null when the flow is not in the result phase. */
export function resultContent(
  flow: Pick<GameFlow, 'phase' | 'outcome' | 'level' | 'resumeLevel' | 'armyLeft' | 'multiplier' | 'paidBefore' | 'coins' | 'coinsWon' | 'starsWon' | 'defeats'>,
): ResultContent | null {
  if (flow.phase !== 'result' || flow.outcome === null) return null;
  const level = `Level ${flow.level + 1}`;
  const replay = flow.resumeLevel !== null;
  if (flow.outcome === 'victory') {
    return {
      outcome: 'victory',
      title: 'Sieg!',
      levelLine: `${level} geschafft`,
      stars: flow.starsWon,
      army: formatCount(flow.armyLeft),
      armyLabel: flow.armyLeft === 1 ? 'Soldat übrig' : 'Soldaten übrig',
      coins: `+${formatCount(flow.coinsWon)}`,
      coinsLine: coinsLine(flow),
      quip: victoryQuip(flow.armyLeft),
      action: replay ? 'Zur Auswahl' : 'Weiter',
      levels: false,
    };
  }
  const cut = hordeCut(flow.defeats, flow.level);
  return {
    outcome: 'defeat',
    title: 'Niederlage',
    levelLine: level,
    stars: null,
    army: null,
    armyLabel: '',
    coins: null,
    coinsLine: '',
    quip: cut > 0 ? helpLine(cut) : defeatQuip(flow.level),
    action: 'Nochmal',
    levels: replay,
  };
}

/** Where the coins come from. A replay pays only for steps not reached before in this level (#160). */
function coinsLine({ multiplier, paidBefore, coins }: Pick<GameFlow, 'multiplier' | 'paidBefore' | 'coins'>): string {
  const total = `Gesamt ${formatCount(coins)}`;
  if (paidBefore === 0) return `Treppe ×${multiplier} · ${total}`;
  if (multiplier > paidBefore) return `Treppe ×${multiplier} statt ×${paidBefore} · ${total}`;
  return `Treppe ×${multiplier} · bis ×${paidBefore} schon ausgezahlt`;
}

/** The line under a victory, by how much of the army made it. */
export function victoryQuip(armyLeft: number): string {
  if (armyLeft >= 1000) return 'Eine Armee wie aus der Werbung. Nur echt.';
  if (armyLeft >= 100) return 'Der Boss hätte besser zu Hause bleiben sollen.';
  if (armyLeft >= 10) return 'Ordentlich Truppe übrig. Das spricht für deine Rechenkünste.';
  if (armyLeft > 1) return 'Knapp. Aber knapp ist auch gewonnen.';
  return 'Einer hat gereicht. Ein Held, ganz allein.';
}

export const DEFEAT_QUIPS: readonly string[] = [
  'Die Tore haben gewonnen. Diesmal.',
  'Nicht jedes große Tor ist ein gutes Tor.',
  'Kopfrechnen unter Zeitdruck. Gleich nochmal.',
  'Der Boss bedankt sich für den Besuch.',
];

/** The line under a defeat; changes from level to level, fixed within one. */
export function defeatQuip(level: number): string {
  const i = ((Math.floor(level) % DEFEAT_QUIPS.length) + DEFEAT_QUIPS.length) % DEFEAT_QUIPS.length;
  return DEFEAT_QUIPS[i]!;
}

/** Tells that the hordes will be `percent` smaller in the next try. */
export function helpLine(percent: number): string {
  return `Die Horden werden müde: ${percent}\u00a0% kleiner.`;
}

/** How to leave the screen, for touch or for mouse and keyboard (GDD "Steuerung"). */
export function continueHint(touch: boolean): string {
  return touch ? 'Tippen zum Fortsetzen' : 'Klick oder Leertaste zum Fortsetzen';
}

/** "25.000": big armies get German thousands separators. */
export function formatCount(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString('de-DE');
}

/** Counts how long the result has been on screen; reset outside the result phase. */
export interface ContinueGate {
  shownFor: number;
}

export function createContinueGate(): ContinueGate {
  return { shownFor: 0 };
}

/** Call every frame with whether the result is showing. */
export function stepContinueGate(gate: ContinueGate, dt: number, showing: boolean): void {
  gate.shownFor = showing ? gate.shownFor + Math.max(0, dt) : 0;
}

/** True once the result has been on screen long enough to be left. */
export function canContinue(gate: ContinueGate): boolean {
  return gate.shownFor >= CONTINUE_DELAY;
}
