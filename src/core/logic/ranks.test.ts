import { describe, expect, it } from 'vitest';
import { createRandom } from './random.ts';
import { closeGap, pickFront, refillGap } from './ranks.ts';

describe('pickFront', () => {
  it('picks mostly figures near the front, but not always the same', () => {
    const z = Float32Array.from({ length: 100 }, (_, i) => (i * 37) % 100);
    const random = createRandom(1);
    const picked = Array.from({ length: 500 }, () => z[pickFront(z, 100, random)]!);
    const front = picked.filter((v) => v < 33).length;
    expect(front / picked.length).toBeGreaterThan(0.7);
    expect(new Set(picked).size).toBeGreaterThan(20);
  });

  it('only picks figures in use', () => {
    const random = createRandom(2);
    const z = Float32Array.of(5, 4, -100);
    for (let i = 0; i < 50; i++) expect(pickFront(z, 2, random)).toBeLessThan(2);
    expect(pickFront(z, 1, random)).toBe(0);
  });
});

describe('closeGap', () => {
  it('removes just the fallen one; nobody jumps', () => {
    for (let hole = 0; hole < 30; hole++) {
      const x = Float32Array.from({ length: 30 }, (_, i) => i % 5);
      const z = Float32Array.from({ length: 30 }, (_, i) => Math.floor(i / 5));
      const left = (n: number, skip = -1) =>
        Array.from({ length: n }, (_, i) => i).filter((i) => i !== skip).map((i) => `${x[i]}/${z[i]}`).sort();
      const expected = left(30, hole);
      closeGap(x, z, 30, hole);
      expect(left(29)).toEqual(expected);
    }
  });

  it('takes the tag of each figure along, and a new figure has none (#46)', () => {
    for (let hole = 0; hole < 30; hole++) {
      const x = Float32Array.from({ length: 30 }, (_, i) => i % 5);
      const z = Float32Array.from({ length: 30 }, (_, i) => Math.floor(i / 5));
      const tags = Float32Array.from({ length: 30 }, (_, i) => i + 1);
      const tagOf = (i: number) => z[i]! * 5 + x[i]! + 1;
      closeGap(x, z, 30, hole, -1, tags);
      for (let i = 0; i < 29; i++) expect(tags[i]).toBe(tagOf(i));
      refillGap(x, z, 29, hole % 29, 2, 20, tags);
      for (let i = 0; i < 29; i++) expect(tags[i]).toBe(z[i] === 20 ? 0 : tagOf(i));
    }
  });

  it('tells where a figure went', () => {
    for (let hole = 0; hole < 30; hole++) {
      for (let follow = 0; follow < 30; follow++) {
        const x = Float32Array.from({ length: 30 }, (_, i) => i % 5);
        const z = Float32Array.from({ length: 30 }, (_, i) => Math.floor(i / 5));
        const before = [x[follow], z[follow]];
        const now = closeGap(x, z, 30, hole, follow);
        if (follow === hole) expect(now).toBe(-1);
        else {
          expect(now).toBeLessThan(29);
          expect([x[now], z[now]]).toEqual(before);
        }
      }
    }
    expect(closeGap(new Float32Array(3), new Float32Array(3), 3, 0)).toBe(-1);
  });

  it('lets several figures move up a little instead of one all the way', () => {
    // A single file, the last one 9 behind the gap.
    const x = new Float32Array(10);
    const z = Float32Array.from({ length: 10 }, (_, i) => i);
    const place = z.slice();
    closeGap(x, z, 10, 0);
    const ways = Array.from({ length: 9 }, (_, i) => Math.abs(z[i]! - place[i]!));
    expect(Math.max(...ways)).toBeLessThanOrEqual(4);
    expect(ways.filter((w) => w > 0).length).toBeGreaterThan(2);
  });
});

describe('refillGap', () => {
  it('replaces just the fallen one by the new one; nobody jumps', () => {
    for (let hole = 0; hole < 30; hole++) {
      const x = Float32Array.from({ length: 30 }, (_, i) => i % 5);
      const z = Float32Array.from({ length: 30 }, (_, i) => Math.floor(i / 5));
      const all = () => Array.from(x, (v, i) => `${v}/${z[i]}`);
      const expected = all().filter((_, i) => i !== hole).concat('2/9').sort();
      refillGap(x, z, 30, hole, 2, 9);
      expect(all().sort()).toEqual(expected);
    }
  });

  it('lets those in between move up, so the new one only takes a place at the rear', () => {
    const x = new Float32Array(10);
    const z = Float32Array.from({ length: 10 }, (_, i) => i);
    const place = z.slice();
    refillGap(x, z, 10, 0, 0, 12);
    const ways = Array.from(z, (v, i) => Math.abs(v - place[i]!));
    expect(Math.max(...ways)).toBeLessThanOrEqual(4);
    expect(ways.filter((w) => w > 0).length).toBeGreaterThan(4);
    expect(z.indexOf(12)).toBeGreaterThanOrEqual(8);
  });
});
