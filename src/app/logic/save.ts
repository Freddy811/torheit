/**
 * What is kept between visits (GDD "Technik": Speicherstand): the level to play
 * next, coins, upgrades, defeats, stars, best multipliers, the hints already shown and whether the sound is off.
 *
 * `storageProgressStore` keeps it as JSON in localStorage:
 *
 *   {"version":1,"level":2,"coins":170,"upgrades":{"coinBonus":1},"defeats":{"2":3},"stars":{"0":3,"1":1},"multipliers":{"0":5,"1":2},"hints":["shootingGate"],"sound":false}
 *
 * - Version 0 (before #35) had no `version`, only `level` and `hints`. It is
 *   understood when read and rewritten as version 1 by the next save.
 * - Each part is checked on its own: a broken one counts as missing, the
 *   others stay. New optional parts need no new version, only a changed
 *   meaning does.
 * - Saves from before there were stars (#49) get one for every level won so far.
 * - Saves from before the level selection (#160) have no `multipliers`;
 *   paid-multiplier.ts then goes by the stars.
 * - A save from a newer version of the game (an old page still open or cached)
 *   is neither read nor overwritten: the game plays on without saving.
 *
 * - Upgrades are only checked for being whole numbers. Unknown ids stay in the
 *   save; which ones count and up to what step, upgrades.ts decides.
 * - The start weapons of a save from before #164 are exchanged for the submachine
 *   gun and coins when read. The next save writes both together, so it happens once.
 * - The same goes for steps above the maximum of 10 that #183 brought: they are paid back.
 *
 * Pure logic: no DOM, no Three.js.
 */

import { exchangeStartWeapon, refundExtraSteps, type UpgradeSteps } from '../../core/logic/upgrades.ts';
import type { DefeatCounts } from './defeat-help.ts';
import type { MultiplierCounts } from './paid-multiplier.ts';
import { MAX_STARS, type StarCounts } from './stars.ts';

export interface Progress {
  /**
   * Index of the level to play next, or null if none was won yet. May lie past
   * the last level: then all levels are done.
   */
  readonly level: number | null;
  /** Coins in hand, a whole number. */
  readonly coins: number;
  readonly upgrades: UpgradeSteps;
  /** Defeats per level since its last victory (#40). */
  readonly defeats: DefeatCounts;
  /** Best stars per level (#49). */
  readonly stars: StarCounts;
  /** Best coin multiplier per level (#160). */
  readonly multipliers: MultiplierCounts;
}

export const NO_PROGRESS: Progress = { level: null, coins: 0, upgrades: {}, defeats: {}, stars: {}, multipliers: {} };

/** Where the progress is kept between visits. */
export interface ProgressStore {
  load(): Progress;
  /** Saves these parts in one go and leaves the others alone. */
  save(part: Partial<Progress>): void;
  /** Whether the one-time hint `id` was shown before (hint.ts). */
  hintSeen(id: string): boolean;
  saveHintSeen(id: string): void;
  /** Whether the sound is on (#43): yes, until it was turned off. */
  soundOn(): boolean;
  saveSoundOn(on: boolean): void;
  /** Deletes the progress and the hints. The sound is a setting and stays as it is. */
  clear(): void;
}

/** The part of the Web Storage API the progress store needs. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const PROGRESS_KEY = 'torheit.progress';
export const SAVE_VERSION = 1;

/**
 * The game had 10 levels at first and saved level 0 after the last one (#39).
 * Nothing else ever saved a 0, so in version 0 it means "all 10 done": go on
 * with the 11th.
 */
const LEVELS_BEFORE_39 = 10;

/** Levels there were when stars came (#49): no older save can have won more. */
const LEVELS_BEFORE_49 = 20;

type Json = Readonly<Record<string, unknown>>;
type SaveData = Progress & { readonly hints: readonly string[]; readonly sound?: boolean };

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isNewer = (raw: Json): boolean => typeof raw.version === 'number' && raw.version > SAVE_VERSION;

