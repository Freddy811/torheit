/**
 * For tests only: lets the number labels build their glyph atlas without a
 * browser. Digits and signs get about the widths of a heavy system font.
 * Returns the pen that each character of the font was outlined with, filled
 * in as soon as the atlas is built.
 */
export function stubCanvas(): Map<string, { color: string; width: number }> {
  const outlines = new Map<string, { color: string; width: number }>();
  const context = {
    strokeStyle: '',
    lineWidth: 0,
    strokeText: (ch: string) => outlines.set(ch, { color: context.strokeStyle, width: context.lineWidth }),
    fillText: () => {},
    beginPath: () => {},
    arc: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    stroke: () => {},
    fill: () => {},
    measureText: (ch: string) => ({ width: ch === '1' ? 52 : ch === '-' ? 40 : 66 }),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  (globalThis as unknown as Record<string, unknown>).document = { createElement: () => canvas };
  return outlines;
}
