import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  formatSeedShareCode,
  hashStringToSeed,
  parseSeedShareInput,
} from '../../src/core/simulation';
import {
  clearHallOfFame,
  HALL_OF_FAME_MAX_ENTRIES,
  loadHallOfFame,
  recordHallOfFameRun,
  SAVE_SLOT_HALL_OF_FAME,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';

function createMemoryPlatform(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    writeSave(slot, data) {
      store.set(slot, data);
      return true;
    },
    loadSave(slot) {
      return store.get(slot) ?? null;
    },
    clearSave(slot) {
      store.delete(slot);
    },
    unlockAchievement() {},
  };
}

describe('Spire M4: Structured Seed Share Codes', () => {
  it('round-trips structured share codes across all 4 lords and ascensions 0..10', () => {
    const cases = [
      { seed: 42, lordId: 'architect' as const, asc: 0 },
      { seed: 20260101, lordId: 'alchemist' as const, asc: 5 },
      { seed: 999999999, lordId: 'geometer' as const, asc: 10 },
      { seed: 1, lordId: 'gambler' as const, asc: 3 },
    ];
    for (const c of cases) {
      const code = formatSeedShareCode(c.seed, c.lordId, c.asc);
      expect(code).toMatch(/^SOP-A\d{1,2}-[A-Z]{3}-[0-9A-Z]+$/);

      // Case-insensitive + whitespace-tolerant parsing
      const parsed = parseSeedShareInput(`  ${code.toLowerCase()}  `);
      expect(parsed).toEqual({
        seed: c.seed,
        lordId: c.lordId,
        ascension: c.asc,
        rawCode: code,
      });
    }
  });

  it('supports plain numeric seeds, #prefixed seeds, arbitrary text hashing, and rejects empty input', () => {
    expect(parseSeedShareInput('')).toBeNull();
    expect(parseSeedShareInput('   ')).toBeNull();

    expect(parseSeedShareInput('20260101')).toEqual({ seed: 20260101, rawCode: '20260101' });
    expect(parseSeedShareInput('#42')).toEqual({ seed: 42, rawCode: '42' });

    const text1 = parseSeedShareInput('SpireDailyChallenge');
    const text2 = parseSeedShareInput('SpireDailyChallenge');
    expect(text1).not.toBeNull();
    expect(text1!.seed).toBe(text2!.seed);
    expect(text1!.seed).toBe(hashStringToSeed('SpireDailyChallenge'));
    expect(text1!.lordId).toBeUndefined();
    expect(text1!.ascension).toBeUndefined();
  });

  it('falls back to deterministic string hash on malformed SOP- prefix codes', () => {
    const badAsc = parseSeedShareInput('SOP-A99-ARC-123');
    expect(badAsc).not.toBeNull();
    expect(badAsc!.lordId).toBeUndefined();
    expect(badAsc!.ascension).toBeUndefined();
    expect(badAsc!.seed).toBeGreaterThan(0);

    const badLord = parseSeedShareInput('SOP-A3-XYZ-123');
    expect(badLord!.lordId).toBeUndefined();
  });
});

describe('Spire M4: Hall of Fame persistence & retention policy', () => {
  it('records Spire run snapshots, loads them cleanly, and recovers from corrupted JSON', () => {
    const platform = createMemoryPlatform();
    const state = createSpireRunState(7777, { lordId: 'geometer', ascension: 4 });
    state.phase = 'VICTORY';
    state.spire!.act = 3;
    state.spire!.totalFloorsCleared = 27;
    state.hp = 12;
    state.totalKills = 310;
    state.slates = { '0,0': 'slate_repulse', '1,0': 'slate_sniper' };

    const entries = recordHallOfFameRun(platform, state, '2026-12-19T01:00:00.000Z');
    expect(entries).toHaveLength(1);
    const e = entries[0]!;
    expect(e.victory).toBe(true);
    expect(e.seed).toBe(7777);
    expect(e.lordId).toBe('geometer');
    expect(e.ascension).toBe(4);
    expect(e.actReached).toBe(3);
    expect(e.floorsCleared).toBe(27);
    expect(e.slatesPlaced).toBe(2);
    expect(e.shareCode).toBe(formatSeedShareCode(7777, 'geometer', 4));

    expect(loadHallOfFame(platform)).toEqual(entries);

    // Corrupted JSON recovery
    platform.writeSave(SAVE_SLOT_HALL_OF_FAME, '{corrupted_json');
    expect(loadHallOfFame(platform)).toEqual([]);

    clearHallOfFame(platform);
    expect(loadHallOfFame(platform)).toEqual([]);
  });

  it('enforces 30-entry cap by evicting oldest defeats first, then oldest lowest-ascension victories', () => {
    const platform = createMemoryPlatform();

    // Seed 1 oldest defeat + 30 victories -> defeat must be evicted so all 30 victories remain
    const defeat = createSpireRunState(100, { lordId: 'architect', ascension: 0 });
    defeat.phase = 'DEFEAT';
    recordHallOfFameRun(platform, defeat, '2026-12-01T00:00:00.000Z');

    for (let i = 1; i <= HALL_OF_FAME_MAX_ENTRIES; i++) {
      const win = createSpireRunState(1000 + i, { lordId: 'architect', ascension: i === 1 ? 1 : 5 });
      win.phase = 'VICTORY';
      recordHallOfFameRun(platform, win, `2026-12-02T00:${String(i).padStart(2, '0')}:00.000Z`);
    }

    let entries = loadHallOfFame(platform);
    expect(entries).toHaveLength(HALL_OF_FAME_MAX_ENTRIES);
    expect(entries.every((e) => e.victory)).toBe(true);
    expect(entries.some((e) => e.seed === 100)).toBe(false);

    // Adding one more high-Ascension victory must evict the lowest-ascension victory (seed=1001, A1)
    const a10Win = createSpireRunState(9999, { lordId: 'gambler', ascension: 10 });
    a10Win.phase = 'VICTORY';
    entries = recordHallOfFameRun(platform, a10Win, '2026-12-03T00:00:00.000Z');
    expect(entries).toHaveLength(HALL_OF_FAME_MAX_ENTRIES);
    expect(entries[0]!.seed).toBe(9999);
    expect(entries.some((e) => e.seed === 1001)).toBe(false);
  });
});
