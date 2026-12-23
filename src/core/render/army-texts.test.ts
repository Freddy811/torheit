import { describe, expect, it } from 'vitest';
import { ArmyTexts, GAIN_COLOR, LOSS_COLOR, LOSS_TIME, MAX_TEXTS, textSize } from './army-texts.ts';
import type { NumberLabels } from './number-label.ts';

const DT = 1 / 60;
const NUMBER = 1.7;
const NUMBER_HALF = 0.45;

interface Shown {
  text: string;
  low: number;
  high: number;
  color: unknown;
}

function setup(scale = 1) {
  const texts = new ArmyTexts();
  const draw = (): Shown[] => {
    const shown: Shown[] = [];
    const labels = {
      add: (text: string, _x: number, y: number, _z: number, height: number, _d: number, _w: number, _f: number, color: unknown) =>
        shown.push({ text, low: y - height / 2, high: y + height / 2, color }),
    } as unknown as NumberLabels;
    texts.draw(labels, 0, NUMBER * scale, NUMBER * scale, 0, scale, 0);
    return shown;
  };
  return { texts, draw };
}

/** Nothing overlaps the army's number or anything else (a hair is rounding). */
function expectApart(shown: Shown[], scale = 1): void {
  const all = [...shown, { text: 'army', low: (NUMBER - NUMBER_HALF) * scale, high: (NUMBER + NUMBER_HALF) * scale }];
  all.sort((a, b) => a.low - b.low);
  for (let i = 1; i < all.length; i++) expect(all[i]!.low, `${all[i - 1]!.text} / ${all[i]!.text}`).toBeGreaterThanOrEqual(all[i - 1]!.high - 1e-6);
}

describe('ArmyTexts (#41)', () => {
  it('shows gains above the number and losses below it, in different colours', () => {
    const { texts, draw } = setup();
    texts.gain('×3');
    texts.loss('−15');
    texts.update(0.3);
    const [gain, loss] = draw();
    expect(gain).toMatchObject({ text: '×3', color: GAIN_COLOR });
    expect(gain!.low).toBeGreaterThan(NUMBER);
    expect(loss).toMatchObject({ text: '−15', color: LOSS_COLOR });
    expect(loss!.high).toBeLessThan(NUMBER);
  });

  it.each([1, 3])('keeps texts apart at every moment, however closely they follow (zoom %i)', (scale) => {
    for (const gap of [0, 1, 4, 9, 30, 62]) {
      const { texts, draw } = setup(scale);
      const events = [
        () => texts.gain('+20'),
        () => texts.title('+15 %', 'FEUERRATE'),
        () => texts.loss('−15'),
        () => texts.gain('×12', 1.25),
        () => texts.loss('−7', 0.6),
        () => texts.loss('−300'),
        () => texts.raiseLoss('−300', '−301'),
        () => texts.title('MG', 'MG 2'),
      ];
      for (let f = 0; f < 200 + gap * 8; f++) {
        if (gap === 0 ? f === 0 : f % gap === 0) for (const e of events.splice(0, gap === 0 ? 8 : 1)) e();
        expectApart(draw(), scale);
        texts.update(DT);
      }
      expect(draw()).toEqual([]);
    }
  });

  it('starts a delayed loss later and is busy until it is gone', () => {
    const { texts, draw } = setup();
    texts.loss('−9', 0.5);
    texts.update(0.4);
    expect(draw()).toEqual([]);
    expect(texts.showsLoss).toBe(true);
    texts.update(0.4);
    expect(draw()[0]!.text).toBe('−9');
    texts.update(LOSS_TIME);
    expect(texts.showsLoss).toBe(false);
  });

  it('raises a loss that keeps growing instead of adding another one', () => {
    const { texts, draw } = setup();
    texts.loss('−1');
    for (let i = 2; i <= 60; i++) {
      texts.update(DT * 3);
      texts.raiseLoss(`−${i - 1}`, `−${i}`);
      expect(draw().map((t) => t.text)).toEqual([`−${i}`]);
    }
    texts.update(LOSS_TIME);
    texts.raiseLoss('−60', '−61'); // the last one is gone: it comes back
    texts.update(0.3);
    expect(draw().map((t) => t.text)).toEqual(['−61']);
  });

  it('drops the oldest if there are too many', () => {
    const { texts, draw } = setup();
    for (let i = 0; i <= MAX_TEXTS; i++) texts.gain(`+${i}`);
    texts.update(0.3);
    expect(draw().map((t) => t.text)).toEqual(['+4', '+3', '+2', '+1']);
  });

  it('pops up from nothing and shrinks away', () => {
    expect([-1, 0, 1, 2].map((age) => textSize(age, 1))).toEqual([0, 0, 0, 0]);
    expect(textSize(0.5, 1)).toBe(1);
  });
});
