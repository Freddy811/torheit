import { describe, expect, it } from 'vitest';
import { OBSTACLE_DEFAULTS } from '../../../core/logic/obstacles.ts';
import { TYPE_SPEED, groupHalfLength } from '../../../core/logic/enemies.ts';
import { DEFAULT_BOSS } from './boss.ts';
import { LevelDataError, loadLevel, validateLevel, type LevelData, type ObstacleData, type SectionData } from './level-format.ts';
import { RUNNER_CONFIG } from './runner-config.ts';
import { finaleStart, trackCrates, trackEnemies, trackGatePairs, trackLength, trackObstacles } from './track.ts';

const section = (extra: Partial<SectionData> = {}): SectionData => ({
  gates: { left: { op: 'add', value: 10 }, right: { op: 'mul', value: 2 } },
  ...extra,
});

const valid = (extra: Partial<LevelData> = {}): LevelData => ({
  startArmy: 1,
  sections: [section(), section(), section()],
  finale: { boss: DEFAULT_BOSS },
  ...extra,
});

/** Validates `data` with one field changed (plain JSON, untyped). */
function problemsOf(data: unknown): string[] {
  return validateLevel(JSON.parse(JSON.stringify(data)));
}

describe('validateLevel', () => {
  it('accepts a minimal level and the documented example fields', () => {
    expect(validateLevel(valid())).toEqual([]);
    expect(
      validateLevel(
        valid({
          name: 'x',
          width: 8,
          sections: [
            section({
              length: 50,
              gates: { at: 10, left: { op: 'div', value: 2 }, right: { op: 'sub', value: 3 }, splitX: 1 },
              crates: [{ at: 0, x: -2, width: 2, hp: 30, content: { kind: 'weapon' } }],
              enemies: [{ at: 120, x: 1, count: 20, speed: 0, hp: 2 }],
            }),
            section(),
            section(),
            section(),
            section(),
            section(),
          ],
          finale: { length: 0, boss: { hp: 10, strikeInterval: 1, strike: { kind: 'fixed', amount: 3 } } },
        }),
      ),
    ).toEqual([]);
  });

  it('needs 3 to 8 sections', () => {
    expect(problemsOf(valid({ sections: [section(), section()] }))).toEqual(['a level needs 3 to 8 sections, got 2']);
    expect(problemsOf(valid({ sections: Array.from({ length: 9 }, () => section()) }))).toEqual([
      'a level needs 3 to 8 sections, got 9',
    ]);
  });

  it('needs gate values > 0, a known op and a gate pair in every section', () => {
    const sections = [
      section({ gates: { left: { op: 'add', value: 0 }, right: { op: 'pow' as 'add', value: 2.5 } } }),
      {} as SectionData,
      section(),
    ];
    expect(problemsOf(valid({ sections }))).toEqual([
      'sections[0].gates.left.value must be an integer ≥ 1, got 0',
      'sections[0].gates.right.op must be one of add, sub, mul, div, shoot, weapon, got "pow"',
      'sections[0].gates.right.value must be an integer ≥ 1, got 2.5',
      'sections[1].gates must be a gate pair (every section has one), got nothing',
    ]);
  });

  it('checks weapon gates: a known weapon and no number', () => {
    const gates = (left: object, right: object) => section({ gates: { left, right } as never });
    const sections = [
      gates({ op: 'weapon', weapon: 'machineGun' }, { op: 'weapon', weapon: 'rocket' }),
      gates({ op: 'weapon', weapon: 'bazooka' }, { op: 'weapon', weapon: 'rocket', value: 3 }),
      gates({ op: 'weapon' }, { op: 'add', value: 5 }),
    ];
    expect(problemsOf(valid({ sections }))).toEqual([
      'sections[1].gates.left.weapon must be one of pistol, mp, machineGun, rocket, got "bazooka"',
      'sections[1].gates.right.value must be left out (a weapon gate has no number), got 3',
      'sections[2].gates.left.weapon must be one of pistol, mp, machineGun, rocket, got nothing',
    ]);
  });

  it('loads weapon gates as they are', () => {
    const level = loadLevel(valid({ sections: [section({ gates: { left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'mul', value: 2 } } }), section(), section()] }));
    expect(level.track.sections[0]!.gatePair).toMatchObject({ left: { op: 'weapon', weapon: 'rocket' } });
  });

  it('checks shooting gates: negative start, positive maximum', () => {
    const gates = (left: object, right: object) => section({ gates: { left, right } as never });
    const sections = [
      gates({ op: 'shoot', value: -10, max: 25 }, { op: 'shoot', value: -30, max: 1 }),
      gates({ op: 'shoot', value: 0, max: 0 }, { op: 'shoot', value: -2.5 }),
      section(),
    ];
    expect(problemsOf(valid({ sections }))).toEqual([
      'sections[1].gates.left.value must be an integer < 0 (start value), got 0',
      'sections[1].gates.left.max must be an integer ≥ 1, got 0',
      'sections[1].gates.right.value must be an integer < 0 (start value), got -2.5',
      'sections[1].gates.right.max must be an integer ≥ 1, got nothing',
    ]);
  });

  it('keeps gates and crates inside their section and everything on the track', () => {
    const sections = [
      section({
        length: 40,
        gates: { at: 40, left: { op: 'add', value: 1 }, right: { op: 'add', value: 1 } },
        crates: [{ at: -1, x: 4, hp: 10, content: { kind: 'soldiers', amount: 5 } }],
        enemies: [{ at: -5, count: 0, speed: -1 }],
      }),
      section(),
      section(),
    ];
    expect(problemsOf(valid({ sections }))).toEqual([
      'sections[0].gates.at must be a number in (0, 40) (inside the section), got 40',
      'sections[0].crates[0].at must be a number in [0, 40) (inside the section), got -1',
      'sections[0].crates[0].x must be a number between -3.5 and 3.5, got 4',
      'sections[0].enemies[0].at must be a number ≥ 0, got -5',
      'sections[0].enemies[0].count must be an integer ≥ 1, got 0',
      'sections[0].enemies[0].speed must be a number ≥ 0, got -1',
    ]);
  });

  it('takes at most 2 crates with a tank in a level', () => {
    const problems = (tanks: number) => {
      const crates = Array.from({ length: tanks }, (_, i) => ({ at: i, hp: 5, content: { kind: 'tank' } }));
      return problemsOf(valid({ sections: [section({ crates } as never), section(), section()] }));
    };
    expect(problems(2)).toEqual([]);
    expect(problems(3)).toEqual(['a level has at most 2 crates with a tank, got 3']);
  });

  it('takes upgrades from the table, at most 2 of a kind in a level (#27)', () => {
    const problems = (...boosts: string[]) => {
      const crates = boosts.map((boost, i) => ({ at: i, hp: 5, content: { kind: 'boost', boost } }));
      return problemsOf(valid({ sections: [section({ crates } as never), section(), section()] }));
    };
    expect(problems('fireRate', 'damage', 'range', 'range', 'damage', 'fireRate')).toEqual([]);
    expect(problems('range', 'range', 'damage', 'range')).toEqual(['a level has at most 2 crates with range, got 3']);
    expect(problems('luck')).toEqual(['sections[0].crates[0].content.boost must be one of fireRate, damage, range, got "luck"']);
  });

  it('checks crate contents', () => {
    const crates = [
      { at: 1, hp: 0, content: { kind: 'weapon', weapon: 'rocket' } },
      { at: 1, hp: 5, content: { kind: 'soldiers', amount: -2 } },
      { at: 1, hp: 5, content: { kind: 'gold' } },
    ];
    expect(problemsOf(valid({ sections: [section({ crates } as never), section(), section()] }))).toEqual([
      'sections[0].crates[0].hp must be an integer ≥ 1, got 0',
      'sections[0].crates[0].content.weapon must be left out (the crate raises the weapon the army has), got "rocket"',
      'sections[0].crates[1].content.amount must be an integer ≥ 1, got -2',
      'sections[0].crates[2].content.kind must be "weapon", "soldiers", "tank" or "boost", got "gold"',
    ]);
  });

  it('checks start army and boss with the boss rules from boss.ts', () => {
    expect(problemsOf(valid({ startArmy: 0, finale: { boss: { ...DEFAULT_BOSS, hp: -5 } } }))).toEqual([
      'startArmy must be an integer ≥ 1, got 0',
      'finale.boss: boss hp must be positive and finite, got -5',
    ]);
    expect(problemsOf(valid({ finale: { boss: { hp: 5, strikeInterval: 1, strike: { kind: 'fraction', fraction: 2 } } } }))).toEqual([
      'finale.boss: strike fraction must be in [0, 1], got 2',
    ]);
    expect(problemsOf({ startArmy: 1, sections: [section(), section(), section()], finale: {} })).toEqual([
      'finale.boss must be a boss like { hp, strikeInterval, strike }, got nothing',
    ]);
  });

  it('reports wrong shapes instead of crashing', () => {
    expect(validateLevel(null)).toEqual(['level must be an object, got null']);
    expect(validateLevel({})).toEqual([
      'startArmy must be an integer ≥ 1, got nothing',
      'sections must be a list of sections, got nothing',
      'finale must be an object with the boss, got nothing',
    ]);
  });
});

