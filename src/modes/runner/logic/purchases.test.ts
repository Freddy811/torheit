import { describe, expect, it } from 'vitest';
import { isGliding } from '../../../core/logic/gate-pairs.ts';
import { upgradeEffects, type UpgradeSteps } from '../../../core/logic/upgrades.ts';
import { GENERATED_LEVELS } from './generated-levels.ts';
import { checkLevel, type LevelCheck } from './level-check.ts';
import { loadLevel, type Level } from './level-format.ts';
import { winChance, withoutTanks } from './level-generator.ts';
import { trackGatePairs } from './track.ts';

/** Players with nothing from the shop, with a little and with some more (#171). */
const PLAYERS: Readonly<Record<string, UpgradeSteps>> = {
  'without purchases': {},
  'with the MP and 5 soldiers': { mp: 1, startArmy: 5 },
  'with 3 steps of fire rate and damage as well': { mp: 1, startArmy: 5, fireRate: 3, damage: 3 },
};
const LEVELS = GENERATED_LEVELS.map(({ number, data }) => ({ number, level: loadLevel(data) }));

function check(level: Level, upgrades: UpgradeSteps): LevelCheck {
  const { extraSoldiers, startWeapon, boost } = upgradeEffects(upgrades);
  return checkLevel(level, { startArmy: level.startArmy + extraSoldiers, startWeapon, boost });
}

/** Soldiers left on the best route with the weapon at gate `g`, and with the soldiers. */
function bestOfBoth(level: Level, { routes }: LevelCheck, g: number): [weapon: number, soldiers: number] {
  const pair = trackGatePairs(level.track)[g]!;
  const weaponSide = !isGliding(pair) && pair.left.op === 'weapon' ? 'left' : 'right';
  const most = (weapon: boolean) => Math.max(0, ...routes.filter((r) => r.outcome === 'victory' && (r.sides[g] === weaponSide) === weapon).map((r) => r.army));
  return [most(true), most(false)];
}

describe.each(Object.entries(PLAYERS))('the generated levels %s (#171)', (_, upgrades) => {
  const played = LEVELS.map((l) => ({ ...l, check: check(l.level, upgrades) }));

  it('make the weapon the better choice at some gates and the soldiers at others', () => {
    let [weapons, soldiers] = [0, 0];
    for (const { level, check } of played) {
      trackGatePairs(level.track).forEach((pair, g) => {
        if (isGliding(pair) || (pair.left.op !== 'weapon' && pair.right.op !== 'weapon')) return;
        const [weapon, more] = bestOfBoth(level, check, g);
        // Only what a player would notice.
        if (more < 0.95 * weapon) weapons++;
        else if (weapon < 0.95 * more) soldiers++;
      });
    }
    expect(weapons).toBeGreaterThanOrEqual(8);
    expect(soldiers).toBeGreaterThanOrEqual(8);
  });

  it('do not make the weapon the better choice at every first weapon gate', () => {
    const soldiersFirst = played.filter(({ level, check }) => {
      const [weapon, more] = bestOfBoth(level, check, trackGatePairs(level.track).findIndex((p) => !isGliding(p) && [p.left.op, p.right.op].includes('weapon')));
      return weapon < 0.95 * more;
    });
    expect(soldiersFirst.length).toBeGreaterThanOrEqual(6);
  });

  it('are clearly harder without the tank', () => {
    const tanks = played.filter(({ level }) => level.track.sections.some((s) => s.crates?.some((c) => c.content.kind === 'tank')));
    expect(tanks.length).toBeGreaterThanOrEqual(7);
    for (const { number, level, check: withTank } of tanks) {
      const { sides } = checkLevel(level).best!;
      const without = check(withoutTanks(level), upgrades);
      expect(winChance(without, sides), `level ${number}`).toBeLessThan(0.8 * winChance(withTank, sides));
    }
  });
});
