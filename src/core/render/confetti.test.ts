import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFETTI_PER_BURST, CONFETTI_POOL_SIZE, CONFETTI_TIME, Confetti } from './confetti.ts';
import { LABEL_ORDER } from './instances.ts';

const DT = 1 / 60;

function pieces(confetti: Confetti): THREE.Vector3[] {
  const m = new THREE.Matrix4();
  return Array.from({ length: confetti.mesh.count }, (_, i) => {
    confetti.mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });
}

describe('Confetti (#41)', () => {
  it('shoots up from both posts, flies along with the army and is gone in time', () => {
    const confetti = new Confetti();
    expect(confetti.mesh.visible).toBe(false);
    confetti.burst(1, -20, 3, 6);
    confetti.update(DT);
    expect(confetti.mesh.visible).toBe(true);
    const start = pieces(confetti);
    expect(start).toHaveLength(CONFETTI_PER_BURST);
    expect(start.filter((p) => Math.abs(p.x + 0.5) < 0.2)).toHaveLength(CONFETTI_PER_BURST / 2);
    expect(start.filter((p) => Math.abs(p.x - 2.5) < 0.2)).toHaveLength(CONFETTI_PER_BURST / 2);
    for (let t = 0; t < 0.4; t += DT) confetti.update(DT);
    const mean = (ps: THREE.Vector3[], axis: 'y' | 'z') => ps.reduce((sum, p) => sum + p[axis], 0) / ps.length;
    expect(mean(pieces(confetti), 'y')).toBeGreaterThan(mean(start, 'y') + 1);
    expect(mean(pieces(confetti), 'z')).toBeLessThan(-21);
    for (let t = 0; t < CONFETTI_TIME; t += DT) confetti.update(DT);
    expect(confetti.mesh.count).toBe(0);
    expect(confetti.mesh.visible).toBe(false);
  });

  it('never needs more than its pool', () => {
    const confetti = new Confetti();
    for (let i = 0; i < 10; i++) {
      confetti.burst(0, 0, 3, 6, 3);
      confetti.update(DT);
      expect(confetti.mesh.count).toBeLessThanOrEqual(CONFETTI_POOL_SIZE);
    }
  });

  it('stands still while the game is paused', () => {
    const confetti = new Confetti();
    confetti.burst(0, 0, 3, 6);
    confetti.update(DT);
    const before = pieces(confetti);
    confetti.update(0);
    expect(pieces(confetti)).toEqual(before);
  });

  it('is drawn before the numbers and hides none of them', () => {
    const { mesh } = new Confetti();
    const material = mesh.material as THREE.Material;
    expect(mesh.renderOrder).toBeLessThan(LABEL_ORDER);
    expect([material.transparent, material.depthWrite]).toEqual([false, false]);
  });
});