describe('loadLevel', () => {
  it('builds the track with absolute positions and fills in the defaults', () => {
    const level = loadLevel(
      valid({
        sections: [
          section({ crates: [{ at: 45, hp: 30, content: { kind: 'weapon' } }] }),
          section({ length: 40, gates: { at: 10, left: { op: 'sub', value: 5 }, right: { op: 'div', value: 2 }, splitX: 1 } }),
          section({ enemies: [{ at: 100, x: -1, count: 30, speed: 2 }, { at: 5, count: 3, speed: 0, hp: 4, wake: 40 }] }),
        ],
      }),
      1,
    );
    expect(level.name).toBe('Level 2');
    expect(level.startArmy).toBe(1);
    expect(level.boss).toEqual(DEFAULT_BOSS);
    const { track } = level;
    expect(track.width).toBe(7);
    expect(track.sections.map((s) => s.length)).toEqual([60, 40, 60]);
    expect(finaleStart(track)).toBe(160);
    expect(trackLength(track)).toBe(180);
    expect(trackGatePairs(track)).toEqual([
      { distance: 30, left: { op: 'add', value: 10 }, right: { op: 'mul', value: 2 } },
      { distance: 70, left: { op: 'sub', value: 5 }, right: { op: 'div', value: 2 }, splitX: 1 },
      { distance: 130, left: { op: 'add', value: 10 }, right: { op: 'mul', value: 2 } },
    ]);
    expect(trackCrates(track)).toEqual([
      { z: 45, x: 0, width: 1.6, hp: 30, content: { kind: 'weapon' } },
    ]);
    expect(trackEnemies(track)).toEqual([
      { z: 200, x: -1, count: 30, speed: 2 },
      { z: 105, x: 0, count: 3, speed: 0, hp: 4, wake: 40 },
    ]);
  });

  it('loads shooting gates with start value and maximum', () => {
    const gates = { left: { op: 'shoot', value: -10, max: 25 }, right: { op: 'mul', value: 2 } } as const;
    const level = loadLevel(valid({ sections: [section({ gates }), section(), section()] }));
    expect(trackGatePairs(level.track)[0]).toEqual({ distance: 30, ...gates });
  });

  it('loads JSON the same as TypeScript objects', () => {
    const data = valid({ name: 'From JSON', width: 6, finale: { length: 30, boss: DEFAULT_BOSS } });
    const level = loadLevel(JSON.parse(JSON.stringify(data)) as LevelData);
    expect(level).toEqual(loadLevel(data));
    expect(level.name).toBe('From JSON');
    expect(level.track.finale.length).toBe(30);
  });

  it('throws one error listing every problem, named after the level', () => {
    const bad = valid({ name: 'Broken', startArmy: 0, sections: [section(), section()] });
    expect(() => loadLevel(bad)).toThrow(LevelDataError);
    try {
      loadLevel(bad);
    } catch (e) {
      const err = e as LevelDataError;
      expect(err.problems).toHaveLength(2);
      expect(err.message).toBe(
        'Broken is invalid:\n- startArmy must be an integer ≥ 1, got 0\n- a level needs 3 to 8 sections, got 2',
      );
    }
  });

  it('does not share objects with the level data', () => {
    const data = valid({ sections: [section({ crates: [{ at: 1, hp: 5, content: { kind: 'soldiers', amount: 2 } }] }), section(), section()] });
    const level = loadLevel(data);
    expect(trackCrates(level.track)[0]!.content).not.toBe(data.sections[0]!.crates![0]!.content);
    expect(level.boss).not.toBe(data.finale.boss);
  });
});

