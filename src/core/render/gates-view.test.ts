import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createGateRun, updateGatePairs, type GatePair } from '../logic/gate-pairs.ts';
import { hitShootingGate, isGoodGate } from '../logic/gates.ts';
import { GatesView } from './gates-view.ts';
import type { NumberLabels } from './number-label.ts';

const DT = 1 / 60;
const PAIR: GatePair = { distance: 20, left: { op: 'shoot', value: -3, max: 4 }, right: { op: 'add', value: 5 } };

function setup() {
  const run = createGateRun({ count: 10 }, [PAIR]);
  let texts: string[] = [];
  let sizes: number[] = [];
  const labels = {
    add: (text: string, _x: number, _y: number, _z: number, height: number) => {
      texts.push(text);
      sizes.push(height);
    },
  } as unknown as NumberLabels;
  const view = new GatesView([PAIR], run.shooting, 7, labels);
  const [panels, frames] = view.group.children as [THREE.InstancedMesh, THREE.InstancedMesh];
  let time = 0;
  const color = new THREE.Color();
  return {
    run,
    view,
    /** One frame, with `shots` counted by the logic now that land after `delay` seconds. */
    frame(shots = 0, delay = DT / 2, army = 0) {
      time += DT;
      if (shots > 0) {
        const gate = run.shooting[0]!;
        gate.gate = hitShootingGate(gate.gate, shots);
        view.hit(0, shots, delay);
      }
      texts = [];
      sizes = [];
      view.update(DT, army, time);
    },
    pass: () => view.handle(updateGatePairs([PAIR], run, 19.9, 20, -1), time),
    label: () => texts[0],
    size: () => sizes[0]!,
    /** Blue or red, also while it glows from a hit. */
    panel: () => {
      panels.getColorAt(0, color);
      return color.b > color.r ? 'blue' : 'red';
    },
    brightness: () => {
      panels.getColorAt(0, color);
      return color.r + color.g + color.b;
    },
    /** Colour of the left gate's beam (after the three posts). */
    beam: () => {
      frames.getColorAt(3, color);
      return color.getHexString();
    },
  };
}

describe('GatesView: shooting gates', () => {
  it('counts up and turns blue exactly when the shown value is above 0', () => {
    const s = setup();
    s.frame();
    const seen = [`${s.label()} ${s.panel()}`];
    for (let i = 0; i < 5; i++) {
      s.frame(1);
      seen.push(`${s.label()} ${s.panel()}`);
    }
    expect(seen).toEqual(['−3 red', '−2 red', '−1 red', '0 red', '+1 blue', '+2 blue']);
  });

  it('counts a shot only once it lands', () => {
    const s = setup();
    s.frame(5, 10 * DT);
    for (let i = 0; i < 8; i++) {
      s.frame();
      expect(s.label()).toBe('−3');
      expect(s.panel()).toBe('red');
    }
    s.frame();
    s.frame();
    expect(s.label()).toBe('+2');
    expect(s.panel()).toBe('blue');
  });

  it('lights up and makes the number jump on a hit, then calms down', () => {
    const s = setup();
    s.frame();
    const [size, brightness] = [s.size(), s.brightness()];
    s.frame(1);
    expect(s.size()).toBeGreaterThan(size);
    expect(s.brightness()).toBeGreaterThan(brightness);
    for (let i = 0; i < 30; i++) s.frame();
    expect(s.size()).toBeCloseTo(size);
    expect(s.brightness()).toBeCloseTo(brightness);
  });

  it('marks the maximum once the last shot has landed', () => {
    const s = setup();
    s.frame(6);
    const open = s.beam();
    s.frame(1, 3 * DT);
    expect(s.label()).toBe('+3');
    expect(s.beam()).toBe(open);
    for (let i = 0; i < 4; i++) s.frame();
    expect(s.label()).toBe('+4');
    expect(s.beam()).not.toBe(open);
  });

  it('shows the value that counted from the moment the army passes, also with shots in flight', () => {
    const s = setup();
    s.frame(5, 1, 19.9);
    expect(s.label()).toBe('−3');
    s.pass();
    expect(s.run.army.count).toBe(12);
    s.frame(0, 0, 20);
    expect(s.label()).toBe('+2');
    expect(s.panel()).toBe('blue');
    expect(isGoodGate(s.view.shownGate(0, 'left'))).toBe(true);
  });

  it('leaves other gates as they are', () => {
    const s = setup();
    s.frame(4);
    expect(s.view.shownGate(0, 'right')).toEqual(PAIR.right);
  });
});
