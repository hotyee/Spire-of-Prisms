import { describe, expect, it } from 'vitest';
import { ECONOMY, RELICS, RULE_CORES } from '../../src/core/data';
import {
  assertInvariants,
  createRunState,
  deserializeState,
  dispatchCommand,
  FIXED_DT,
  getEndlessWaveDef,
  getWaveDefForState,
  hashState,
  serializeState,
  stepSimulation,
} from '../../src/core/simulation';
import {
  applyCompletedRunToMeta,
  loadActiveRun,
  loadMetaProgression,
  recordEndlessResultToMeta,
  saveActiveRun,
} from '../../src/platform/storage';
import type { PlatformAdapter } from '../../src/platform/types';

function createMemoryPlatform(): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    kind: 'web',
    isDemo: false,
    loadSave: (k) => store.get(k) ?? null,
    writeSave: (k, v) => {
      store.set(k, v);
      return true;
    },
    clearSave: (k) => {
      store.delete(k);
    },
    unlockAchievement: () => {},
  };
}

function placeFiveCandidates(st: ReturnType<typeof createRunState>): void {
  let placed = 0;
  for (const [key, kind] of Object.entries(st.tiles)) {
    if (placed >= 5) break;
    if (kind !== 'empty' && kind !== 'plateau') continue;
    const [qStr, rStr] = key.split(',');
    const coord = { q: Number(qStr), r: Number(rStr) };
    if (dispatchCommand(st, { type: 'PLACE_CANDIDATE', coord })) {
      placed += 1;
    }
  }
  expect(placed).toBe(5);
}

