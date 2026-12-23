import * as THREE from 'three';
import type { NumberLabels } from './number-label.ts';

/**
 * The short texts at the army's number: what a gate did (#41), an upgrade or
 * weapon the army got (#27, #164), soldiers lost. Gains rise above the number,
 * losses sink below it: up is good, down is bad, and a "−N" never gets between
 * the army's number and the boss's. If several come shortly after each other,
 * each pushes the older ones of its side further out, so none covers another.
 */

/** Colour of a text; the dark outline stays. Bright versions of the gates' blue and red. */
export const GAIN_COLOR = new THREE.Color('#8fe0ff');
export const LOSS_COLOR = new THREE.Color('#ff7468');
const PLAIN = new THREE.Color('#ffffff');

/** Seconds a "−N" and a gate's text stay up. */
export const LOSS_TIME = 1.1;
export const GATE_TIME = 1.1;
/** The same for two lines to read. */
export const TITLE_TIME = 1.6;
/** Texts per side; the oldest makes way for one more. */
export const MAX_TEXTS = 4;

/** Line heights at camera zoom 1. */
const GAIN_HEIGHT = 1.05;
const LOSS_HEIGHT = 0.85;
const TITLE_HEIGHT = 0.6;
const NAME_HEIGHT = 0.34;
/** Seconds a text takes to pop up and to shrink away. */
const POP = 0.14;
const SHRINK = 0.16;
/** It overshoots by this share while it pops; the room for that is kept free. */
const OVERSHOOT = 0.15;
/** A text drifts outwards this far per second. */
const DRIFT = 0.45;
/** From the middle of the army's number to the first text. */
const NUMBER_ROOM = 0.48;
/** Wider ones get smaller: at the edge of the bridge there is no more room in the picture. */
const MAX_WIDTH = 2.8;
/** A sum that keeps growing waits at this age until it is done. */
const HOLD_AGE = POP + SHRINK;

interface Text {
  text: string;
  /** Second line, or ''. */
  name: string;
  color: THREE.Color;
  height: number;
  /** Seconds since it popped up; below 0: still to come. */
  age: number;
  time: number;
}

type Side = Text[];

const createSide = (): Side =>
  Array.from({ length: MAX_TEXTS }, () => ({ text: '', name: '', color: PLAIN, height: 1, age: Infinity, time: 0 }));

/** Size of a text at `age` as a share of its full size: 0 before and after its `time`. */
export function textSize(age: number, time: number): number {
  if (age <= 0 || age >= time) return 0;
  const s = Math.min(1, age / POP, (time - age) / SHRINK);
  return s * s * (3 - 2 * s);
}

/** Nothing is allocated per frame. Drawn with the shared number labels: no draw call of its own. */
export class ArmyTexts {
  /** Newest first. */
  private readonly gains = createSide();
  private readonly losses = createSide();

  /** Soldiers won: `text` pops up above the number, bigger with `scale`. */
  gain(text: string, scale = 1): void {
    add(this.gains, text, '', GAIN_COLOR, GAIN_HEIGHT * scale, GATE_TIME, 0);
  }

  /** Something new for the army: `text` (e.g. "+15 %" or a symbol) with its `name` below. */
  title(text: string, name: string): void {
    add(this.gains, text, name, PLAIN, TITLE_HEIGHT + NAME_HEIGHT, TITLE_TIME, 0);
  }

  /** Soldiers lost: `text` pops up below the number after `delay` seconds. */
  loss(text: string, delay = 0): void {
    add(this.losses, text, '', LOSS_COLOR, LOSS_HEIGHT, LOSS_TIME, -delay);
  }

  /** The loss last shown, `old`, has grown to `text`. If it is gone already, it comes back. */
  raiseLoss(old: string, text: string): void {
    for (const t of this.losses) {
      if (t.text !== old || t.age >= t.time) continue;
      t.text = text;
      t.age = Math.min(t.age, HOLD_AGE);
      return;
    }
    this.loss(text);
  }

  /** True until every "−N" has been read. */
  get showsLoss(): boolean {
    for (const t of this.losses) if (t.age < t.time) return true;
    return false;
  }

  update(dt: number): void {
    for (const t of this.gains) t.age += dt;
    for (const t of this.losses) t.age += dt;
  }

  /**
   * Adds the texts to `labels` for an army number whose middle is at (x, y, z),
   * scene coordinates. `gainY`: where the number would be without room for
   * tanks; the gains start there, so they stay clear of the tanks. `scale`: the
   * camera's zoom. `front`: see `NumberLabels.add`; the losses are in the crowd.
   */
  draw(labels: NumberLabels, x: number, y: number, gainY: number, z: number, scale: number, front: number): void {
    this.drawSide(labels, this.gains, 1, x, gainY, z, scale, 0);
    this.drawSide(labels, this.losses, -1, x, y, z, scale, front);
  }

  private drawSide(labels: NumberLabels, side: Side, dir: 1 | -1, x: number, y: number, z: number, scale: number, front: number): void {
    let edge = 0; // the outer edge of the newer texts
    for (const t of side) {
      const size = textSize(t.age, t.time);
      if (size === 0) continue;
      const room = t.height * (1 + OVERSHOOT) * size;
      const inner = Math.max(edge, t.age * DRIFT);
      edge = inner + room;
      const at = y + dir * (NUMBER_ROOM + inner + room / 2) * scale;
      const pop = 1 + OVERSHOOT * Math.max(0, 1 - Math.abs(t.age / POP - 1));
      const k = size * pop * scale;
      if (t.name === '') {
        labels.add(t.text, x, at, z, t.height * k, 0, MAX_WIDTH * k, front, t.color);
      } else {
        labels.add(t.text, x, at + (NAME_HEIGHT / 2) * k, z, TITLE_HEIGHT * k, 0, Infinity, front, t.color);
        labels.add(t.name, x, at - (TITLE_HEIGHT / 2) * k, z, NAME_HEIGHT * k, 0, Infinity, front, t.color);
      }
    }
  }
}

function add(side: Side, text: string, name: string, color: THREE.Color, height: number, time: number, age: number): void {
  const t = side.pop()!;
  t.text = text;
  t.name = name;
  t.color = color;
  t.height = height;
  t.time = time;
  t.age = age;
  side.unshift(t);
}
