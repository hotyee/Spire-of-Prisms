import { describe, expect, it } from 'vitest';
import { CONFIG_HASH } from '../../src/core/data';
import { hexKey } from '../../src/core/hex';
import { createSpireRunState, formatSpireRunReport } from '../../src/core/simulation';
import {
  buildHallOfFameEntry,
  loadHallOfFame,
  recordHallOfFameRun,
  SAVE_SLOT_HALL_OF_FAME,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';
import type { Tower } from '../../src/core/types';

function createMemoryPlatform(): PlatformAdapter {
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

describe('One-click run report & ASCII hex maze export', () => {
  it('formats a deterministic full run report with ranked towers, fixtures, slates, ASCII map, and BOARD_JSON', () => {
    const state = createSpireRunState(20261225, { schoolId: 'ember_mortar', ascension: 10 });
    state.phase = 'VICTORY';
    state.relics = ['S2R-E01', 'S2R-B04'];

    const tLow: Tower = {
      id: 1,
      coord: state.path[2] ? { q: state.path[2].q + 1, r: state.path[2].r } : { q: 0, r: 0 },
      color: 'yellow',
      tier: 2,
      overcharge: 0,
      elementSockets: [],
      ruleCoreIds: [],
      targeting: 'first',
      cooldown: 0,
      totalDamage: 1200,
      kills: 5,
      socketLocked: false,
      pinnedDir: null,
      pinnedHex: null,
      masteryCount: 0,
    } as unknown as Tower;

    const emptyHex = Object.entries(state.tiles).find(
      ([k, tile]) => tile === 'empty' && !state.path.some((p) => hexKey(p) === k),
    )![0];
    const [eq, er] = emptyHex.split(',').map(Number) as [number, number];
    const tHigh: Tower = {
      ...tLow,
      id: 2,
      coord: { q: eq, r: er },
      color: 'red',
      tier: 4,
      elementSockets: [
        { color: 'yellow', tier: 2 },
        { color: 'blue', tier: 2 },
      ],
      totalDamage: 98500,
      kills: 142,
    } as unknown as Tower;

    state.towers = [tLow, tHigh];
    state.tiles[hexKey(tLow.coord)] = 'tower';
    state.tiles[hexKey(tHigh.coord)] = 'tower';

    // Add a fixture and a slate
    const fixtureHex = state.map.start;
    const fxEntry = Object.entries(state.tiles).find(
      ([k, tile]) => tile === 'empty' && k !== hexKey(tLow.coord) && k !== hexKey(tHigh.coord) && k !== hexKey(fixtureHex),
    )![0];
    const [fq, fr] = fxEntry.split(',').map(Number) as [number, number];
    state.tiles[fxEntry] = 'ember_crucible';
    state.slates = { [hexKey(tHigh.coord)]: 'slate_axis' };

    const report1 = formatSpireRunReport(state);
    const report2 = formatSpireRunReport(state);
    expect(report1).toBe(report2);
    expect(report1).toContain(`Config: ${CONFIG_HASH}`);
    expect(report1).toContain('ember_mortar');
    expect(report1).toContain('A10');
    expect(report1).toContain('S2R-E01');
    expect(report1).toContain('炎心爐');
    expect(report1).toContain('鄰塔共振板');

    // Tower #1 should be the higher-damage red T4 tower
    const t1Line = report1.split('\n').find((l) => l.startsWith('#1 '))!;
    const t2Line = report1.split('\n').find((l) => l.startsWith('#2 '))!;
    expect(t1Line).toContain('R-T4');
    expect(t1Line).toContain('白光');
    expect(t2Line).toContain('Y-T2');

    // ASCII map markers present
    expect(report1).toContain('--- 星盤迷宮圖 ---');
    expect(report1).toContain(' S ');
    expect(report1).toContain('G');
    expect(report1).toContain('F');
    expect(report1).toContain('R');

    // Machine-readable BOARD_JSON footer parses cleanly
    const jsonLine = report1.split('\n').find((l) => l.startsWith('[BOARD_JSON] '))!;
    expect(jsonLine).toBeDefined();
    const parsed = JSON.parse(jsonLine.slice('[BOARD_JSON] '.length));
    expect(parsed.v).toBe(1);
    expect(parsed.cfg).toBe(CONFIG_HASH);
    expect(parsed.school).toBe('ember_mortar');
    expect(parsed.asc).toBe(10);
    expect(parsed.towers.length).toBe(2);
    expect(parsed.fixtures.some((f: [string, number, number]) => f[0] === 'ember_crucible')).toBe(true);
    expect(parsed.slates.some((s: [string, number, number]) => s[0] === 'slate_axis')).toBe(true);
    // Use fq/fr to avoid unused warning
    expect(Number.isInteger(fq) && Number.isInteger(fr)).toBe(true);
  });

  it('persists schoolId and reportText in Hall of Fame and stays compatible with legacy entries', () => {
    const platform = createMemoryPlatform();
    const state = createSpireRunState(42, { schoolId: 'ember_mortar', ascension: 10 });
    state.phase = 'VICTORY';

    const entry = buildHallOfFameEntry(state, '2026-12-25T16:30:00.000Z');
    expect(entry.schoolId).toBe('ember_mortar');
    expect(entry.reportText).toContain('[BOARD_JSON]');

    const saved = recordHallOfFameRun(platform, state, '2026-12-25T16:30:00.000Z');
    expect(saved.length).toBe(1);
    const loaded = loadHallOfFame(platform);
    expect(loaded[0]!.schoolId).toBe('ember_mortar');
    expect(loaded[0]!.reportText).toBe(entry.reportText);

    // Legacy entry without schoolId or reportText must still load cleanly
    const legacy = {
      id: 'legacy_1',
      recordedAt: '2026-12-01T00:00:00.000Z',
      victory: true,
      seed: 123,
      shareCode: 'SOP-A0-ARC-3F',
      lordId: 'architect',
      ascension: 0,
      actReached: 3,
      floorsCleared: 21,
      hpRemaining: 10,
      maxHp: 15,
      totalKills: 300,
      primaryColor: 'red',
      towerCount: 6,
      relicCount: 4,
      slatesPlaced: 5,
      checkpointsPlaced: 4,
    };
    platform.writeSave(SAVE_SLOT_HALL_OF_FAME, JSON.stringify([legacy, loaded[0]]));
    const mixed = loadHallOfFame(platform);
    expect(mixed.length).toBe(2);
    expect(mixed[0]!.reportText).toBeUndefined();
    expect(mixed[0]!.schoolId).toBeUndefined();
    expect(mixed[1]!.schoolId).toBe('ember_mortar');
    expect(mixed[1]!.reportText).toContain('[BOARD_JSON]');
  });
});
