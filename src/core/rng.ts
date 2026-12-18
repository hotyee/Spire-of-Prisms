/**
 * Deterministic Mulberry32 PRNG for reproducible runs, replays, save/load, and balance sims.
 */
export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Restores an RNG instance directly from a serialized internal state integer. */
  static fromState(internalState: number): SeededRNG {
    const rng = new SeededRNG(1);
    rng.state = internalState >>> 0;
    return rng;
  }

  /** Returns the current internal 32-bit state for lossless serialization. */
  getState(): number {
    return this.state >>> 0;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [0, maxExclusive). */
  int(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return Math.floor(this.next() * maxExclusive);
  }

  /** Weighted pick from items with non-negative weights. */
  pickWeighted<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (let i = 0; i < weights.length; i++) {
      total += Math.max(0, weights[i]!);
    }
    if (total <= 0) return items[0]!;
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      roll -= Math.max(0, weights[i]!);
      if (roll <= 0) return items[i]!;
    }
    return items[items.length - 1]!;
  }

  /** Picks k distinct items without replacement. */
  sample<T>(items: readonly T[], k: number): T[] {
    const pool = items.slice();
    const out: T[] = [];
    const count = Math.min(k, pool.length);
    for (let i = 0; i < count; i++) {
      const idx = this.int(pool.length);
      out.push(pool[idx]!);
      pool.splice(idx, 1);
    }
    return out;
  }
}
