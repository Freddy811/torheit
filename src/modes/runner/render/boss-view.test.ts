import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { NumberLabels } from '../../../core/render/number-label.ts';
import { DEFAULT_BOSS, type Boss } from '../logic/boss.ts';
import { BossView } from './boss-view.ts';

describe('BossView', () => {
  it('keeps the HP number in front of the boss in every pose of a strike (#170)', () => {
    const boss: Boss = { config: DEFAULT_BOSS, hp: 2_000_000, maxHp: 2_000_000, z: 40, x: 0 };
    const add = vi.fn<NumberLabels['add']>();
    const view = new BossView(boss, { add } as unknown as NumberLabels, 6);
    view.update(1, 20, Infinity); // the number has popped up

    const box = new THREE.Box3();
    const check = (untilStrike: number, dt: number): void => {
      add.mockClear();
      view.hit(1, 0); // a landing shot makes the boss bigger
      view.update(dt, 20, untilStrike, 1.8);
      view.group.updateMatrixWorld(true);
      box.setFromObject(view.mesh, true);
      const [, , , z, , , , front = 0] = add.mock.calls[0]!;
      expect(z + front, `lean ${view.mesh.rotation.x}`).toBeGreaterThan(box.max.z);
    };
    for (let t = 0.6; t > 0; t -= 0.05) check(t, 0.05);
    view.strike(10, 20);
    for (let t = 0; t < 0.7; t += 0.02) check(Infinity, 0.02);
    expect(view.mesh.rotation.x).toBe(0);
  });
});
