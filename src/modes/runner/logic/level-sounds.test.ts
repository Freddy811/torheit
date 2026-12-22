import { describe, expect, it } from 'vitest';
import type { SoundCue } from '../../../core/logic/sound-cues.ts';
import type { SoundId } from '../../../core/logic/sound-synth.ts';
import type { WeaponId } from '../../../core/logic/weapons.ts';
import type { Level } from './level-format.ts';
import { BOOSTS_LEVEL } from './boosts-level.ts';
import { createLevelRun, stepLevel } from './level-run.ts';
import { createLevelSounds, levelCues } from './level-sounds.ts';
import { LEVELS } from './levels.ts';
import { OBSTACLES_LEVEL } from './obstacles-level.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { VEHICLES_LEVEL } from './vehicles-level.ts';
import { WEAPONS_LEVEL } from './weapons-level.ts';

const FLIGHT = 0.5;

/** Everything heard with the army always at `x`, and what happened. */
function play(data: Level, x: number, weapon: WeaponId = 'pistol') {
  const level = createLevelRun(data.track, data.startArmy, weapon, data.boss, RUNNER_CONFIG);
  const sounds = createLevelSounds();
  const cues: (SoundCue & { at: number })[] = [];
  const seen = { gates: 0, bursts: 0, weaponCrates: 0, strikes: 0, seconds: 0 };
  while (level.outcome === null) {
    const { weapon: shown } = level.armament;
    stepLevel(level, 1 / 60, x);
    seen.seconds += 1 / 60;
    for (const cue of levelCues(sounds, level, shown, 1 / 60, () => FLIGHT)) cues.push({ ...cue, at: seen.seconds });
    seen.gates += level.gateEvents.filter((e) => e.type === 'gate').length;
    seen.strikes += level.strikes.length;
    for (const { target, destroyed } of level.hits) {
      if (target.kind !== 'crate' || !destroyed) continue;
      seen.bursts++;
      if (level.field.crates[target.index]!.crate.content.kind === 'weapon') seen.weaponCrates++;
    }
  }
  const of = (...ids: SoundId[]) => cues.filter((c) => ids.includes(c.sound));
  return { cues, seen, of };
}

describe('levelCues', () => {
  it('plays one sound per gate, crate and strike', () => {
    const { seen, of } = play(WEAPONS_LEVEL, 1.2);
    expect(seen.bursts).toBeGreaterThan(0);
    expect(of('crate')).toHaveLength(seen.bursts);
    expect(of('bossStrike')).toHaveLength(seen.strikes);
    const weaponGates = of('weapon').length - seen.weaponCrates;
    const plings = of('pling').filter((c) => !c.delay).length;
    expect(plings + of('badGate').length + weaponGates).toBe(seen.gates);
  });

  it('lets a crate burst when the last shot lands, then the new weapon', () => {
    const { of } = play(WEAPONS_LEVEL, 1.2);
    expect(of('crate')[0]!.delay).toBe(FLIGHT);
    expect(of('weapon').some((c) => (c.delay ?? 0) > FLIGHT)).toBe(true);
  });

  it('hears every upgrade from a crate (#27)', () => {
    const { seen, of } = play(BOOSTS_LEVEL, 1.2);
    // 6 upgrades and the machine gun; the way on the right has no weapon gate.
    expect(seen.bursts).toBe(8);
    expect(of('weapon')).toHaveLength(7);
  });

  it('hears soldiers fall at an obstacle, but not in every frame', () => {
    const losses = play(OBSTACLES_LEVEL, 1.2).of('loss');
    expect(losses.length).toBeGreaterThan(0);
    for (let i = 1; i < losses.length; i++) expect(losses[i]!.at - losses[i - 1]!.at).toBeGreaterThan(0.14);
  });

  it('hears tanks and helicopters', () => {
    const { of } = play(VEHICLES_LEVEL, -1.2);
    expect(of('tank').length).toBeGreaterThan(0);
    expect(of('helicopter').length).toBeGreaterThan(0);
  });

  it('never plays more than a handful of sounds a second on average', () => {
    for (const data of [LEVELS[0]!, LEVELS[9]!, WEAPONS_LEVEL, VEHICLES_LEVEL]) {
      const { cues, seen } = play(data, 1.2, 'machineGun');
      expect(cues.length / seen.seconds).toBeLessThan(20);
    }
  });
});
