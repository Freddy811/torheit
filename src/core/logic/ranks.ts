/**
 * How drawn figures fall out of a formation and how the others close the gap
 * (#111). Pure looks, for the army and the enemy hordes alike: the number of
 * figures comes from the caller.
 *
 * A crowd is a pair of arrays with the current position of each figure; its
 * index decides which place of the formation it glides to. So moving figure k
 * to index j sends it to the place of j.
 */

/** Figures looked at to find one near the front. 1 would be pure chance. */
const FRONT_TRIES = 4;
/** One figure closes a gap of about this length; longer ones are passed on from figure to figure. */
const STEP = 1.2;
/** At most this many figures move up for one that fell, and for one that is replaced. */
const MAX_STEPS = 4;
const REFILL_STEPS = 10;

/** Picks who falls among the first `n` figures: a random one, most likely near the front (smallest z). */
export function pickFront(z: Float32Array, n: number, random: () => number): number {
  let best = Math.floor(random() * n);
  for (let i = 1; i < FRONT_TRIES; i++) {
    const k = Math.floor(random() * n);
    if (z[k]! < z[best]!) best = k;
  }
  return best;
}

/**
 * Removes figure `hole` from the first `n`; afterwards the first n − 1 are in
 * use. The formation loses its outermost place (the last index). Whoever stood
 * there does not run all the way to the gap: those in between move up one
 * after the other. Positions do not jump, only the places they glide to change.
 *
 * Returns the index at which figure `follow` is afterwards, −1 if it was the hole.
 * `tags`: a number that belongs to each figure and moves along with it.
 */
export function closeGap(x: Float32Array, z: Float32Array, n: number, hole: number, follow = -1, tags?: Float32Array): number {
  const last = n - 1;
  return moveUp(x, z, last, hole, x[last]!, z[last]!, follow === hole ? -1 : follow, MAX_STEPS, tags, tags?.[last]);
}

/**
 * Replaces figure `hole` of the first `n` by a new one at (newX, newZ), so the
 * crowd keeps its size (#122). The new one does not run all the way to the gap
 * either: those in between move up, and it takes the place left behind them.
 * `tags` as in `closeGap`; the new one's is 0.
 */
export function refillGap(x: Float32Array, z: Float32Array, n: number, hole: number, newX: number, newZ: number, tags?: Float32Array): void {
  moveUp(x, z, n, hole, newX, newZ, -1, REFILL_STEPS, tags);
}

/**
 * Fills the place `hole` from the figure at (endX, endZ), which is index `n` or
 * new, by way of at most `maxSteps` − 1 of the first `n`. Returns the index of `follow` afterwards.
 */
function moveUp(
  x: Float32Array,
  z: Float32Array,
  n: number,
  hole: number,
  endX: number,
  endZ: number,
  follow: number,
  maxSteps: number,
  tags?: Float32Array,
  endTag = 0,
): number {
  for (let step = 1; step < maxSteps && hole !== n; step++) {
    const dx = endX - x[hole]!;
    const dz = endZ - z[hole]!;
    const gap = Math.hypot(dx, dz);
    if (gap <= STEP) break;
    // The figure nearest to a point one step along the way moves into the gap and leaves its own.
    const share = Math.max(STEP / gap, 1 / (maxSteps - step + 1));
    const aimX = x[hole]! + dx * share;
    const aimZ = z[hole]! + dz * share;
    let next = -1;
    let nearest = Infinity;
    for (let k = 0; k < n; k++) {
      const d = (x[k]! - aimX) ** 2 + (z[k]! - aimZ) ** 2;
      if (d < nearest && k !== hole) {
        nearest = d;
        next = k;
      }
    }
    if (next < 0 || Math.hypot(endX - x[next]!, endZ - z[next]!) >= gap) break;
    x[hole] = x[next]!;
    z[hole] = z[next]!;
    if (tags) tags[hole] = tags[next]!;
    if (follow === next) follow = hole;
    hole = next;
  }
  x[hole] = endX;
  z[hole] = endZ;
  if (tags) tags[hole] = endTag;
  return follow === n ? hole : follow;
}
