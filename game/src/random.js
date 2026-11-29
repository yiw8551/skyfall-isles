// Deterministic randomness: the isle is generated from a fixed seed, so every
// run starts on exactly the same island. Nothing here touches Math.random.

/** mulberry32: tiny, fast, deterministic 32-bit PRNG returning [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic value hash for a grid cell, in [0, 1). */
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A random integer in [0, n). */
export function randInt(rng, n) {
  return Math.min(n - 1, Math.floor(rng() * n));
}

/** One element of a non-empty array. */
export function pick(rng, list) {
  return list[randInt(rng, list.length)];
}

/** Fisher-Yates shuffle in place, deterministic for a given rng. */
export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}
