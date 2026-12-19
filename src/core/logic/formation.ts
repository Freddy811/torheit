/**
 * Formation layout (GDD "Viele Einheiten flüssig halten").
 *
 * Figures stand on a sunflower spiral around the army centre, so the horde
 * stays round and dense at any size. Pure logic.
 *
 * Two ways to use it:
 * - `formationOffset(i, spacing, out)`: the plain, unbounded spiral.
 * - `Formation` (via `formationFor` / `formationPositions`): the same spiral,
 *   but never wider than `maxHalfWidth`, so it fits on the bridge. As the
 *   spiral reaches that width it first packs tighter (down to
 *   `MIN_PACKING`), then grows only forwards and backwards. Above
 *   `MAX_FIGURES` soldiers it packs tighter still instead of growing.
 *
 * Offsets are relative to the centre: `x` lateral, `z` along the track
 * (the sign of `z` does not matter, the formation is symmetric enough).
 */

/** Distance between neighbouring figures in the formation, of the army and the enemies. */
export const FORMATION_SPACING = 0.55;

/** Never draw more figures than this; above it only the number grows. */
export const MAX_FIGURES = 300;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function visibleFigures(armySize: number): number {
  return Math.min(Math.max(0, Math.floor(armySize)), MAX_FIGURES);
}

const RADIUS_FACTOR = 0.6;

/**
 * Distance of the outermost drawn figure from the army centre, i.e. the
 * radius of the unbounded formation for this army size. 0 for 0 or 1 soldiers.
 */
export function formationRadius(armySize: number, spacing: number): number {
  const n = visibleFigures(armySize);
  return n === 0 ? 0 : spacing * Math.sqrt(n - 1) * RADIUS_FACTOR;
}

/**
 * Writes the offset of figure i (relative to the army centre) into out.
 * spacing is roughly the distance between neighbours. Unbounded spiral.
 */
export function formationOffset(i: number, spacing: number, out: { x: number; z: number }): void {
  const r = spacing * Math.sqrt(i) * RADIUS_FACTOR;
  const a = i * GOLDEN_ANGLE;
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
}

/** Tightest packing (share of `spacing`) used to stay within the width. */
export const MIN_PACKING = 0.7;
/** Extra packing above `MAX_FIGURES` soldiers never goes below this share. */
export const MIN_CROWD_PACKING = 0.85;

/**
 * The spiral bounded to a lateral half-width. Build it once (or get a shared
 * one from `formationFor`); its queries do not allocate, so they are safe
 * to call every frame.
 */
export class Formation {
  /** Unscaled slot offsets, x/z pairs, innermost first. */
  private readonly slots = new Float32Array(MAX_FIGURES * 2);
  /** Largest |x| among the first i+1 unscaled slots. */
  private readonly reachX = new Float32Array(MAX_FIGURES);
  /** Largest |z| among the first i+1 unscaled slots. */
  private readonly reachZ = new Float32Array(MAX_FIGURES);
  /** Largest distance from the centre among the first i+1 unscaled slots. */
  private readonly reach = new Float32Array(MAX_FIGURES);

  /**
   * @param spacing Rough distance between neighbours at normal packing.
   * @param maxHalfWidth The formation never reaches further sideways than
   *   this from its centre (raised to at least `spacing`).
   */
  constructor(
    readonly spacing: number,
    readonly maxHalfWidth = Infinity,
  ) {
    if (!(spacing > 0)) throw new RangeError(`spacing must be positive, got ${spacing}`);
    this.maxHalfWidth = Math.max(maxHalfWidth, spacing);
    // Spiral points that would end up wider than the bound even at the
    // tightest packing are skipped; the rest keep their spiral order.
    const clip = this.maxHalfWidth / MIN_PACKING;
    const p = { x: 0, z: 0 };
    let maxX = 0;
    let maxZ = 0;
    let maxR = 0;
    for (let k = 0, i = 0; i < MAX_FIGURES; k++) {
      formationOffset(k, spacing, p);
      if (Math.abs(p.x) > clip) continue;
      this.slots[i * 2] = p.x;
      this.slots[i * 2 + 1] = p.z;
      maxX = Math.max(maxX, Math.abs(p.x));
      maxZ = Math.max(maxZ, Math.abs(p.z));
      maxR = Math.max(maxR, Math.hypot(p.x, p.z));
      this.reachX[i] = maxX;
      this.reachZ[i] = maxZ;
      this.reach[i] = maxR;
      i++;
    }
  }

  /**
   * Packing factor (1 = normal spacing, smaller = tighter) for an army of
   * this size: tighter once the spiral would be wider than `maxHalfWidth`,
   * and tighter still above `MAX_FIGURES` ("dichter statt größer").
   */
  packing(armySize: number): number {
    const n = visibleFigures(armySize);
    if (n === 0) return 1;
    const x = this.reachX[n - 1]!;
    let f = x > this.maxHalfWidth ? Math.max(MIN_PACKING, this.maxHalfWidth / x) : 1;
    if (armySize > MAX_FIGURES) f *= Math.max(MIN_CROWD_PACKING, Math.pow(MAX_FIGURES / armySize, 0.1));
    return f;
  }

  /** Offset of figure `i` (< `visibleFigures(armySize)`) from the centre. */
  offset(i: number, armySize: number, out: { x: number; z: number }): void {
    const f = this.packing(armySize);
    out.x = this.slots[i * 2]! * f;
    out.z = this.slots[i * 2 + 1]! * f;
  }

  /**
   * Writes the offsets of all drawn figures as x/z pairs into `out` (at
   * least `2 * MAX_FIGURES` long) and returns how many there are.
   */
  write(armySize: number, out: Float32Array): number {
    const n = visibleFigures(armySize);
    const f = this.packing(armySize);
    for (let i = 0; i < n * 2; i++) out[i] = this.slots[i]! * f;
    return n;
  }

  /** How far the outermost figure reaches sideways from the centre. */
  halfWidth(armySize: number): number {
    const n = visibleFigures(armySize);
    return n === 0 ? 0 : this.reachX[n - 1]! * this.packing(armySize);
  }

  /** How far the outermost figure reaches forwards or backwards. */
  halfLength(armySize: number): number {
    const n = visibleFigures(armySize);
    return n === 0 ? 0 : this.reachZ[n - 1]! * this.packing(armySize);
  }

  /** Distance of the outermost figure from the centre. */
  radius(armySize: number): number {
    const n = visibleFigures(armySize);
    return n === 0 ? 0 : this.reach[n - 1]! * this.packing(armySize);
  }
}

const shared: Formation[] = [];

/**
 * A shared `Formation` for these settings (built on first use, then reused
 * without allocating). Use this from per-frame code and other modules, so
 * the army, its shots and its collision agree on one layout.
 */
export function formationFor(spacing: number, maxHalfWidth = Infinity): Formation {
  for (const f of shared) {
    if (f.spacing === spacing && f.maxHalfWidth === Math.max(maxHalfWidth, spacing)) return f;
  }
  const f = new Formation(spacing, maxHalfWidth);
  shared.push(f);
  return f;
}

/**
 * Offsets of the drawn figures for an army of `n` soldiers: at most
 * `MAX_FIGURES` x/z pairs (so `length = 2 * visibleFigures(n)`) on a spiral
 * around the centre, innermost first. Allocates the result; per-frame code
 * should use `formationFor(...).write` instead.
 */
export function formationPositions(n: number, spacing = 1, maxHalfWidth = Infinity): Float32Array {
  const out = new Float32Array(MAX_FIGURES * 2);
  const count = formationFor(spacing, maxHalfWidth).write(n, out);
  return out.slice(0, count * 2);
}