describe('obstacles (#31)', () => {
  // Sections of 60 with the gate at 30: from 11.5 behind the start to 6 before the finale, ending 12 before a gate.
  const withObstacles = (...lists: readonly (readonly ObstacleData[])[]): LevelData =>
    valid({ sections: [0, 1, 2].map((i) => section({ obstacles: lists[i] ?? [] })) });
  const problems = (...lists: readonly (readonly unknown[])[]) => validateLevel(withObstacles(...(lists as ObstacleData[][])));

  it('are placed on the track with the defaults of their kind', () => {
    const level = loadLevel(
      withObstacles([], [{ kind: 'saw', at: 10, x: 2.5 }, { kind: 'hammer', at: 40, x: 2.5, width: 1.5, depth: 3, period: 2, phase: 0.5 }]),
    );
    expect(trackObstacles(level.track)).toEqual([
      { kind: 'saw', z: 70, x: 2.5, phase: 0, ...OBSTACLE_DEFAULTS.saw },
      { kind: 'hammer', z: 100, x: 2.5, width: 1.5, depth: 3, travel: 0, period: 2, phase: 0.5 },
    ]);
  });

  it('every kind fits with its default size, on both sides', () => {
    for (const kind of ['saw', 'hammer', 'abyss', 'roller'] as const) {
      for (const x of [-2.5, 2.5]) expect(problems([], [{ kind, at: 45, x }])).toEqual([]);
    }
  });

  it('explains wrong data', () => {
    expect(
      problems([{ kind: 'lava', at: 60, x: 9, width: 0, period: -1, phase: 1 }, { kind: 'abyss', at: 30, x: 2.5, travel: 1 }, 5]),
    ).toEqual([
      'sections[0].obstacles[0].kind must be one of saw, hammer, abyss, roller, got "lava"',
      'sections[0].obstacles[0].at must be a number in [0, 60) (inside the section), got 60',
      'sections[0].obstacles[0].x must be a number between -3.5 and 3.5, got 9',
      'sections[0].obstacles[0].width must be a number > 0, got 0',
      'sections[0].obstacles[0].period must be a number > 0, got -1',
      'sections[0].obstacles[0].phase must be a number in [0, 1), got 1',
      'sections[0].obstacles[1].travel must be left out (only saw and roller move), got 1',
      'sections[0].obstacles[2] must be an object, got 5',
    ]);
  });

  it('must leave room for the widest army, movement included', () => {
    expect(problems([], [{ kind: 'abyss', at: 45, x: 0, width: 1 }])[0]).toMatch(/must leave 4.92 free on one side/);
    expect(problems([], [{ kind: 'saw', at: 45, x: 2.5, width: 1, travel: 0.5 }])).toEqual([]);
    expect(problems([], [{ kind: 'saw', at: 45, x: 2.2, travel: 0.7 }])[0]).toMatch(/must leave/);
    expect(problems([], [{ kind: 'abyss', at: 45, x: 3 }])[0]).toMatch(/must stay on the track/);
  });

  it('must leave time to change sides', () => {
    const left = { kind: 'abyss', x: -2.5 } as const;
    const right = { kind: 'abyss', x: 2.5 } as const;
    expect(problems([], [{ ...left, at: 35 }, { ...right, at: 50 }])[0]).toMatch(/obstacles\[1\] must be at least .* behind sections\[1\]\.obstacles\[0\]/);
    expect(problems([], [{ ...left, at: 35 }, { ...left, at: 50 }])).toEqual([]);
    expect(problems([], [{ ...left, at: 15 }, { ...right, at: 40 }])).toEqual([]);
    expect(problems([], [{ ...left, at: 50 }], [{ ...right, at: 5 }])[0]).toMatch(/sections\[2\]/); // across sections
  });

  it('must end 12 before the next gate, movement included, so both gates can be reached without a loss (#135)', () => {
    const at = (kind: string, at: number) => problems([], [{ kind, at, x: 2.5 }]);
    // Half the depth, for the roller its way as well.
    for (const [kind, end] of [['saw', 0.15], ['hammer', 0.9], ['abyss', 2], ['roller', 2.5]] as const) {
      expect(at(kind, 18 - end), kind).toEqual([]);
      expect(at(kind, 19 - end), kind).toEqual(['sections[1].obstacles[0] must end at least 12 before the next gate, got 11']);
    }
    // Under the gate line itself, before a gate in the next section, and behind the last one.
    expect(at('abyss', 30)[0]).toMatch(/before the next gate/);
    const early = section({ gates: { at: 5, left: { op: 'add', value: 1 }, right: { op: 'add', value: 1 } } });
    const saw = section({ obstacles: [{ kind: 'saw', at: 55, x: 2.5 }] });
    expect(validateLevel(valid({ sections: [section(), saw, early] }))[0]).toMatch(/before the next gate, got 9.85/);
    expect(problems([], [], [{ kind: 'saw', at: 45, x: 2.5 }])).toEqual([]);
  });

  it('must not reach the army at the start or in the boss fight', () => {
    expect(problems([{ kind: 'abyss', at: 5, x: 2.5 }])[0]).toMatch(/behind the start/);
    expect(problems([], [], [{ kind: 'abyss', at: 55, x: 2.5 }])[0]).toMatch(/before the finale/);
  });
});