/** The entries of `value` that are whole numbers. */
function counts(value: unknown): Record<string, number> {
  const entries = isObject(value) ? Object.entries(value) : [];
  return Object.fromEntries(entries.filter((entry): entry is [string, number] => isCount(entry[1])));
}

/**
 * The stars of a save. One from before #49 has none: every level before the
 * saved one was won, and a victory is worth at least one star. Only then: later
 * the saved level says nothing about them, it starts over after the last one.
 */
function readStars(value: unknown, level: number | null): StarCounts {
  if (isObject(value)) return Object.fromEntries(Object.entries(counts(value)).filter(([, n]) => n >= 1 && n <= MAX_STARS));
  return Object.fromEntries(Array.from({ length: Math.min(level ?? 0, LEVELS_BEFORE_49) }, (_, i) => [i, 1]));
}

/** Reads a save of any known version; whatever is missing or broken counts as not there. */
function parse(raw: Json): SaveData {
  const saved = raw.version === undefined && raw.level === 0 ? LEVELS_BEFORE_39 : raw.level;
  const level = isCount(saved) && saved > 0 ? saved : null;
  const exchanged = exchangeStartWeapon(isCount(raw.coins) ? raw.coins : 0, counts(raw.upgrades));
  return {
    level,
    ...refundExtraSteps(exchanged.coins, exchanged.upgrades),
    defeats: counts(raw.defeats),
    stars: readStars(raw.stars, level),
    multipliers: counts(raw.multipliers),
    hints: Array.isArray(raw.hints) ? raw.hints.filter((id) => typeof id === 'string') : [],
    ...(typeof raw.sound === 'boolean' && { sound: raw.sound }),
  };
}

/**
 * Keeps the progress under `key`. Never throws: without storage (private mode,
 * blocked cookies) or with an unreadable value it behaves as "no progress".
 */
export function storageProgressStore(storage: KeyValueStorage | null, key = PROGRESS_KEY): ProgressStore {
  const readRaw = (): Json => {
    try {
      const saved: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
      return isObject(saved) ? saved : {};
    } catch {
      return {};
    }
  };
  const read = (): SaveData => {
    const raw = readRaw();
    return parse(isNewer(raw) ? {} : raw);
  };
  const write = (part: Partial<SaveData>): void => {
    const raw = readRaw();
    if (isNewer(raw)) return;
    try {
      // `raw` first: keeps parts this version does not know.
      storage?.setItem(key, JSON.stringify({ ...raw, version: SAVE_VERSION, ...parse(raw), ...part }));
    } catch {
      // Storage full or blocked: the game goes on, only the progress is not kept.
    }
  };
  return {
    load() {
      const { level, coins, upgrades, defeats, stars, multipliers } = read();
      return { level, coins, upgrades, defeats, stars, multipliers };
    },
    save: write,
    hintSeen(id) {
      return read().hints.includes(id);
    },
    saveHintSeen(id) {
      const { hints } = read();
      if (!hints.includes(id)) write({ hints: [...hints, id] });
    },
    soundOn() {
      return read().sound !== false;
    },
    saveSoundOn(on) {
      write({ sound: on });
    },
    clear() {
      const soundOn = this.soundOn();
      try {
        storage?.removeItem(key);
        if (!soundOn) write({ sound: false });
      } catch {
        // Blocked storage: there is nothing saved to delete either.
      }
    },
  };
}

/** In-memory store, for tests and for test levels that must not touch the real progress; `soundOn` is how the sound starts. */
export function memoryProgressStore(progress: Partial<Progress> = {}, soundOn = true): ProgressStore & { saved: Progress } {
  const hints = new Set<string>();
  return {
    saved: { ...NO_PROGRESS, ...progress },
    load() {
      return this.saved;
    },
    save(part) {
      this.saved = { ...this.saved, ...part };
    },
    hintSeen(id) {
      return hints.has(id);
    },
    saveHintSeen(id) {
      hints.add(id);
    },
    soundOn() {
      return soundOn;
    },
    saveSoundOn(on) {
      soundOn = on;
    },
    clear() {
      this.saved = NO_PROGRESS;
      hints.clear();
    },
  };
}
