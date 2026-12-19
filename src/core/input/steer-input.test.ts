import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SteerInput } from './steer-input.ts';

// 100 px wide element, 10 track units per width: 10 px = 1 unit.
const makeElement = () => Object.assign(new EventTarget(), { clientWidth: 100, setPointerCapture: vi.fn() });

let element: ReturnType<typeof makeElement>;
let win: EventTarget;
let input: SteerInput;

beforeEach(() => {
  win = new EventTarget();
  vi.stubGlobal('window', win);
  element = makeElement();
  input = new SteerInput(element as unknown as HTMLElement, { dragRange: 10, keySpeed: 4 });
});
afterEach(() => {
  input.dispose();
  vi.unstubAllGlobals();
});

function fire(target: EventTarget, type: string, props: object): Event {
  const e = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(e);
  return e;
}
const pointer = (type: string, clientX: number, pointerId = 1, button = 0) =>
  fire(element, `pointer${type}`, { clientX, pointerId, button });
const key = (type: 'keydown' | 'keyup', code: string, props: object = {}) => fire(win, type, { code, ...props });

describe('dragging', () => {
  it('is relative: touching down anywhere moves nothing', () => {
    pointer('down', 90);
    expect(input.consume(0.1)).toBe(0);
    pointer('move', 80);
    expect(input.consume(0.1)).toBeCloseTo(-1);
    pointer('up', 80);
    pointer('down', 10);
    expect(input.consume(0.1)).toBe(0);
  });

  it('ignores moves without a pressed pointer and drags with the right button', () => {
    pointer('move', 50);
    pointer('down', 50, 1, 2);
    pointer('move', 70);
    expect(input.consume(0.1)).toBe(0);
  });

  it('drops what was dragged before a consume, without a jump afterwards (pause)', () => {
    pointer('down', 50);
    pointer('move', 90);
    input.consume(0); // the paused game loop drains the input
    expect(input.consume(0.1)).toBe(0);
    pointer('move', 100);
    expect(input.consume(0.1)).toBeCloseTo(1);
  });

  it('lets the latest finger steer and hands back to the one still down', () => {
    pointer('down', 20, 1);
    pointer('down', 80, 2);
    pointer('move', 30, 1); // the older finger does not steer
    expect(input.consume(0.1)).toBe(0);
    pointer('move', 90, 2);
    expect(input.consume(0.1)).toBeCloseTo(1);
    pointer('up', 90, 2);
    expect(input.consume(0.1)).toBe(0);
    pointer('move', 40, 1);
    expect(input.consume(0.1)).toBeCloseTo(1);
  });

  it('ends on pointercancel', () => {
    pointer('down', 20);
    pointer('cancel', 20);
    pointer('move', 60);
    expect(input.consume(0.1)).toBe(0);
  });

  it('suppresses the browser’s own touch gestures', () => {
    expect(fire(element, 'touchstart', {}).defaultPrevented).toBe(true);
  });
});

describe('held', () => {
  it('is true while a finger rests or a key is down, until the last one lifts', () => {
    expect(input.held).toBe(false);
    pointer('down', 20, 1);
    pointer('down', 80, 2);
    input.consume(0.1);
    expect(input.held).toBe(true);
    pointer('up', 80, 2);
    expect(input.held).toBe(true);
    pointer('cancel', 20, 1);
    expect(input.held).toBe(false);
    key('keydown', 'KeyD');
    expect(input.held).toBe(true);
    key('keyup', 'KeyD');
    expect(input.held).toBe(false);
  });
});

describe('keys', () => {
  it.each([
    ['KeyA', -1],
    ['ArrowLeft', -1],
    ['KeyD', 1],
    ['ArrowRight', 1],
  ])('%s steers while held', (code, dir) => {
    key('keydown', code);
    expect(input.consume(0.5)).toBeCloseTo(dir * 2);
    expect(input.consume(0)).toBeCloseTo(0); // paused
    key('keyup', code);
    expect(input.consume(0.5)).toBe(0);
  });

  it('keeps steering while the second key for the same side is still down', () => {
    key('keydown', 'KeyA');
    key('keydown', 'ArrowLeft');
    expect(input.consume(0.5)).toBeCloseTo(-2); // not twice as fast
    key('keyup', 'ArrowLeft');
    expect(input.consume(0.5)).toBeCloseTo(-2);
  });

  it('counts a tap shorter than a frame, once', () => {
    key('keydown', 'KeyD');
    key('keyup', 'KeyD');
    expect(input.consume(0.1)).toBeCloseTo(0.4);
    expect(input.consume(0.1)).toBe(0);
  });

  it('left and right cancel out', () => {
    key('keydown', 'KeyA');
    key('keydown', 'KeyD');
    expect(input.consume(0.5)).toBe(0);
  });

  it('leaves browser shortcuts alone', () => {
    expect(key('keydown', 'KeyD', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(input.consume(0.5)).toBe(0);
  });

  it('lets go of everything when the window loses focus', () => {
    key('keydown', 'KeyD');
    pointer('down', 20);
    fire(win, 'blur', {});
    pointer('move', 60);
    expect(input.consume(0.5)).toBe(0);
  });
});
