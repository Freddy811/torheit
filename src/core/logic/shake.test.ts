import { describe, expect, it } from 'vitest';
import { SHAKE_PAUSE, SHAKE_TIME, createShake, resetShake, startShake, stepShake } from './shake.ts';

const DT = 1 / 60;

describe('shake (#42)', () => {
  it('swings within its strength and is still after its time', () => {
    const shake = createShake();
    startShake(shake, 0.6);
    let most = 0;
    for (let t = 0; t < SHAKE_TIME - DT; t += DT) {
      stepShake(shake, DT);
      most = Math.max(most, Math.abs(shake.x), Math.abs(shake.y));
    }
    expect(most).toBeGreaterThan(0.3);
    expect(most).toBeLessThanOrEqual(0.6);
    stepShake(shake, 2 * DT);
    expect([shake.x, shake.y]).toEqual([0, 0]);
  });

  it('stays still most of the time, however often something hits', () => {
    const shake = createShake();
    let started = 0;
    let moving = 0;
    const frames = 600;
    for (let f = 0; f < frames; f++) {
      if (startShake(shake, 0.6)) started++;
      stepShake(shake, DT);
      if (shake.y !== 0) moving++;
    }
    expect(started).toBeLessThanOrEqual(Math.ceil((frames * DT) / SHAKE_PAUSE));
    expect(moving / frames).toBeLessThan(0.5);
  });

  it('lets only something stronger interrupt', () => {
    const shake = createShake();
    expect(startShake(shake, 0.6)).toBe(true);
    stepShake(shake, 0.1);
    expect(startShake(shake, 0.6)).toBe(false);
    expect(startShake(shake, 1)).toBe(true);
    expect(startShake(shake, 0.6)).toBe(false);
    stepShake(shake, SHAKE_PAUSE);
    expect(startShake(shake, 0.6)).toBe(true);
  });

  it('needs a hit, holds in a pause and can be reset', () => {
    const shake = createShake();
    expect(startShake(shake, 0)).toBe(false);
    startShake(shake, 1);
    stepShake(shake, DT);
    const before = { ...shake };
    stepShake(shake, 0);
    expect(shake).toEqual(before);
    resetShake(shake);
    stepShake(shake, DT);
    expect([shake.x, shake.y]).toEqual([0, 0]);
  });
});
