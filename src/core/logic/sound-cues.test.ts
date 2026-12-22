import { describe, expect, it } from 'vitest';
import type { Gate } from './gates.ts';
import {
  MAX_VOICES,
  MAX_VOICES_FOR_SHOTS,
  createShotSounds,
  gateCues,
  hasRoom,
  plingPitch,
  resetShotSounds,
  shotCues,
  type ShotSounds,
  type SoundCue,
} from './sound-cues.ts';
import type { HitEvent, WeaponId } from './weapons.ts';

const add = (value: number): Gate => ({ op: 'add', value });
const mul = (value: number): Gate => ({ op: 'mul', value });
const shoot = (value: number): Gate => ({ op: 'shoot', value, max: 999 });
const hit = (shots: number, by?: HitEvent['by']): HitEvent => ({
  target: { kind: 'enemy', index: 0 },
  z: 40,
  x: 0,
  shots,
  damage: shots,
  killed: 0,
  destroyed: false,
  ...(by && { by }),
});

/** What is heard of `hits` in one frame of 1/60 s, with the army at 10. */
function frame(sounds: ShotSounds, hits: HitEvent[], weapon: WeaponId = 'machineGun', random = () => 0.5): SoundCue[] {
  const out: SoundCue[] = [];
  shotCues(sounds, hits, weapon, 10, 1 / 60, (_, distance) => distance / 30, random, out);
  return out;
}

describe('plingPitch', () => {
  it.each([
    ['+', [1, 5, 10, 20, 50, 100, 500, 5000].map(add)],
    ['shooting gate', [1, 10, 100].map(shoot)],
    ['×', [2, 3, 5, 10].map(mul)],
  ])('rises with the number of a %s gate', (_, gates) => {
    const pitches = gates.map(plingPitch);
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
    expect(new Set(pitches).size).toBeGreaterThan(gates.length - 2);
  });

  it('stays within three octaves, whatever the number', () => {
    for (const gate of [add(0), add(1), add(1e9), mul(1), mul(1e6)]) {
      expect(plingPitch(gate)).toBeGreaterThanOrEqual(-12);
      expect(plingPitch(gate)).toBeLessThanOrEqual(30);
    }
  });
});

describe('gateCues', () => {
  it('tells good, bad and weapon gates apart', () => {
    expect(gateCues(add(5))).toEqual([{ sound: 'pling', semitones: 0 }]);
    expect(gateCues(mul(3)).map((c) => c.sound)).toEqual(['pling', 'pling', 'pling']);
    expect(gateCues({ op: 'sub', value: 5 })).toEqual([{ sound: 'badGate' }]);
    expect(gateCues({ op: 'div', value: 2 })).toEqual([{ sound: 'badGate' }]);
    expect(gateCues({ op: 'weapon', weapon: 'laser' })).toEqual([{ sound: 'weapon' }]);
  });

  it('goes by the value a shooting gate was shot to', () => {
    expect(gateCues(shoot(-3))).toEqual([{ sound: 'badGate' }]);
    expect(gateCues(shoot(20))[0]!.sound).toBe('pling');
  });
});

describe('shotCues', () => {
  it('plays a lone shot at once', () => {
    expect(frame(createShotSounds(), [hit(1)])).toMatchObject([{ sound: 'machineGun' }]);
    expect(frame(createShotSounds(), [])).toEqual([]);
  });

  it.each([
    ['pistol', 8],
    ['shotgun', 5],
    ['machineGun', 14],
    ['laser', 7],
  ] as const)('is heard at most about %s: %i times a second, however many soldiers fire', (weapon, most) => {
    for (const shots of [1, 15, 300]) {
      const sounds = createShotSounds();
      let heard = 0;
      for (let i = 0; i < 600; i++) heard += frame(sounds, [hit(shots), hit(shots)], weapon).length;
      expect(heard / 10).toBeLessThanOrEqual(most);
      expect(heard / 10).toBeGreaterThan(most * 0.7);
    }
  });

  it('makes a big army fuller and deeper, but hardly louder', () => {
    const [one] = frame(createShotSounds(), [hit(1)]);
    const [many] = frame(createShotSounds(), [hit(300)]);
    expect(many!.gain).toBeGreaterThan(one!.gain!);
    expect(many!.gain).toBeLessThanOrEqual(1);
    expect(many!.semitones).toBeLessThan(one!.semitones!);
  });

  it('counts the pellets of a shotgun as one shot', () => {
    expect(frame(createShotSounds(), [hit(5)], 'shotgun')).toEqual(frame(createShotSounds(), [hit(1)], 'shotgun'));
  });

  it('lets a rocket explode when it lands', () => {
    expect(frame(createShotSounds(), [hit(1)], 'rocket')).toMatchObject([{ sound: 'rocket' }, { sound: 'explosion', delay: 1 }]);
  });

  it('hears vehicles next to the soldiers', () => {
    const cues = frame(createShotSounds(), [hit(1), hit(1, 'tank'), hit(1, 'helicopter')]);
    expect(cues.map((c) => c.sound)).toEqual(['machineGun', 'tank', 'helicopter']);
  });

  it('starts afresh after a reset', () => {
    const sounds = createShotSounds();
    frame(sounds, [hit(1)]);
    expect(frame(sounds, [hit(1)])).toEqual([]);
    resetShotSounds(sounds);
    expect(frame(sounds, [hit(1)])).toHaveLength(1);
  });
});

it('shots leave room for more important sounds', () => {
  expect([hasRoom('pistol', MAX_VOICES_FOR_SHOTS - 1), hasRoom('pistol', MAX_VOICES_FOR_SHOTS)]).toEqual([true, false]);
  expect([hasRoom('pling', MAX_VOICES_FOR_SHOTS), hasRoom('pling', MAX_VOICES)]).toEqual([true, false]);
});
