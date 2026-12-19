import { LORDS_BY_ID } from './data';
import type { LordId } from './types';

export interface SeedSharePayload {
  seed: number;
  lordId?: LordId;
  ascension?: number;
  rawCode: string;
}

const LORD_TO_CODE: Record<LordId, string> = {
  architect: 'ARC',
  alchemist: 'ALC',
  geometer: 'GEO',
  gambler: 'GAM',
};

const CODE_TO_LORD: Record<string, LordId> = {
  ARC: 'architect',
  ALC: 'alchemist',
  GEO: 'geometer',
  GAM: 'gambler',
};

/**
 * Normalizes any numeric seed into a deterministic positive 32-bit unsigned integer (1..2^31-1).
 */
export function normalizeSeedInt(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const n = Math.floor(Math.abs(seed)) % 0x7fffffff;
  return n > 0 ? n : 1;
}

/**
 * Deterministic FNV-1a 32-bit hash for arbitrary string seeds (pure headless, no DOM/time).
 */
export function hashStringToSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const unsigned = (h >>> 0) % 0x7fffffff;
  return unsigned > 0 ? unsigned : 1;
}

/**
 * Encodes a Spire run's seed, lord, and ascension into a compact share code:
 * `SOP-A<0..10>-<ARC|ALC|GEO|GAM>-<BASE36>`
 */
export function formatSeedShareCode(seed: number, lordId: LordId, ascension: number): string {
  const safeSeed = normalizeSeedInt(seed);
  const safeLord: LordId = Object.prototype.hasOwnProperty.call(LORDS_BY_ID, lordId) ? lordId : 'architect';
  const safeAsc = Number.isInteger(ascension) ? Math.max(0, Math.min(10, ascension)) : 0;
  const lordCode = LORD_TO_CODE[safeLord];
  const seedB36 = safeSeed.toString(36).toUpperCase();
  return `SOP-A${safeAsc}-${lordCode}-${seedB36}`;
}

const SHARE_CODE_RE = /^SOP-A(\d{1,2})-([A-Z]{3})-([0-9A-Z]{1,8})$/;

/**
 * Parses a structured Spire share code, a plain integer seed, or an arbitrary text seed.
 * Returns null if the input is empty / whitespace-only.
 */
export function parseSeedShareInput(raw: string): SeedSharePayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  const match = SHARE_CODE_RE.exec(upper);
  if (match) {
    const asc = Number.parseInt(match[1]!, 10);
    const lordId = CODE_TO_LORD[match[2]!];
    const parsedSeed = Number.parseInt(match[3]!, 36);
    if (lordId && Number.isInteger(asc) && asc >= 0 && asc <= 10 && Number.isFinite(parsedSeed) && parsedSeed > 0) {
      const safeSeed = normalizeSeedInt(parsedSeed);
      return {
        seed: safeSeed,
        lordId,
        ascension: asc,
        rawCode: formatSeedShareCode(safeSeed, lordId, asc),
      };
    }
  }

  // Plain integer seed (e.g. "20260101" or "#42")
  const numericCandidate = trimmed.startsWith('#') ? trimmed.slice(1).trim() : trimmed;
  if (/^\d{1,12}$/.test(numericCandidate)) {
    const num = Number.parseInt(numericCandidate, 10);
    if (Number.isFinite(num) && num > 0) {
      const safeSeed = normalizeSeedInt(num);
      return { seed: safeSeed, rawCode: String(safeSeed) };
    }
  }

  // Fallback: deterministic hash of arbitrary non-empty string
  const hashed = hashStringToSeed(trimmed);
  return { seed: hashed, rawCode: trimmed };
}
