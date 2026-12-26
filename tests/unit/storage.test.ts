import { describe, expect, it } from 'vitest';
import {
  createRunState,
  dispatchCommand,
  hashState,
  listAllMapHexes,
} from '../../src/core/simulation';
import {
  clearAllStoredData,
  DEFAULT_RUN_STATS,
  DEFAULT_SETTINGS,
  loadActiveRun,
  loadRunStats,
  loadSettings,
  recordCompletedRun,
  SAVE_SLOT_ACTIVE_RUN,
  saveActiveRun,
  saveSettings,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';

function createMemoryPlatform(options: { failWrites?: boolean } = {}): PlatformAdapter & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    store,
    loadSave(slotKey: string): string | null {
      return store.get(slotKey) ?? null;
    },
    writeSave(slotKey: string, payload: string): boolean {
      if (options.failWrites) return false;
      store.set(slotKey, payload);
      return true;
    },
    clearSave(slotKey: string): void {
      store.delete(slotKey);
    },
    unlockAchievement(_achievementId: string): void {
      // No-op in unit test mock
    },
  };
}

describe('M1 Platform Storage: Auto-Save, Corrupt Self-Healing, Settings & Run Stats', () => {
  it('saves and restores active run bit-exact via PlatformAdapter and skips COMBAT/terminal phases', () => {
    const platform = createMemoryPlatform();
    const s = createRunState(42);
    const hexes = listAllMapHexes(s);

    let placed = 0;
    for (const h of hexes) {
      if (dispatchCommand(s, { type: 'PLACE_CANDIDATE', coord: h })) {
        placed++;
        if (placed === 5) break;
      }
    }
    expect(dispatchCommand(s, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    expect(saveActiveRun(platform, s)).toBe(true);

    const loaded = loadActiveRun(platform);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(hashState(loaded.state)).toBe(hashState(s));
    }

    // COMBAT and terminal phases must NOT overwrite active_run save
    s.phase = 'COMBAT';
    expect(saveActiveRun(platform, s)).toBe(false);
    s.phase = 'VICTORY';
    expect(saveActiveRun(platform, s)).toBe(false);
    s.phase = 'DEFEAT';
    expect(saveActiveRun(platform, s)).toBe(false);
  });

  it('auto-heals corrupted or truncated active_run saves without throwing', () => {
    const platform = createMemoryPlatform();
    platform.writeSave(SAVE_SLOT_ACTIVE_RUN, '{"version":1,"state":{"mapIndex":0}}');

    const res = loadActiveRun(platform);
    expect(res.status).toBe('corrupted');
    // Bad slot must be cleared automatically so next boot starts clean
    expect(platform.loadSave(SAVE_SLOT_ACTIVE_RUN)).toBeNull();
    expect(loadActiveRun(platform).status).toBe('none');
  });

  it('persists and clamps UserSettings safely', () => {
    const platform = createMemoryPlatform();
    expect(loadSettings(platform)).toEqual(DEFAULT_SETTINGS);

    expect(
      saveSettings(platform, {
        muted: true,
        volume: 1.8,
        bgmVolume: 0.65,
        defaultSpeed: 4,
        screenShake: false,
        touchConfirmMode: 'instant',
        fullUnlockMode: true,
        unlockAllStages: false,
        viewMode: '2.5d',
        minimalVisual: true,
      }),
    ).toBe(true);
    expect(loadSettings(platform)).toEqual({
      muted: true,
      volume: 1,
      bgmVolume: 0.65,
      defaultSpeed: 4,
      screenShake: false,
      touchConfirmMode: 'instant',
      fullUnlockMode: true,
      unlockAllStages: false,
      viewMode: '2.5d',
      minimalVisual: true,
      tutorialDismissed: false,
      colorblindMode: false,
    });

    // Legacy settings payload without bgmVolume, screenShake, touchConfirmMode, fullUnlockMode, viewMode, or minimalVisual defaults cleanly
    platform.writeSave('settings', JSON.stringify({ muted: false, volume: 0.6, defaultSpeed: 2 }));
    expect(loadSettings(platform)).toEqual({
      muted: false,
      volume: 0.6,
      bgmVolume: DEFAULT_SETTINGS.bgmVolume,
      defaultSpeed: 2,
      screenShake: true,
      touchConfirmMode: 'preview',
      fullUnlockMode: false,
      unlockAllStages: false,
      viewMode: DEFAULT_SETTINGS.viewMode,
      minimalVisual: false,
      tutorialDismissed: false,
      colorblindMode: false,
    });

    // Corrupted settings JSON falls back cleanly to defaults
    platform.writeSave('settings', '{bad-json');
    expect(loadSettings(platform)).toEqual(DEFAULT_SETTINGS);
  });

  it('records completed runs into RunStats and clears active_run slot', () => {
    const platform = createMemoryPlatform();
    expect(loadRunStats(platform)).toEqual(DEFAULT_RUN_STATS);

    const s1 = createRunState(101);
    saveActiveRun(platform, s1);
    s1.phase = 'DEFEAT';
    s1.wave = 5;
    s1.totalKills = 42;
    s1.totalMerges = 3;
    s1.totalSockets = 2;

    const after1 = recordCompletedRun(platform, s1);
    expect(platform.loadSave(SAVE_SLOT_ACTIVE_RUN)).toBeNull();
    expect(after1).toEqual({
      totalRuns: 1,
      victories: 0,
      bestMapReached: 1,
      bestWaveReached: 5,
      totalKills: 42,
      totalMerges: 3,
      totalSockets: 2,
    });

    const s2 = createRunState(202, { mapId: 'spire_act_2' });
    s2.mapIndex = 1;
    s2.map = { ...s2.map, stageNumber: 2 };
    s2.wave = 10;
    s2.phase = 'VICTORY';
    s2.totalKills = 120;
    s2.totalMerges = 8;
    s2.totalSockets = 5;

    const after2 = recordCompletedRun(platform, s2);
    expect(after2).toEqual({
      totalRuns: 2,
      victories: 1,
      bestMapReached: 2,
      bestWaveReached: 10,
      totalKills: 162,
      totalMerges: 11,
      totalSockets: 7,
    });

    clearAllStoredData(platform);
    expect(loadRunStats(platform)).toEqual(DEFAULT_RUN_STATS);
  });

  it('handles storage write failures gracefully without throwing', () => {
    const platform = createMemoryPlatform({ failWrites: true });
    const s = createRunState(42);
    expect(saveActiveRun(platform, s)).toBe(false);
    expect(
      saveSettings(platform, {
        muted: false,
        volume: 0.5,
        bgmVolume: 0.45,
        defaultSpeed: 2,
        screenShake: true,
        touchConfirmMode: 'preview',
        fullUnlockMode: false,
        unlockAllStages: false,
        viewMode: '2d',
        minimalVisual: false,
      }),
    ).toBe(false);
  });
});