describe('gliding gates (#25)', () => {
  const add = { op: 'add', value: 10 } as const;
  /** At `at` the army is there after `at / 10` seconds. */
  const level = (gates: object, extra: Partial<LevelData> = {}) => valid({ ...extra, sections: [section({ gates: gates as never }), section(), section()] });

  it('fills in the defaults: half the bridge wide, from edge to edge, 3 s for one way', () => {
    const { track } = loadLevel(level({ gate: add, phase: 0.75 }));
    expect(track.sections[0]!.gatePair).toEqual({ distance: 30, gate: add, x: 0, width: 3.5, amplitude: 1.75, period: 6, phase: 0.75 });
  });

  it('takes its own movement', () => {
    const { track } = loadLevel(level({ at: 25, gate: add, x: -1, width: 2, amplitude: 1, period: 4, phase: 0.5 }));
    expect(track.sections[0]!.gatePair).toEqual({ distance: 25, gate: add, x: -1, width: 2, amplitude: 1, period: 4, phase: 0.5 });
  });

  it('names wrong values', () => {
    const problems = problemsOf(level({ gate: { op: 'add', value: 0 }, left: add, period: 0, amplitude: -1, phase: 1 }));
    expect(problems).toEqual([
      'sections[0].gates.gate.value must be an integer ≥ 1, got 0',
      'sections[0].gates.left must be left out (a gliding gate stands alone), got {"op":"add","value":10}',
      'sections[0].gates.amplitude must be a number > 0, got -1',
      'sections[0].gates.period must be a number > 0, got 0',
      'sections[0].gates.phase must be a number in [0, 1), got 1',
    ]);
  });

  it('must stay on the track', () => {
    expect(problemsOf(level({ gate: add, phase: 0.75, amplitude: 2 }))).toEqual(['sections[0].gates must stay on the track, movement included']);
  });

  it('must leave every army the choice when it gets there', () => {
    // 3 s after the start it is where it was at the start plus half a period.
    expect(problemsOf(level({ gate: add, phase: 0 }))).toEqual([
      'sections[0].gates must leave room for the widest army to go past, but as the army gets there its middle is at 0',
    ]);
    expect(problemsOf(level({ gate: add, phase: 0.06 }))).toHaveLength(1);
    expect(problemsOf(level({ gate: add, phase: 0.08 }))).toEqual([]);
    expect(problemsOf(level({ gate: add, width: 1, phase: 0.25 }))).toEqual([
      'sections[0].gates must be in reach of the widest army, but as the army gets there its middle is at -3',
    ]);
  });
});

