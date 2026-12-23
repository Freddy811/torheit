import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { stubCanvas } from './canvas-stub.ts';
import { ICONS, WEAPON_ICONS } from './weapon-icons.ts';
import { MAX_LABEL_SHARE, NumberLabels, fitHeight } from './number-label.ts';

const outlines = stubCanvas();

/** A camera with the game's lens and frame (stage.ts), at the origin, looking along −z. */
const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200);
const visibleWidth = (depth: number) => 2 * depth * Math.tan((25 * Math.PI) / 180) * (9 / 16);

/** Line height and width (world units) of a single label at `depth` after the fit. */
function shown(text: string, depth: number, height: number, digits?: number, maxWidth?: number): { height: number; width: number } {
  const labels = new NumberLabels();
  labels.begin();
  labels.add(text, 0, 0, -depth, height, digits, maxWidth);
  labels.end(camera);
  const rect = labels.mesh.geometry.getAttribute('glyphRect');
  const size = labels.mesh.geometry.getAttribute('labelHeight').getX(0);
  const last = labels.mesh.geometry.instanceCount - 1;
  return { height: size, width: (rect.getX(last) + rect.getZ(last) - rect.getX(0)) * size };
}

describe('number labels fit the picture', () => {
  it('keeps the height where there is room', () => {
    expect(fitHeight(2, 3, 100)).toBe(2);
    expect(shown('1234', 40, 1).height).toBe(1);
  });

  it('never gets wider than its share of the picture, at any depth and length', () => {
    for (const text of ['7', '1000', '−4321', '99999', '123456', '1234567']) {
      for (const depth of [2, 8, 15, 30]) {
        const { width } = shown(text, depth, 5);
        expect(width, `${text} at ${depth}`).toBeGreaterThan(0);
        expect(width, `${text} at ${depth}`).toBeLessThanOrEqual(visibleWidth(depth) * MAX_LABEL_SHARE + 1e-5);
      }
    }
  });

  it('vanishes instead of blowing up behind the camera', () => {
    expect(shown('1234', -3, 1).height).toBe(0);
  });

  it('does not jump when a number that counts down loses a digit', () => {
    const before = shown('10000', 15, 5, 5).height;
    for (const text of ['9999', '1111', '999', '8', '1']) expect(shown(text, 15, 5, 5).height).toBe(before);
    // Without the hint the number would jump.
    expect(shown('9999', 15, 5).height).toBeGreaterThan(before);
  });

  it('fits into a given width and keeps its size while it counts', () => {
    const { height, width } = shown('+400', 40, 1.5, 4, 3);
    expect(width).toBeLessThanOrEqual(3 + 1e-5);
    for (const text of ['−400', '−9', '0', '+12']) expect(shown(text, 40, 1.5, 4, 3).height).toBe(height);
    expect(shown('+9', 40, 1.5, 2, 3).height).toBe(1.5);
  });

  it('changes the depth only of labels that ask for it', () => {
    const labels = new NumberLabels();
    for (const fronts of [[0.2, 0], [0, 0.2]]) {
      labels.begin();
      for (const front of fronts) labels.add('7', 0, 0, -20, 1, 0, Infinity, front);
      labels.add('7', 0, 0, -20, 1);
      labels.end(camera);
      const attr = labels.mesh.geometry.getAttribute('labelFront');
      expect([0, 1, 2].map((i) => attr.getX(i))).toEqual([...fronts, 0].map(Math.fround));
    }
  });

  it('tints only labels that ask for it (#41)', () => {
    const labels = new NumberLabels();
    labels.begin();
    labels.add('7', 0, 0, -20, 1, 0, Infinity, 0, new THREE.Color(0.25, 0.5, 0.75));
    labels.add('7', 0, 0, -20, 1);
    labels.end(camera);
    const attr = labels.mesh.geometry.getAttribute('labelTint');
    expect([0, 1].map((i) => [attr.getX(i), attr.getY(i), attr.getZ(i)])).toEqual([[0.25, 0.5, 0.75], [1, 1, 1]]);
  });

  it('draws every symbol twice as wide as high (#28)', () => {
    for (const icon of Object.values(ICONS)) {
      const { height, width } = shown(icon, 40, 1);
      expect(width).toBeCloseTo(2 * height);
    }
    expect(shown(WEAPON_ICONS.rocket, 40, 3, 0, 2).width).toBeCloseTo(2);
  });

  it('fits every label on its own', () => {
    const labels = new NumberLabels();
    labels.begin();
    labels.add('12', 0, 0, -40, 1);
    labels.add('123456', 0, 0, -10, 5);
    labels.add('3', 0, 0, -40, 1.5);
    labels.end(camera);
    const height = labels.mesh.geometry.getAttribute('labelHeight');
    expect(height.getX(1)).toBe(1);
    expect(height.getX(2)).toBeLessThan(2);
    expect(height.getX(7)).toBe(height.getX(2));
    expect(height.getX(8)).toBe(1.5);
  });
});

describe('glyph atlas', () => {
  it('outlines every letter like the digits, whatever is drawn before it (#145)', () => {
    new NumberLabels(); // builds the atlas
    const digit = outlines.get('0')!;
    expect(digit.width).toBeGreaterThan(0);
    for (const ch of '123456789+−×ABCDEFGHIJKLMNOPQRSTUVWXYZ') expect(outlines.get(ch), ch).toEqual(digit);
    expect(digit.color).not.toBe('#ffffff');
  });

  it('draws the division sign itself, no wider than the plus (#145)', () => {
    new NumberLabels();
    expect(outlines.has('÷')).toBe(false);
    expect(shown('÷', 40, 1).width).toBeLessThanOrEqual(shown('+', 40, 1).width);
  });
});
