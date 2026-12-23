import { describe, expect, it } from 'vitest';
import { createGameFlow } from './game-flow.ts';
import { NO_PROGRESS, memoryProgressStore, storageProgressStore, type KeyValueStorage, type ProgressStore } from './save.ts';
import { fakeStorage } from './storage-stub.ts';

/** A store on a storage that holds `raw`. */
const storeWith = (raw: string): ProgressStore => storageProgressStore(fakeStorage({ k: raw }), 'k');

/** One star for each of the first `levels` levels. */
const ONE_EACH = (levels: number) => Object.fromEntries(Array.from({ length: levels }, (_, i) => [i, 1]));

describe('storageProgressStore', () => {
  it('saves and loads level, coins, upgrades, defeats, stars and multipliers with the schema version', () => {
    const storage = fakeStorage();
    const store = storageProgressStore(storage, 'k');
    expect(store.load()).toEqual(NO_PROGRESS);
    store.save({ level: 4, coins: 170, upgrades: { damage: 2 }, defeats: { 4: 3 }, stars: { 0: 3, 1: 1 }, multipliers: { 0: 5, 1: 2 } });
    expect(JSON.parse(storage.data['k']!)).toEqual({ version: 1, level: 4, coins: 170, upgrades: { damage: 2 }, defeats: { 4: 3 }, stars: { 0: 3, 1: 1 }, multipliers: { 0: 5, 1: 2 }, hints: [] });
    expect(storageProgressStore(storage, 'k').load()).toEqual({ level: 4, coins: 170, upgrades: { damage: 2 }, defeats: { 4: 3 }, stars: { 0: 3, 1: 1 }, multipliers: { 0: 5, 1: 2 } });
  });

  it('leaves the other parts alone when saving one', () => {
    const store = storageProgressStore(fakeStorage(), 'k');
    store.save({ level: 4, coins: 170 });
    store.saveHintSeen('a');
    store.save({ coins: 20, upgrades: { damage: 1 } });
    store.save({ level: 5 });
    expect(store.load()).toEqual({ level: 5, coins: 20, upgrades: { damage: 1 }, defeats: {}, stars: {}, multipliers: {} });
    expect(store.hintSeen('a')).toBe(true);
  });

  it('keeps parts it does not know', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":3,"skins":[1,2]}' });
    storageProgressStore(storage, 'k').save({ coins: 5 });
    expect(JSON.parse(storage.data['k']!)).toMatchObject({ level: 3, coins: 5, skins: [1, 2] });
  });

  it('clears everything', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":3,"coins":9,"upgrades":{"damage":1},"hints":["a"]}', other: 'x' });
    const store = storageProgressStore(storage, 'k');
    store.clear();
    expect(storage.data).toEqual({ other: 'x' });
    expect(store.load()).toEqual(NO_PROGRESS);
    expect(store.hintSeen('a')).toBe(false);
  });

  it('remembers hints, without any progress as well', () => {
    const store = storageProgressStore(fakeStorage(), 'k');
    expect(store.hintSeen('a')).toBe(false);
    store.saveHintSeen('a');
    store.saveHintSeen('a');
    expect([store.hintSeen('a'), store.hintSeen('b')]).toEqual([true, false]);
    expect(store.load()).toEqual(NO_PROGRESS);
  });
});

describe('the sound setting (#43)', () => {
  it('is on until it is turned off, and stays off after a reload', () => {
    const storage = fakeStorage();
    expect(storageProgressStore(storage, 'k').soundOn()).toBe(true);
    storageProgressStore(storage, 'k').saveSoundOn(false);
    expect(storageProgressStore(storage, 'k').soundOn()).toBe(false);
    storageProgressStore(storage, 'k').saveSoundOn(true);
    expect(storageProgressStore(storage, 'k').soundOn()).toBe(true);
  });

  it('is no progress, and saving progress leaves it alone', () => {
    const store = storageProgressStore(fakeStorage(), 'k');
    store.saveSoundOn(false);
    expect(createGameFlow(3, store).hasProgress).toBe(false);
    store.save({ level: 2, coins: 5 });
    expect(store.soundOn()).toBe(false);
  });

  it('outlives a reset of the progress', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":3,"coins":9,"hints":["a"],"sound":false}' });
    const store = storageProgressStore(storage, 'k');
    store.clear();
    expect(storageProgressStore(storage, 'k').soundOn()).toBe(false);
    expect(store.load()).toEqual(NO_PROGRESS);
    expect(store.hintSeen('a')).toBe(false);
  });

  it('is on when the saved value is broken', () => {
    expect(storeWith('{"version":1,"sound":"no"}').soundOn()).toBe(true);
  });

  it('is known to a test level, which saves nothing', () => {
    const store = memoryProgressStore({}, false);
    expect(store.soundOn()).toBe(false);
    store.saveSoundOn(true);
    store.clear();
    expect(store.soundOn()).toBe(true);
  });
});

