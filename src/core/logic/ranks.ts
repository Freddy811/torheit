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
/** At most this many figures move up for one that fell. */
const MAX_STEPS = 4;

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
 */
export function closeGap(x: Float32Array, z: Float32Array, n: number, hole: number, follow = -1): number {
  const last = n - 1;
  if (follow === hole) follow = -1;
  const endX = x[last]!;
  const endZ = z[last]!;
  for (let step = 1; step < MAX_STEPS && hole !== last; step++) {
    const dx = endX - x[hole]!;
    const dz = endZ - z[hole]!;
    const gap = Math.hypot(dx, dz);
    if (gap <= STEP) break;
    // The figure nearest to a point one step along the way moves into the gap and leaves its own.
    const share = Math.max(STEP / gap, 1 / (MAX_STEPS - step + 1));
    const aimX = x[hole]! + dx * share;
    const aimZ = z[hole]! + dz * share;
    let next = -1;
    let nearest = Infinity;
    for (let k = 0; k < last; k++) {
      const d = (x[k]! - aimX) ** 2 + (z[k]! - aimZ) ** 2;
      if (d < nearest && k !== hole) {
        nearest = d;
        next = k;
      }
    }
    if (next < 0 || Math.hypot(endX - x[next]!, endZ - z[next]!) >= gap) break;
    x[hole] = x[next]!;
    z[hole] = z[next]!;
    if (follow === next) follow = hole;
    hole = next;
  }
  x[hole] = endX;
  z[hole] = endZ;
  return follow === last ? hole : follow;
}