describe('enemy types and mixed groups (#45)', () => {
  const level = (...enemies: object[]) => valid({ sections: [section(), section({ enemies: enemies as never }), section()] });

  it('a type brings its speed, unless the data have one', () => {
    const { track } = loadLevel(level({ at: 10, count: 5, type: 'runner' }, { at: 20, count: 5, type: 'archer' }, { at: 30, count: 5, type: 'runner', speed: 33 }));
    expect(trackEnemies(track)).toEqual([
      { z: 70, x: 0, count: 5, speed: TYPE_SPEED.runner, type: 'runner' },
      { z: 80, x: 0, count: 5, speed: TYPE_SPEED.archer, type: 'archer' },
      { z: 90, x: 0, count: 5, speed: 33, type: 'runner' },
    ]);
  });

  it('puts the parts of a mixed group behind each other without a touch, and all set off at once', () => {
    const mix = [{ count: 30, speed: 4, hp: 5 }, { count: 80, type: 'archer' }, { count: 200, type: 'runner' }];
    const parts = trackEnemies(loadLevel(level({ at: 10, x: 1, wake: 50, mix })).track);
    expect(parts.map(({ count, hp, type, x }) => ({ count, hp, type, x }))).toEqual([
      { count: 30, hp: 5, type: undefined, x: 1 },
      { count: 80, hp: undefined, type: 'archer', x: 1 },
      { count: 200, hp: undefined, type: 'runner', x: 1 },
    ]);
    expect(parts[0]).toMatchObject({ z: 70, wake: 50 });
    const half = (i: number) => groupHalfLength(parts[i]!.count, RUNNER_CONFIG.spacing);
    for (const i of [1, 2]) expect(parts[i]!.z - half(i)).toBeGreaterThan(parts[i - 1]!.z + half(i - 1));
    for (const p of parts) expect(p.z - p.wake!).toBeCloseTo(20);
  });

  it('names wrong values', () => {
    expect(
      problemsOf(
        level(
          { at: 1, count: 5 },
          { at: 1, count: 5, type: 'knight', speed: 1 },
          { at: 1, count: 5, mix: [{ count: 0, type: 'archer' }, { count: 2, at: 3, speed: 1 }] },
          { at: 1, mix: [{ count: 1, type: 'archer' }] },
        ),
      ),
    ).toEqual([
      'sections[1].enemies[0].speed must be a number ≥ 0, got nothing',
      'sections[1].enemies[1].type must be one of runner, archer, got "knight"',
      'sections[1].enemies[2].count must be left out (every part of a mixed group has its own), got 5',
      'sections[1].enemies[2].mix[0].count must be an integer ≥ 1, got 0',
      'sections[1].enemies[2].mix[1].at must be left out (it belongs to the whole group), got 3',
      'sections[1].enemies[3].mix must be a list of at least 2 parts, got [{"count":1,"type":"archer"}]',
    ]);
  });
});