describe('stars (#49)', () => {
  it('are one for every level won in a save from before there were any', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":18,"coins":9,"upgrades":{"damage":1}}' });
    const store = storageProgressStore(storage, 'k');
    expect(store.load()).toEqual({ level: 18, coins: 9, upgrades: { damage: 1 }, defeats: {}, stars: ONE_EACH(18), multipliers: {} });
    store.save({ coins: 10 });
    expect(JSON.parse(storage.data['k']!).stars).toEqual(ONE_EACH(18));
  });

  it('stay when the saved level starts over after the last one', () => {
    const storage = fakeStorage({ k: '{"version":1,"level":20}' });
    const store = storageProgressStore(storage, 'k');
    expect(store.load().stars).toEqual(ONE_EACH(20));
    store.save({ level: 1 });
    expect(store.load().stars).toEqual(ONE_EACH(20));
  });

  it('do not follow the saved level once there are any', () => {
    const store = storeWith('{"version":1,"level":9,"stars":{"8":2}}');
    expect(store.load().stars).toEqual({ 8: 2 });
  });

  it('lose only broken values, and none are made up for an absurd level', () => {
    expect(storeWith('{"version":1,"level":3,"stars":{"0":3,"1":4,"2":0,"3":"2","4":-1}}').load().stars).toEqual({ 0: 3 });
    expect(storeWith('{"version":1,"level":9007199254740991}').load().stars).toEqual(ONE_EACH(20));
  });
});

describe('start weapons bought before #164', () => {
  const old = '{"version":1,"level":19,"coins":500,"upgrades":{"startArmy":5,"startWeapon":4},"defeats":{"19":2},"stars":{"0":3},"multipliers":{"0":5},"hints":["a"]}';
  const now = { level: 19, coins: 28500, upgrades: { startArmy: 5, mp: 1 }, defeats: { 19: 2 }, stars: { 0: 3 }, multipliers: { 0: 5 } };

  it('become the submachine gun and coins; everything else stays', () => {
    expect(storeWith(old).load()).toEqual(now);
  });

  it('are exchanged once, whatever is saved first', () => {
    for (const save of [
      (s: ProgressStore) => s.saveHintSeen('b'),
      (s: ProgressStore) => s.saveSoundOn(false),
      (s: ProgressStore) => s.save({ level: 19 }),
      (s: ProgressStore) => s.save({ coins: s.load().coins }),
      (s: ProgressStore) => s.save({ coins: s.load().coins, upgrades: s.load().upgrades }),
    ]) {
      const storage = fakeStorage({ k: old });
      expect(storageProgressStore(storage, 'k').load()).toEqual(now);
      save(storageProgressStore(storage, 'k'));
      save(storageProgressStore(storage, 'k'));
      expect(storageProgressStore(storage, 'k').load()).toEqual(now);
      expect(JSON.parse(storage.data['k']!).upgrades).toEqual({ startArmy: 5, mp: 1 });
    }
  });
});

describe('steps above 10 bought before #183', () => {
  const old = '{"version":1,"level":29,"coins":500,"upgrades":{"startArmy":12,"fireRate":11,"damage":10,"startWeapon":2}}';
  const now = { coins: 500 + 13790 + 17920 + 13790 + 4000, upgrades: { startArmy: 10, fireRate: 10, damage: 10, mp: 1 } };

  it('are paid back once, together with the old start weapons, whatever is saved first', () => {
    for (const save of [
      (s: ProgressStore) => s.saveHintSeen('b'),
      (s: ProgressStore) => s.saveSoundOn(false),
      (s: ProgressStore) => s.save({ coins: s.load().coins }),
      (s: ProgressStore) => s.save({ coins: s.load().coins, upgrades: s.load().upgrades }),
    ]) {
      const storage = fakeStorage({ k: old });
      expect(storageProgressStore(storage, 'k').load()).toMatchObject(now);
      save(storageProgressStore(storage, 'k'));
      save(storageProgressStore(storage, 'k'));
      expect(storageProgressStore(storage, 'k').load()).toMatchObject(now);
      expect(JSON.parse(storage.data['k']!)).toMatchObject(now);
    }
  });
});