function buildMinimalMazeAndReachVictory(seed = 707) {
  const st = createRunState(seed);
  // Build one tower so we verify towers/maze/relics/cores survive transition
  placeFiveCandidates(st);
  expect(dispatchCommand(st, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
  st.relics.push('RL-01');
  st.ruleCoreBag.push('RC-01');
  st.wave = st.map.waves.length;
  st.hp = 12;
  st.phase = 'VICTORY';
  return st;
}

describe('M3.11: Endless Mode (Wave 11+, Scaling, Boss Rewards, Save/Load & Meta)', () => {
  it('only permits ENTER_ENDLESS_MODE from VICTORY, preserves maze/towers/relics/cores, and grants entry bonus', () => {
    const fresh = createRunState(101);
    expect(fresh.endlessMode).toBe(false);
    // Rejected outside VICTORY
    expect(dispatchCommand(fresh, { type: 'ENTER_ENDLESS_MODE' })).toBe(false);
    expect(fresh.endlessMode).toBe(false);

    const st = buildMinimalMazeAndReachVictory(707);
    const goldBefore = st.gold;
    const hpBefore = st.hp;
    const towerCountBefore = st.towers.length;
    const relicCountBefore = st.relics.length;
    const coreCountBefore = st.ruleCoreBag.length;

    expect(dispatchCommand(st, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    expect(st.endlessMode).toBe(true);
    expect(st.wave).toBe(st.map.waves.length + 1);
    expect(st.phase).toBe('PLACE_5');
    expect(st.gold).toBe(goldBefore + ECONOMY.endless.entryGoldBonus);
    expect(st.hp).toBe(Math.min(st.maxHp, hpBefore + ECONOMY.endless.entryHealAmount));
    expect(st.towers.length).toBe(towerCountBefore);
    expect(st.relics.length).toBe(relicCountBefore);
    expect(st.ruleCoreBag.length).toBe(coreCountBefore);
    assertInvariants(st);

    // Rejected if already in Endless Mode even if phase were somehow VICTORY
    st.phase = 'VICTORY';
    expect(dispatchCommand(st, { type: 'ENTER_ENDLESS_MODE' })).toBe(false);
  });

  it('generates deterministic exponentially scaling endless waves, rotating bosses every 5 waves, and spawns scaled armor', () => {
    const st = buildMinimalMazeAndReachVictory(808);
    expect(dispatchCommand(st, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    const baseLen = st.map.waves.length;

    const wFirstA = getEndlessWaveDef(baseLen + 1, st.map);
    const wFirstB = getWaveDefForState(st, baseLen + 1);
    expect(wFirstA).toEqual(wFirstB);
    expect(Boolean(wFirstA.isBoss)).toBe(false);

    const totalHp = (w: ReturnType<typeof getEndlessWaveDef>) =>
      w.groups.reduce((sum, g) => sum + g.count * g.hpPerUnit, 0);
    const wSixth = getEndlessWaveDef(baseLen + 6, st.map);
    expect(totalHp(wSixth)).toBeGreaterThan(totalHp(wFirstA) * 2.0);

    const wBoss1 = getEndlessWaveDef(baseLen + 5, st.map);
    const wBoss2 = getEndlessWaveDef(baseLen + 10, st.map);
    const wBoss3 = getEndlessWaveDef(baseLen + 15, st.map);
    expect(totalHp(wBoss2)).toBeGreaterThan(totalHp(wBoss1));
    expect(totalHp(wBoss3)).toBeGreaterThan(totalHp(wBoss2));
    expect(wBoss1.isBoss).toBe(true);
    expect(wBoss2.isBoss).toBe(true);
    expect(wBoss3.isBoss).toBe(true);
    expect(wBoss1.groups.some((g) => g.archetype === 'BOSS_STONEHIDE')).toBe(true);
    expect(wBoss2.groups.some((g) => g.archetype === 'BOSS_PHASEWEAVER')).toBe(true);
    expect(wBoss3.groups.some((g) => g.archetype === 'BOSS_PRISMDEVOURER')).toBe(true);

    // Build 1 wave of candidates to enter PREP, then start first endless wave -> verify armor includes endless bonus
    placeFiveCandidates(st);
    expect(dispatchCommand(st, { type: 'CONFIRM_BUILD_TOWER', candidateIndex: 0 })).toBe(true);
    expect(dispatchCommand(st, { type: 'START_WAVE' })).toBe(true);
    for (let i = 0; i < 60 && st.enemies.length === 0; i++) {
      stepSimulation(st, FIXED_DT);
    }
    expect(st.enemies.length).toBeGreaterThan(0);
    expect(st.enemies[0]!.baseArmor).toBeGreaterThanOrEqual(ECONOMY.endless.armorPerWave);
    assertInvariants(st);
  });

  it('opens REWARD draft with relics on Endless Boss wave and falls back safely to +50G when pools are exhausted', () => {
    // 1. Normal Endless Boss clear -> opens REWARD draft with Relics (M3.14 Relics-only)
    const st = buildMinimalMazeAndReachVictory(909);
    expect(dispatchCommand(st, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    const bossWave = st.map.waves.length + 5;
    st.wave = bossWave;
    st.phase = 'PREP';
    expect(dispatchCommand(st, { type: 'START_WAVE' })).toBe(true);
    st.spawnQueue = [];
    st.enemies = [];
    stepSimulation(st, FIXED_DT);

    expect(st.phase).toBe('REWARD');
    expect(st.rewardDraft).not.toBeNull();
    expect(st.rewardDraft!.relicOptions.length).toBeGreaterThan(0);
    assertInvariants(st);

    // 2. Exhausted relic pool -> grants +50G bonus and keeps shop open (or advances cleanly)
    const stExhausted = buildMinimalMazeAndReachVictory(910);
    expect(dispatchCommand(stExhausted, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    stExhausted.wave = bossWave;
    stExhausted.phase = 'PREP';
    stExhausted.relics = Object.keys(RELICS);
    stExhausted.ruleCoreBag = Object.keys(RULE_CORES);
    const goldBeforeClear = stExhausted.gold;

    expect(dispatchCommand(stExhausted, { type: 'START_WAVE' })).toBe(true);
    stExhausted.spawnQueue = [];
    stExhausted.enemies = [];
    stepSimulation(stExhausted, FIXED_DT);

    expect(stExhausted.phase).toBe('PLACE_5');
    expect(stExhausted.rewardDraft).toBeNull();
    expect(stExhausted.wave).toBe(bossWave + 1);
    expect(stExhausted.gold).toBeGreaterThanOrEqual(goldBeforeClear + 50);
    assertInvariants(stExhausted);
  });

  it('preserves Endless Mode identically across Save/Load round-trip, backfills legacy saves, and records meta without double-crediting stardust', () => {
    const st = buildMinimalMazeAndReachVictory(1010);
    expect(dispatchCommand(st, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    const firstEndless = st.map.waves.length + 1;
    st.phase = 'PREP';
    expect(dispatchCommand(st, { type: 'START_WAVE' })).toBe(true);
    for (let i = 0; i < 45; i++) stepSimulation(st, FIXED_DT);

    const savedJson = serializeState(st);
    const loaded = deserializeState(savedJson);
    expect(loaded.endlessMode).toBe(true);
    expect(loaded.wave).toBe(firstEndless);
    expect(hashState(loaded)).toBe(hashState(st));

    // Legacy save without endlessMode field backfills false cleanly
    const legacyObj = JSON.parse(savedJson) as { state: Record<string, unknown> };
    delete legacyObj.state.endlessMode;
    legacyObj.state.wave = 5;
    const legacyLoaded = deserializeState(JSON.stringify(legacyObj));
    expect(legacyLoaded.endlessMode).toBe(false);

    // Meta progression: main-campaign VICTORY credits stardust once; Endless DEFEAT only updates highestEndlessWave
    const platform = createMemoryPlatform();
    const victoryState = buildMinimalMazeAndReachVictory(2020);
    const campaignSettlement = applyCompletedRunToMeta(platform, victoryState);
    const stardustAfterVictory = campaignSettlement.meta.stardust;
    expect(stardustAfterVictory).toBeGreaterThan(0);

    // Simulate entering Endless, saving active run, clearing 2 endless waves, dying on the 3rd -> highestEndlessWave = base + 2 & active run cleared
    expect(dispatchCommand(victoryState, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    saveActiveRun(platform, victoryState);
    expect(loadActiveRun(platform).status).toBe('ok');
    const baseWaves = victoryState.map.waves.length;
    victoryState.wave = baseWaves + 3;
    victoryState.hp = 0;
    victoryState.phase = 'DEFEAT';

    const endlessRes = recordEndlessResultToMeta(platform, victoryState);
    expect(endlessRes.endlessWaveCleared).toBe(baseWaves + 2);
    expect(endlessRes.isNewRecord).toBe(true);
    expect(endlessRes.meta.highestEndlessWave).toBe(baseWaves + 2);
    expect(endlessRes.meta.stardust).toBe(stardustAfterVictory);
    expect(loadActiveRun(platform).status).toBe('none');

    // Persisted on reload and lower endless run does not overwrite best
    const { meta: reloadedMeta } = loadMetaProgression(platform);
    expect(reloadedMeta.highestEndlessWave).toBe(baseWaves + 2);
    expect(reloadedMeta.stardust).toBe(stardustAfterVictory);

    victoryState.wave = baseWaves + 1;
    const lowerRes = recordEndlessResultToMeta(platform, victoryState);
    expect(lowerRes.isNewRecord).toBe(false);
    expect(lowerRes.meta.highestEndlessWave).toBe(baseWaves + 2);
  });
});
