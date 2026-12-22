import { describe, expect, it } from 'vitest';
import { createArmy } from '../../../core/logic/army.ts';
import { createGateRun, updateGatePairs } from '../../../core/logic/gate-pairs.ts';
import {
  createTrackRun,
  finaleStart,
  lateralLimit,
  sectionIndexAt,
  sectionStart,
  shieldsAhead,
  steerArmy,
  trackCrates,
  trackEnemies,
  trackGatePairs,
  trackLength,
  trackObstacles,
  updateTrackRun,
  type Track,
  type TrackEvent,
} from './track.ts';

// Sections 0–20, 20–50, 50–60; finale 60–75.
const track: Track = {
  width: 8,
  sections: [
    { length: 20, gatePair: { distance: 10, left: { op: 'add', value: 5 }, right: { op: 'mul', value: 2 } } },
    {
      length: 30,
      gatePair: { distance: 30, left: { op: 'sub', value: 3 }, right: { op: 'add', value: 1 } },
      crates: [{ z: 40, x: 1, width: 2, hp: 50, content: { kind: 'soldiers', amount: 5 } }],
      enemies: [{ count: 8, z: 45, speed: 2 }],
      obstacles: [{ kind: 'abyss', z: 35, x: 3, width: 2, depth: 4, travel: 0, period: 1, phase: 0 }],
    },
    { length: 10 },
  ],
  finale: { length: 15 },
};

const types = (events: TrackEvent[]): string[] =>
  events.map((e) => (e.type === 'section' ? `section${e.index}` : e.type));

describe('track layout', () => {
  it('places sections back to back, then the finale', () => {
    expect([0, 1, 2].map((i) => sectionStart(track, i))).toEqual([0, 20, 50]);
    expect(finaleStart(track)).toBe(60);
    expect(trackLength(track)).toBe(75);
  });

  it('finds the section at a distance', () => {
    expect(sectionIndexAt(track, -1)).toBe(-1);
    expect(sectionIndexAt(track, 0)).toBe(0);
    expect(sectionIndexAt(track, 19.9)).toBe(0);
    expect(sectionIndexAt(track, 20)).toBe(1);
    expect(sectionIndexAt(track, 60)).toBe(3);
    expect(sectionIndexAt(track, 100)).toBe(3);
  });

  it('collects contents as the existing module types', () => {
    expect(trackGatePairs(track).map((p) => p.distance)).toEqual([10, 30]);
    expect(trackCrates(track)).toHaveLength(1);
    expect(trackEnemies(track)[0]!.count).toBe(8);
    expect(trackObstacles(track).map((o) => o.kind)).toEqual(['abyss']);
  });

  it('rejects broken tracks', () => {
    const army = createArmy(1);
    expect(() => createTrackRun({ ...track, width: 0 }, army, { speed: 1 })).toThrow(RangeError);
    expect(() => createTrackRun({ ...track, sections: [{ length: 0 }] }, army, { speed: 1 })).toThrow(RangeError);
    expect(() => createTrackRun(track, army, { speed: -1 })).toThrow(RangeError);
  });
});

describe('auto-run', () => {
  it('moves the army forward at the configured speed', () => {
    const run = createTrackRun(track, createArmy(10), { speed: 6 });
    updateTrackRun(run, 0.5);
    expect(run.army.distance).toBe(3);
    updateTrackRun(run, 1);
    expect(run.army.distance).toBe(9);
    expect(run.army.count).toBe(10);
  });

  it('speed is configurable', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 2 });
    updateTrackRun(run, 1);
    expect(run.army.distance).toBe(2);
  });

  it('does not move with dt 0 and rejects negative dt', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 6 });
    updateTrackRun(run, 0);
    expect(run.army.distance).toBe(0);
    expect(() => updateTrackRun(run, -0.1)).toThrow(RangeError);
  });

  it('stops at the end of the track', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 10 });
    updateTrackRun(run, 100);
    expect(run.army.distance).toBe(75);
    expect(run.finished).toBe(true);
    updateTrackRun(run, 1);
    expect(run.army.distance).toBe(75);
  });
});

