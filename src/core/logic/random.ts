/**
 * Deterministic pseudo-random numbers in [0, 1) (xorshift): the same seed
 * always gives the same numbers, on every device. `seed` must not be 0;
 * `mixSeed` makes a good one.
 */
export function createRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * Mixes integers into one seed, never 0. Neighbouring seeds give xorshift
 * similar first numbers; after mixing, (11, 0) and (11, 1) have nothing in common.
 */
export function mixSeed(...parts: readonly number[]): number {
  let h = 0x9e3779b9;
  for (const part of parts) {
    h = Math.imul(h ^ (part | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0 || 1;
}
