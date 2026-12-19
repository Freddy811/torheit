/**
 * Frame delta in seconds from two millisecond timestamps, clamped to
 * [0, maxDt]. Robust against negative differences (Firefox hands rAF a frame
 * start time that can precede an earlier performance.now()) and non-finite
 * values, which would otherwise make the logic's `dt >= 0` checks throw.
 */
export function frameDt(now: number, last: number, maxDt: number): number {
  const dt = (now - last) / 1000;
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, maxDt);
}
