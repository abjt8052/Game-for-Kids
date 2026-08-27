/**
 * Small deterministic random helpers.
 *
 * Every shuffle in the app is seeded. That keeps a puzzle's answer tiles in the
 * same order across re-renders (a tile that jumps mid-tap is maddening for a
 * five-year-old) and makes the shuffling testable.
 */

export type Rng = () => number;

/** mulberry32 - tiny, fast, good enough for shuffling four emoji. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  // A zero state would make the generator return a constant.
  if (state === 0) state = 0x9e3779b9;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 32-bit hash of a string, used to derive seeds from content. */
export function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Fisher-Yates. Returns a new array; the input is never mutated. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/** Picks `count` items without repeats. Returns fewer only if the pool is smaller. */
export function sample<T>(items: readonly T[], count: number, rng: Rng): T[] {
  if (count <= 0) return [];
  return shuffle(items, rng).slice(0, count);
}

/** Picks one item, or `undefined` when the pool is empty. */
export function pickOne<T>(items: readonly T[], rng: Rng): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(rng() * items.length)];
}
