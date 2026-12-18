/**
 * Lets the presentation follow the visible shots instead of the logic.
 *
 * The logic (`stepShooting`) deals damage the moment it fires; the visible
 * tracers (`ShotsView`) still need their flight time to get there. Views that
 * show a number or a death (crate HP, enemy count, boss HP) report every
 * `HitEvent` here together with the tracers' flight time and show
 *
 *   shown value = logic value + pending(key)
 *
 * so the number counts down as the shots land and the target is shown as
 * destroyed only once nothing is in flight for it any more (`inFlight`).
 * The damage itself stays entirely in the logic; this only delays what is
 * seen. Keys are small integers chosen by the view, e.g. the crate index.
 *
 * Fixed capacity, typed arrays, nothing allocated per frame.
 */
export class ImpactDelay {
  private readonly keys: Int32Array;
  private readonly amounts: Float64Array;
  /** Seconds until the entry lands. */
  private readonly left: Float64Array;
  private n = 0;

  constructor(readonly capacity = 256) {
    this.keys = new Int32Array(capacity);
    this.amounts = new Float64Array(capacity);
    this.left = new Float64Array(capacity);
  }

  /**
   * Reports `amount` (damage, kills …) dealt by the logic to `key` that the
   * player should only see after `delay` seconds.
   */
  report(key: number, amount: number, delay: number): void {
    if (!(amount > 0)) return;
    if (this.n === this.capacity) {
      // Full: fold into the latest entry of the same key, so the total stays right.
      const j = this.latest(key);
      if (j >= 0) this.amounts[j]! += amount;
      return; // no entry for this key: shown at once
    }
    const i = this.n++;
    this.keys[i] = key;
    this.amounts[i] = amount;
    this.left[i] = Math.max(0, delay);
  }

  /** Advances time; `onLand` is called for every entry that lands now. */
  update(dt: number, onLand?: (key: number, amount: number) => void): void {
    let i = 0;
    while (i < this.n) {
      this.left[i]! -= dt;
      if (this.left[i]! <= 1e-9) {
        onLand?.(this.keys[i]!, this.amounts[i]!);
        this.remove(i);
        continue;
      }
      i++;
    }
  }

  /** Amount reported for `key` that has not landed yet. */
  pending(key: number): number {
    let sum = 0;
    for (let i = 0; i < this.n; i++) if (this.keys[i] === key) sum += this.amounts[i]!;
    return sum;
  }

  /** True while anything reported for `key` is still in flight. */
  inFlight(key: number): boolean {
    for (let i = 0; i < this.n; i++) if (this.keys[i] === key) return true;
    return false;
  }

  /** Forgets everything in flight for `key` (e.g. the army ran into the target). */
  drop(key: number): void {
    let i = 0;
    while (i < this.n) {
      if (this.keys[i] === key) this.remove(i);
      else i++;
    }
  }

  clear(): void {
    this.n = 0;
  }

  private latest(key: number): number {
    let best = -1;
    for (let i = 0; i < this.n; i++) {
      if (this.keys[i] === key && (best < 0 || this.left[i]! >= this.left[best]!)) best = i;
    }
    return best;
  }

  private remove(i: number): void {
    const last = --this.n;
    this.keys[i] = this.keys[last]!;
    this.amounts[i] = this.amounts[last]!;
    this.left[i] = this.left[last]!;
  }
}
