import { describe, expect, it } from 'vitest';
import { createSpireRunState } from '../../src/core/simulation';
import {
  computeHallOfFameRecords,
  loadHallOfFame,
  recordEndlessResultToMeta,
  recordHallOfFameRun,
  SAVE_SLOT_HALL_OF_FAME,
  type HallOfFameEntry,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';

function makeMemoryPlatform(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    loadSave: (slot) => store.get(slot) ?? null,
    writeSave: (slot, data) => {
      store.set(slot, data);
      return true;
    },
    clearSave: (slot) => {
      store.delete(slot);
    },
    unlockAchievement: () => {},
  };
}

describe('Spire 2.0 Hall of Fame extreme records & Endless persistence (PR-A2)', () => {
  it('loads legacy HallOfFameEntry JSON without new optional fields cleanly', () => {
    const platform = makeMemoryPlatform();
    const legacy: HallOfFameEntry[] = [
      {
        id: 'legacy_1',
        recordedAt: '2026-12-01T00:00:00.000Z',
        victory: true,
        seed: 1001,
        shareCode: 'SOP-A0-ARC-S1',
        lordId: 'architect',
        schoolId: 'tinker',
        ascension: 0,
        actReached: 3,
        floorsCleared: 21,
        hpRemaining: 15,
        maxHp: 15,
        totalKills: 420,
        primaryColor: 'red',
        towerCount: 10,
        relicCount: 8,
        slatesPlaced: 4,
        checkpointsPlaced: 4,
      },
    ];
    platform.writeSave(SAVE_SLOT_HALL_OF_FAME, JSON.stringify(legacy));
    const loaded = loadHallOfFame(platform);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.endlessFloorCleared).toBeUndefined();
    expect(loaded[0]!.maxPathLen).toBeUndefined();
    expect(computeHallOfFameRecords(loaded)).toEqual({
      bestEndlessFloors: 0,
      longestPath: 0,
      highestDamage: 0,
      fewestRelicsWin: 8,
    });
  });

  it('replaces pre-endless Victory entry with Endless result and records extreme stats', () => {
    const platform = makeMemoryPlatform();
    const state = createSpireRunState(70378, { schoolId: 'prism_weaver', ascension: 10 });
    state.spire!.act = 3;
    state.spire!.floor = 6;
    state.spire!.totalFloorsCleared = 21;
    state.mapIndex = 2;
    state.mapId = 'spire_act_3';
    state.phase = 'VICTORY';
    state.relics = ['S2R-P01', 'S2R-P02', 'S2R-P03', 'S2R-P04'];
    state.towers.push({
      id: 1,
      coord: { q: 0, r: 0 },
      color: 'red',
      tier: 4,
      overcharge: 0,
      elementSockets: [],
      ruleCoreIds: [],
      targeting: 'first',
      cooldown: 0,
      mergeHasteBonus: 0,
      totalDamage: 3_624_314,
      kills: 694,
      lastFireAngle: 0,
      lastFireTime: 0,
      pinnedDir: null,
      pinnedHex: null,
    });

    // Initial Act 3 Victory record
    let entries = recordHallOfFameRun(platform, state, '2026-12-26T10:00:00.000Z');
    expect(entries).toHaveLength(1);
    expect(entries[0]!.victory).toBe(true);
    expect(entries[0]!.endlessFloorCleared).toBe(0);

    // Later dies on Endless F5 (4 endless floors cleared)
    state.endlessMode = true;
    state.wave = 26;
    state.spire!.totalFloorsCleared = 25;
    state.spire!.endlessFloorsCleared = 4;
    state.phase = 'DEFEAT';
    const endlessMeta = recordEndlessResultToMeta(platform, state);
    expect(endlessMeta.endlessWaveCleared).toBe(25);
    expect(endlessMeta.isNewRecord).toBe(true);

    entries = recordHallOfFameRun(platform, state, '2026-12-26T10:15:00.000Z');
    expect(entries).toHaveLength(1); // replaced pre-endless entry cleanly
    expect(entries[0]!.victory).toBe(true);
    expect(entries[0]!.floorsCleared).toBe(21);
    expect(entries[0]!.endlessFloorCleared).toBe(4);
    expect(entries[0]!.totalDamage).toBe(3_624_314);
    expect(entries[0]!.maxPathLen).toBe(state.path.length);
    expect(entries[0]!.leaks).toBe(0);

    const records = computeHallOfFameRecords(entries);
    expect(records.bestEndlessFloors).toBe(4);
    expect(records.highestDamage).toBe(3_624_314);
    expect(records.longestPath).toBe(state.path.length);
    expect(records.fewestRelicsWin).toBe(4);
  });
});
