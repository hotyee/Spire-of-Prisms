import type { GameState } from './types';

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number') {
      // Normalize -0 to 0 for cross-run bit stability
      return Object.is(value, -0) ? 0 : value;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const out: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    const v = record[k];
    if (v !== undefined) {
      out[k] = canonicalize(v);
    }
  }
  return out;
}

/**
 * Produces a deterministic canonical JSON representation of the logical game state,
 * excluding transient presentation-only fields (`visualEvents`, `soundQueue`, `nextVisualId`)
 * and static `map` definition (represented by `mapIndex` + `map.id`).
 */
export function canonicalSerialize(state: GameState): string {
  const {
    visualEvents: _visualEvents,
    soundQueue: _soundQueue,
    nextVisualId: _nextVisualId,
    map,
    ...logical
  } = state;
  return JSON.stringify(
    canonicalize({
      ...logical,
      mapId: map.id,
    }),
  );
}

/**
 * Dual-lane 64-bit FNV-1a hash of the canonical logical GameState.
 * Used for save/load round-trip equivalence and replay determinism assertions.
 */
export function hashState(state: GameState): string {
  const str = canonicalSerialize(state);
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + i) & 0xff;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
