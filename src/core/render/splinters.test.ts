import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONTENT_ORDER, EFFECT_ORDER, LABEL_ORDER } from './instances.ts';
import { SPLINTERS_BOUNCE, SPLINTERS_BURST, SPLINTER_POOL_SIZE, SPLINTER_TIME, Splinters } from './splinters.ts';

const DT = 1 / 60;
const LIGHT = new THREE.Color('#ff0000');
const DARK = new THREE.Color('#0000ff');

function places({ mesh }: Splinters): THREE.Vector3[] {
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });
}

describe('Splinters (#42)', () => {
  it('fly apart around the crate, stay above the bridge and are soon gone', () => {
    const splinters = new Splinters();
    expect(splinters.mesh.visible).toBe(false);
    splinters.burst(1, -20, 1.6, LIGHT, DARK, true);
    splinters.update(DT);
    expect(splinters.mesh.count).toBe(SPLINTERS_BURST);
    for (let t = 0; t < 0.3; t += DT) splinters.update(DT);
    const xs = places(splinters).map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(0.3);
    expect(Math.max(...xs)).toBeGreaterThan(1.7);
    for (let t = 0; t < SPLINTER_TIME; t += DT) {
      splinters.update(DT);
      for (const p of places(splinters)) if (p.x !== 0) expect(p.y).toBeGreaterThan(0);
    }
    expect(splinters.mesh.count).toBe(0);
    expect(splinters.mesh.visible).toBe(false);
  });

  it('are fewer when the army runs into the crate, and never more than the pool', () => {
    const splinters = new Splinters();
    splinters.burst(0, 0, 1.6, LIGHT, DARK, false);
    splinters.update(DT);
    expect(splinters.mesh.count).toBe(SPLINTERS_BOUNCE);
    for (let i = 0; i < 10; i++) splinters.burst(0, 0, 1.6, LIGHT, DARK, true);
    splinters.update(DT);
    expect(splinters.mesh.count).toBe(SPLINTER_POOL_SIZE);
    splinters.clear();
    splinters.update(DT);
    expect(splinters.mesh.visible).toBe(false);
  });

  it('have the colours of their crate', () => {
    const splinters = new Splinters();
    splinters.burst(0, 0, 1.6, LIGHT, DARK, true);
    const color = new THREE.Color();
    const seen = Array.from({ length: SPLINTERS_BURST }, (_, i) => {
      splinters.mesh.getColorAt(i, color);
      return color.getHexString();
    });
    expect(new Set(seen)).toEqual(new Set([LIGHT.getHexString(), DARK.getHexString()]));
  });

  it('are drawn before the content of the crate and the numbers, and hide neither', () => {
    const { mesh } = new Splinters();
    const material = mesh.material as THREE.Material;
    expect([material.transparent, material.depthWrite]).toEqual([false, false]);
    expect(mesh.renderOrder).toBe(EFFECT_ORDER);
    expect(EFFECT_ORDER).toBeLessThan(CONTENT_ORDER);
    expect(CONTENT_ORDER).toBeLessThan(LABEL_ORDER);
  });
});
