import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createGateRun, glideX, updateGatePairs, type GatePair, type GlidingGate } from '../logic/gate-pairs.ts';
import { hitShootingGate, isGoodGate } from '../logic/gates.ts';
import { stubCanvas } from './canvas-stub.ts';
import { GatesView, barShare, gateColor } from './gates-view.ts';
import { CROSSHAIR, GLIDE_ARROWS, GLIDE_CROSSHAIR, NumberLabels, SHIELD } from './number-label.ts';
import { WEAPON_ICONS } from './weapon-icons.ts';

stubCanvas();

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
    /** The left gate's bar, from left to right. */
    bar: () => boxes(frames).filter((b) => b.depth < 0.3 && b.x1 <= 0 && b.x1 - b.x0 > 0.22),
    /** The marks on the bars: they stand out at the front. */
    marks: () => boxes(frames).filter((b) => b.depth > 0.3),
  };
}

interface Box {
  x0: number;
  x1: number;
  top: number;
  depth: number;
  color: string;
}

function boxes(frames: THREE.InstancedMesh): Box[] {
  const matrix = new THREE.Matrix4();
  const [pos, size] = [new THREE.Vector3(), new THREE.Vector3()];
  const color = new THREE.Color();
  return Array.from({ length: frames.count }, (_, i) => {
    frames.getMatrixAt(i, matrix);
    matrix.decompose(pos, new THREE.Quaternion(), size);
    frames.getColorAt(i, color);
    return { x0: pos.x - size.x / 2, x1: pos.x + size.x / 2, top: pos.y + size.y, depth: size.z, color: color.getHexString() };
  });
}

