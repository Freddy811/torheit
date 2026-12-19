import { describe, expect, it } from 'vitest';
import { DEFAULT_BOSS } from './boss.ts';
import { LevelDataError, loadLevel, validateLevel, type LevelData, type SectionData } from './level-format.ts';
import { finaleStart, trackCrates, trackEnemies, trackGatePairs, trackLength } from './track.ts';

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
              crates: [{ at: 0, x: -2, width: 2, hp: 30, content: { kind: 'weapon', weapon: 'machineGun' } }],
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

  it('needs 3 to 6 sections', () => {
    expect(problemsOf(valid({ sections: [section(), section()] }))).toEqual(['a level needs 3 to 6 sections, got 2']);
    expect(problemsOf(valid({ sections: Array.from({ length: 7 }, () => section()) }))).toEqual([
      'a level needs 3 to 6 sections, got 7',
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
      'sections[0].gates.right.op must be one of add, sub, mul, div, shoot, got "pow"',
      'sections[0].gates.right.value must be an integer ≥ 1, got 2.5',
      'sections[1].gates must be a gate pair (every section has one), got nothing',
    ]);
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

  it('checks crate contents', () => {
    const crates = [
      { at: 1, hp: 0, content: { kind: 'weapon', weapon: 'laser' } },
      { at: 1, hp: 5, content: { kind: 'soldiers', amount: -2 } },
      { at: 1, hp: 5, content: { kind: 'gold' } },
    ];
    expect(problemsOf(valid({ sections: [section({ crates } as never), section(), section()] }))).toEqual([
      'sections[0].crates[0].hp must be an integer ≥ 1, got 0',
      'sections[0].crates[0].content.weapon must be one of pistol, machineGun, got "laser"',
      'sections[0].crates[1].content.amount must be an integer ≥ 1, got -2',
      'sections[0].crates[2].content.kind must be "weapon" or "soldiers", got "gold"',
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
          section({ crates: [{ at: 45, hp: 30, content: { kind: 'weapon', weapon: 'machineGun' } }] }),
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
      { z: 45, x: 0, width: 1.6, hp: 30, content: { kind: 'weapon', weapon: 'machineGun' } },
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
        'Broken is invalid:\n- startArmy must be an integer ≥ 1, got 0\n- a level needs 3 to 6 sections, got 2',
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