describe('saves from before there was a version', () => {
  it('keep level and hints and begin without coins', () => {
    const storage = fakeStorage({ k: '{"level":7,"hints":["a"]}' });
    const store = storageProgressStore(storage, 'k');
    expect(store.load()).toEqual({ level: 7, coins: 0, upgrades: {}, defeats: {}, stars: ONE_EACH(7), multipliers: {} });
    expect(store.hintSeen('a')).toBe(true);
    store.save({ level: 8, coins: 120 });
    expect(JSON.parse(storage.data['k']!)).toEqual({ version: 1, level: 8, coins: 120, upgrades: {}, defeats: {}, stars: ONE_EACH(7), multipliers: {}, hints: ['a'] });
  });

  it('take someone who finished the first 10 levels, when there were no more, to level 11', () => {
    const store = storeWith('{"level":0}');
    expect(createGameFlow(20, store).level).toBe(10);
    store.saveHintSeen('a'); // rewrites the save as the current version
    expect(createGameFlow(20, store).level).toBe(10);
  });
});

describe('unusable saves', () => {
  it.each(['nope', '', '[1]', '7', 'null', '{}', '{"level":"2"}', '{"level":-3}', '{"version":"x"}', '{"version":1,"level":0}'])(
    'count as no progress and are replaced by the next save: %s',
    (raw) => {
      const store = storeWith(raw);
      expect(store.load()).toEqual(NO_PROGRESS);
      store.save({ level: 1, coins: 50 });
      expect(store.load()).toEqual({ level: 1, coins: 50, upgrades: {}, defeats: {}, stars: {}, multipliers: {} });
    },
  );

  it('lose only their broken parts', () => {
    expect(storeWith('{"version":1,"level":3,"coins":-5,"upgrades":[1],"hints":"a"}').load()).toEqual({ ...NO_PROGRESS, level: 3, stars: ONE_EACH(3), multipliers: {} });
    expect(storeWith('{"version":1,"level":3,"coins":1.5}').load().coins).toBe(0);
    expect(storeWith('{"version":1,"level":null,"coins":5,"upgrades":{"a":2,"b":"3","c":-1}}').load()).toEqual({
      level: null,
      coins: 5,
      upgrades: { a: 2 },
      defeats: {},
      stars: {},
      multipliers: {},
    });
    expect(storeWith('{"version":1,"level":3,"defeats":{"3":4,"5":-1,"6":"2"}}').load()).toMatchObject({ level: 3, defeats: { 3: 4 } });
    expect(storeWith('{"version":1,"level":3,"defeats":7}').load()).toEqual({ ...NO_PROGRESS, level: 3, stars: ONE_EACH(3), multipliers: {} });
    expect(storeWith('{"level":3,"hints":"a"}').hintSeen('a')).toBe(false);
  });

  it('from a newer version are neither read nor overwritten', () => {
    const raw = '{"version":2,"level":{"runner":5},"coins":900,"hints":["a"]}';
    const storage = fakeStorage({ k: raw });
    const store = storageProgressStore(storage, 'k');
    expect(store.load()).toEqual(NO_PROGRESS);
    expect(store.hintSeen('a')).toBe(false);
    store.save({ level: 1, coins: 50 });
    store.saveHintSeen('b');
    expect(storage.data['k']).toBe(raw);
  });

  it('never throw when the storage is missing or blocked', () => {
    const fail = (): never => {
      throw new Error('SecurityError');
    };
    const blocked: KeyValueStorage = { getItem: fail, setItem: fail, removeItem: fail };
    for (const storage of [blocked, null]) {
      const store = storageProgressStore(storage);
      expect(store.load()).toEqual(NO_PROGRESS);
      expect(store.hintSeen('a')).toBe(false);
      expect(() => store.save({ level: 1, coins: 1 })).not.toThrow();
      expect(() => store.saveHintSeen('a')).not.toThrow();
      expect(store.soundOn()).toBe(true);
      expect(() => store.saveSoundOn(false)).not.toThrow();
      expect(() => store.clear()).not.toThrow();
    }
  });
});

describe('memoryProgressStore', () => {
  it('behaves the same within a visit', () => {
    const store = memoryProgressStore({ level: 2 });
    store.save({ coins: 30 });
    store.saveHintSeen('a');
    expect(store.load()).toEqual({ level: 2, coins: 30, upgrades: {}, defeats: {}, stars: {}, multipliers: {} });
    store.clear();
    expect(store.load()).toEqual(NO_PROGRESS);
    expect(store.hintSeen('a')).toBe(false);
  });
});
