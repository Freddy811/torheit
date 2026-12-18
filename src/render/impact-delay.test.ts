import { describe, expect, it } from 'vitest';
import { ImpactDelay } from './impact-delay.ts';

const DT = 1 / 60;

describe('ImpactDelay', () => {
  it('keeps reported damage pending until its delay has passed', () => {
    const d = new ImpactDelay();
    d.report(0, 30, 0.5);
    expect(d.pending(0)).toBe(30);
    expect(d.inFlight(0)).toBe(true);
    for (let f = 0; f < 29; f++) d.update(DT);
    expect(d.pending(0)).toBe(30);
    d.update(DT);
    expect(d.pending(0)).toBe(0);
    expect(d.inFlight(0)).toBe(false);
  });

  it('lets a number count down hit by hit: shown = logic + pending', () => {
    const d = new ImpactDelay();
    let logicHp = 60;
    const shown = () => logicHp + d.pending(0);
    // The logic deals 20 per frame; the shots need 3 frames to arrive.
    const values: number[] = [];
    for (let f = 0; f < 6; f++) {
      if (logicHp > 0) {
        logicHp -= 20;
        d.report(0, 20, 3 * DT);
      }
      d.update(DT);
      values.push(shown());
    }
    expect(values).toEqual([60, 60, 40, 20, 0, 0]);
    expect(logicHp).toBe(0);
  });

  it('keeps keys apart and reports every landing', () => {
    const d = new ImpactDelay();
    d.report(1, 5, 0.1);
    d.report(2, 7, 0.3);
    const landed: [number, number][] = [];
    for (let f = 0; f < 12; f++) d.update(DT, (k, a) => landed.push([k, a]));
    expect(landed).toEqual([[1, 5]]);
    expect(d.pending(2)).toBe(7);
  });

  it('drop() and clear() forget what is in flight', () => {
    const d = new ImpactDelay();
    d.report(0, 5, 1);
    d.report(1, 5, 1);
    d.drop(0);
    expect(d.inFlight(0)).toBe(false);
    expect(d.pending(1)).toBe(5);
    d.clear();
    expect(d.inFlight(1)).toBe(false);
  });

  it('never loses damage when full: folds it into an entry of the same key', () => {
    const d = new ImpactDelay(2);
    d.report(0, 1, 0.2);
    d.report(0, 1, 0.4);
    d.report(0, 3, 0.5);
    expect(d.pending(0)).toBe(5);
    d.report(9, 4, 0.5); // full and no entry for key 9: shown at once
    expect(d.pending(9)).toBe(0);
  });

  it('ignores zero amounts', () => {
    const d = new ImpactDelay();
    d.report(0, 0, 1);
    expect(d.inFlight(0)).toBe(false);
  });
});