describe('lateral limit', () => {
  it('clamps the army to the track width', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 1 });
    steerArmy(run, 10);
    expect(run.army.x).toBe(4);
    steerArmy(run, -10);
    expect(run.army.x).toBe(-4);
    steerArmy(run, 1.5);
    expect(run.army.x).toBe(1.5);
  });

  it('keeps a margin for the army body', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 1, margin: 1 });
    steerArmy(run, 10);
    expect(run.army.x).toBe(3);
    expect(lateralLimit(track, 10)).toBe(0);
  });

  it('clamps a start position and a position set directly', () => {
    const run = createTrackRun(track, createArmy(1, 0, -9), { speed: 1 });
    expect(run.army.x).toBe(-4);
    run.army.x = 7;
    updateTrackRun(run, 0.1);
    expect(run.army.x).toBe(4);
  });
});

describe('events', () => {
  it('reports each section once, in order, then the finale and the end', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 10 });
    const log: string[] = [];
    for (let i = 0; i < 100; i++) log.push(...types(updateTrackRun(run, 0.1)));
    expect(log).toEqual(['section0', 'section1', 'section2', 'finale', 'end']);
  });

  it('reports section 0 on the first update at the start line', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 10 });
    const events = updateTrackRun(run, 0);
    expect(types(events)).toEqual(['section0']);
    expect(events[0]).toMatchObject({ index: 0, section: track.sections[0] });
  });

  it('enters a section exactly at its start', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 1 });
    updateTrackRun(run, 19.5);
    expect(types(updateTrackRun(run, 0.5))).toEqual(['section1']);
  });

  it('reports everything crossed in one big step, in order', () => {
    const run = createTrackRun(track, createArmy(1), { speed: 1 });
    expect(types(updateTrackRun(run, 1000))).toEqual(['section0', 'section1', 'section2', 'finale', 'end']);
    expect(updateTrackRun(run, 1)).toEqual([]);
  });

  it('a track without finale length ends as the finale is entered', () => {
    const short: Track = { width: 4, sections: [{ length: 5 }], finale: { length: 0 } };
    const run = createTrackRun(short, createArmy(1), { speed: 1 });
    expect(types(updateTrackRun(run, 10))).toEqual(['section0', 'finale', 'end']);
  });

  it('feeds the gate pairs from the army position', () => {
    const run = createTrackRun(track, createArmy(4, 0, -2), { speed: 5 });
    const gates = createGateRun(run.army);
    const pairs = trackGatePairs(track);
    for (let i = 0; i < 20; i++) {
      const from = run.army.distance;
      updateTrackRun(run, 0.5);
      updateGatePairs(pairs, gates, from, run.army.distance, run.army.x);
    }
    // left gates: +5 at 10, −3 at 30
    expect(run.army.count).toBe(6);
    expect(gates.army).toBe(run.army); // one army, no copy
  });
});

describe('shieldsAhead (#164)', () => {
  const section = (weapons: boolean, ...hp: number[]) => ({
    length: 20,
    gatePair: weapons
      ? ({ distance: 5, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'weapon', weapon: 'laser' } } as const)
      : ({ distance: 5, left: { op: 'add', value: 5 }, right: { op: 'mul', value: 2 } } as const),
    enemies: hp.map((h) => ({ count: 8, z: 15, speed: 2, hp: h })),
  });
  const ahead = (...sections: ReturnType<typeof section>[]) => shieldsAhead({ width: 8, sections, finale: { length: 15 } });

  it('names the next thick shields behind a weapon gate, also some sections later', () => {
    expect(ahead(section(false, 1), section(true, 1, 140), section(false, 40))).toEqual([0, 140, 0]);
    expect(ahead(section(true, 1), section(false, 1), section(false, 40, 140))).toEqual([40, 0, 0]);
  });

  it('says nothing if only thin shields or none come next', () => {
    expect(ahead(section(true, 12), section(false, 140))).toEqual([0, 0]);
    expect(ahead(section(true, 1))).toEqual([0]);
  });
});
