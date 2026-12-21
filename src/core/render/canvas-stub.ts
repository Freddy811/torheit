/**
 * For tests only: lets the number labels build their glyph atlas without a
 * browser. Digits and signs get about the widths of a heavy system font.
 */
export function stubCanvas(): void {
  const context = {
    strokeText: () => {},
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
}
