/** Deterministic pseudo-random numbers in [0, 1) (xorshift), for looks only. `seed` must not be 0. */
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