/** Everything drawn for `pairs` right at the start. */
function draw(pairs: readonly GatePair[]) {
  const added: { text: string; x: number; y: number; width: number }[] = [];
  const labels = {
    add: (text: string, x: number, y: number, _z: number, _h: number, _d = 0, width = Infinity) => added.push({ text, x, y, width }),
  } as unknown as NumberLabels;
  const view = new GatesView(pairs, createGateRun({ count: 10 }, pairs).shooting, 7, labels);
  view.update(DT, 0, DT);
  const [panels, frames] = view.group.children as [THREE.InstancedMesh, THREE.InstancedMesh];
  return { view, panels, frames, boxes: boxes(frames), added };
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
    expect(s.bar()).toHaveLength(2);
    s.frame(1, 3 * DT);
    expect(s.label()).toBe('+3');
    expect(s.bar()).toHaveLength(2);
    expect(s.marks()).toHaveLength(1);
    for (let i = 0; i < 4; i++) s.frame();
    expect(s.label()).toBe('+4');
    expect(s.bar().map((b) => b.color)).toEqual(['ffc21a']);
    expect(s.marks()).toHaveLength(0);
  });

  it('fills the bar with the shown value, not with shots in flight', () => {
    const s = setup();
    s.frame();
    const [x0, x1] = [s.bar()[0]!.x0, s.bar().at(-1)!.x1];
    const filled = () => (s.bar()[0]!.x1 - x0) / (x1 - x0);
    s.frame(2);
    expect(filled()).toBeCloseTo(2 / 7);
    s.frame(3, 5 * DT);
    expect(filled()).toBeCloseTo(2 / 7);
    for (let i = 0; i < 6; i++) s.frame();
    expect(filled()).toBeCloseTo(5 / 7);
  });

  it('reaches the mark exactly when the gate turns blue', () => {
    const s = setup();
    s.frame();
    const mark = (s.marks()[0]!.x0 + s.marks()[0]!.x1) / 2;
    s.frame(3);
    expect([s.label(), s.panel()]).toEqual(['0', 'red']);
    expect(s.bar()[0]!.x1).toBeLessThan(mark);
    s.frame(1);
    expect([s.label(), s.panel()]).toEqual(['+1', 'blue']);
    expect(s.bar()[0]!.x1).toBeCloseTo(mark);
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

describe('GatesView: telling gates apart', () => {
  const shoot = { op: 'shoot', value: -30, max: 40 } as const;
  const add = { op: 'add', value: 6800 } as const;
  const YELLOW = 'ffd60a';
  const WHITE = 'ffffff';

  /** Colours of the posts at `x` ± `reach`, without doubles. */
  const posts = (pair: GatePair, x: number, reach = 0.12): string[] => [
    ...new Set(
      draw([pair])
        .boxes.filter((b) => b.x0 >= x - reach && b.x1 <= x + reach && b.depth < 0.3)
        .map((b) => b.color),
    ),
  ];

  it('has a crosshair above the number of every shooting gate, and only there', () => {
    const crosshairs = (left: GatePair['left'], right: GatePair['right']) =>
      draw([{ distance: 20, left, right }]).added.filter((l) => l.text === CROSSHAIR).map((l) => Math.sign(l.x));
    expect(crosshairs(shoot, add)).toEqual([-1]);
    expect(crosshairs(add, shoot)).toEqual([1]);
    expect(crosshairs(shoot, shoot)).toEqual([-1, 1]);
    expect(crosshairs(add, add)).toEqual([]);
  });

  it('gives shooting gates striped posts and others white ones; a mixed pair shares the middle', () => {
    const mixed: GatePair = { distance: 20, left: shoot, right: add };
    expect(posts(mixed, -3.5)).toEqual([YELLOW, '14161c']);
    expect(posts(mixed, 3.5)).toEqual([WHITE]);
    expect(posts(mixed, -0.055, 0.06)).toEqual([YELLOW, '14161c']);
    expect(posts(mixed, 0.055, 0.06)).toEqual([WHITE]);
    expect(posts({ ...mixed, right: shoot }, 0)).toEqual([YELLOW, '14161c']);
    expect(posts({ ...mixed, left: add }, 0)).toEqual([WHITE]);
  });

  it('has no mark on a gate that never turns blue', () => {
    const { boxes } = draw([{ distance: 20, left: { op: 'shoot', value: -30, max: 0 }, right: add }]);
    expect(boxes.filter((b) => b.depth > 0.3)).toHaveLength(0);
  });

  it('has room for every box with all pairs in sight', () => {
    const { frames } = draw([
      { distance: 20, left: shoot, right: add },
      { distance: 30, left: add, right: shoot },
      { distance: 40, left: shoot, right: shoot },
    ]);
    expect(frames.count).toBeLessThanOrEqual(frames.instanceMatrix.count);
  });

  it('keeps every number inside its gate', () => {
    const gateWidth = 3.5 - 0.22;
    for (const { text, width } of draw([{ distance: 20, left: add, right: { op: 'sub', value: 9999 } }]).added) {
      const labels = new NumberLabels();
      labels.begin();
      labels.add(text, 0, 0, -20, 1.5, 0, width);
      labels.end(new THREE.PerspectiveCamera(60, 9 / 16));
      const rect = labels.mesh.geometry.getAttribute('glyphRect');
      const height = labels.mesh.geometry.getAttribute('labelHeight').getX(0);
      const last = text.length - 1;
      const drawn = (rect.getX(last) + rect.getZ(last) - rect.getX(0)) * height;
      expect(drawn).toBeGreaterThan(0);
      expect(drawn).toBeLessThanOrEqual(gateWidth);
    }
  });

  it('keeps the number of a shooting gate inside, even while it jumps', () => {
    const widths: number[] = [];
    const labels = {
      add: (text: string, _x: number, _y: number, _z: number, _h: number, _d: number, width: number) => {
        if (text !== CROSSHAIR) widths.push(width);
      },
    } as unknown as NumberLabels;
    const pair: GatePair = { distance: 20, left: { op: 'shoot', value: -1800, max: 4000 }, right: add };
    const view = new GatesView([pair], createGateRun({ count: 10 }, [pair]).shooting, 7, labels);
    view.hit(0, 1, 0);
    view.update(DT, 0, DT);
    expect(widths[0]!).toBeGreaterThan(widths[1]!); // it jumps
    expect(widths[0]!).toBeLessThanOrEqual(3.5 - 0.22 + 1e-9);
  });
});

describe('GatesView: depth of the numbers (#132)', () => {
  it('puts numbers and crosshairs in front of every part of the gate, also while it sinks', () => {
    const run = createGateRun({ count: 10 }, [PAIR]);
    const fronts: [string, number][] = [];
    const labels = {
      add: (text: string, _x: number, _y: number, _z: number, _h: number, _d = 0, _w = Infinity, front = 0) => fronts.push([text, front]),
    } as unknown as NumberLabels;
    const view = new GatesView([PAIR], run.shooting, 7, labels);
    view.update(DT, 0, DT);
    expect(fronts.map(([text]) => text)).toContain(CROSSHAIR);
    const deepest = Math.max(...boxes(view.group.children[1] as THREE.InstancedMesh).map((b) => b.depth));
    view.handle(updateGatePairs([PAIR], run, 19.9, 20, -1), DT);
    view.update(DT, 20, 0.2);
    expect(fronts).toHaveLength(5); // two numbers and a crosshair, then the numbers of the sinking pair
    for (const [text, front] of fronts) expect(front, text).toBeGreaterThan(deepest / 2);
  });
});

describe('barShare', () => {
  it('runs from 0 at the start value to 1 at the maximum', () => {
    expect([-30, 5, 40].map((v) => barShare(v, -30, 40))).toEqual([0, 0.5, 1]);
    expect(barShare(5, 5, 5)).toBe(1);
  });
});

describe('weapon gate (#28)', () => {
  it('shows the symbol of its weapon above the name, both inside the gate', () => {
    const pair: GatePair = { distance: 20, left: { op: 'weapon', weapon: 'laser' }, right: { op: 'add', value: 5 } };
    const added = new Map<string, { y: number; maxWidth: number }>();
    const labels = {
      add: (text: string, _x: number, y: number, _z: number, _height: number, _digits: number, maxWidth: number) =>
        added.set(text, { y, maxWidth }),
    } as unknown as NumberLabels;
    new GatesView([pair], [], 7, labels).update(DT, 0, 0);
    const icon = added.get(WEAPON_ICONS.laser)!;
    const name = added.get('LASER')!;
    expect(icon.y).toBeGreaterThan(name.y);
    for (const label of [icon, name]) expect(label.maxWidth).toBeLessThan(3.5);
    expect(added.size).toBe(3);
  });
});

describe('shields above weapon gates (#164)', () => {
  it('stand above the pair with their HP, and only where some are coming', () => {
    const weapons = (distance: number): GatePair => ({ distance, left: { op: 'weapon', weapon: 'rocket' }, right: { op: 'weapon', weapon: 'laser' } });
    const signs: { text: string; x: number; y: number }[] = [];
    const labels = {
      add: (text: string, x: number, y: number) => text.startsWith(SHIELD) && signs.push({ text, x, y }),
    } as unknown as NumberLabels;
    const carried = { weapon: 'pistol', stage: 1 } as const;
    new GatesView([weapons(20), weapons(50)], [], 7, labels, carried, [0, 140]).update(DT, 0, 0);
    expect(signs).toHaveLength(1);
    expect(signs[0]).toMatchObject({ text: `${SHIELD}140`, x: 0 });
    expect(signs[0]!.y).toBeGreaterThan(2.6);
  });
});

describe('gateColor (#26)', () => {
  it('gives weapon gates a colour of their own, neither blue nor red', () => {
    const weapon = gateColor({ op: 'weapon', weapon: 'laser' });
    const good = gateColor({ op: 'add', value: 1 });
    const bad = gateColor({ op: 'sub', value: 1 });
    expect(weapon.equals(good)).toBe(false);
    expect(weapon.equals(bad)).toBe(false);
    expect(gateColor({ op: 'weapon', weapon: 'rocket' }).equals(weapon)).toBe(true);
  });
});

describe('GatesView: gliding gates (#25)', () => {
  const row = (extra: Partial<GlidingGate> = {}): GlidingGate => ({
    distance: 20, gate: { op: 'mul', value: 3 }, x: 0, width: 3.5, amplitude: 1.75, period: 6, phase: 0, ...extra, // prettier-ignore
  });
  const added: { text: string; x: number }[] = [];
  const labels = { add: (text: string, x: number) => added.push({ text, x }) } as unknown as NumberLabels;
  function viewOf(gate: GlidingGate) {
    const run = createGateRun({ count: 10 }, [gate]);
    const view = new GatesView([gate], run.shooting, 7, labels);
    const [panels, frames] = view.group.children as [THREE.InstancedMesh, THREE.InstancedMesh];
    return {
      run,
      view,
      panels,
      frames,
      draw(levelTime: number, army = 0, time = levelTime) {
        added.length = 0;
        view.update(DT, army, time, levelTime);
        return { panel: boxes(panels)[0], boxes: boxes(frames), texts: added.map((l) => l.text) };
      },
    };
  }

  it('draws panel, posts and number exactly where the logic has the gate', () => {
    const { draw } = viewOf(row());
    for (const time of [0, 0.7, 1.5, 4.1]) {
      const x = glideX(row(), time);
      const { panel, boxes: frame } = draw(time);
      expect((panel!.x0 + panel!.x1) / 2).toBeCloseTo(x);
      const posts = frame.filter((b) => b.x1 - b.x0 < 0.3).map((b) => (b.x0 + b.x1) / 2);
      expect(posts).toEqual([expect.closeTo(x - 1.75), expect.closeTo(x + 1.75)]);
      for (const label of added) expect(label.x).toBeCloseTo(x);
    }
  });

  it('stands on a rail that spans its way and does not move', () => {
    const { draw } = viewOf(row({ x: 0.5, width: 2, amplitude: 1 }));
    for (const time of [0, 1.5]) {
      const rail = draw(time).boxes.filter((b) => b.depth > 0.4);
      expect(rail).toHaveLength(1);
      expect([rail[0]!.x0, rail[0]!.x1]).toEqual([expect.closeTo(-1.5), expect.closeTo(2.5)]);
    }
  });

  it('is marked with arrows, a shooting gate with the crosshair between them', () => {
    expect(viewOf(row()).draw(0).texts).toEqual(['×3', GLIDE_ARROWS]);
    expect(viewOf(row({ gate: { op: 'shoot', value: -5, max: 9 } })).draw(0).texts).toEqual(['−5', GLIDE_CROSSHAIR]);
  });

  it('sinks when the army goes through it, and stays when it goes past', () => {
    for (const [x, left] of [[1, 0], [-1, 1]] as const) {
      const { view, run, panels, draw } = viewOf(row());
      view.handle(updateGatePairs([row()], run, 19.9, 20, x, undefined, 1.5), 1.5);
      draw(2.5, 21);
      expect(panels.count).toBe(left);
    }
  });

  it('has room for every box', () => {
    const { frames, draw } = viewOf(row({ gate: { op: 'shoot', value: -5, max: 9 } }));
    draw(0);
    expect(frames.count).toBeLessThanOrEqual(frames.instanceMatrix.count);
  });
});
