/**
 * A seeded random number generator, so that a Gig makes the same random choices every
 * time it is played from the same seed. Internal to the Gig.
 */

export interface Random {
  /** The next number in the sequence, from 0 (inclusive) up to 1 (exclusive). */
  next(): number;
}

/** A generator (mulberry32) whose sequence depends only on `seed`. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
