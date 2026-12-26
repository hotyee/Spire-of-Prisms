import { describe, expect, it } from 'vitest';
import { SPIRE_DATA } from '../../src/core/data';
import {
  assertInvariants,
  buildSpireEndlessWaveDef,
  createSpireRunState,
  dispatchCommand,
  FIXED_DT,
  generateSpireActGraph,
  getAvailableSpire2RelicIds,
  handleSpireWaveClear,
  hashState,
  SPIRE2_FLOORS_PER_ACT,
  stepSimulation,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';
import type { GameState } from '../../src/core/types';

function makeAct3VictoryState(seed = 70378): GameState {
  const state = createSpireRunState(seed, { schoolId: 'prism_weaver', ascension: 0 });
  const sp = state.spire!;
  sp.act = 3;
  sp.floor = 6;
  sp.totalFloorsCleared = 21;
  sp.expansionHistory = ['ring', 'ring'];
  sp.graph = generateSpireActGraph(seed, 3, 0, SPIRE2_FLOORS_PER_ACT);
  const bossNode = sp.graph.find((n) => n.kind === 'boss')!;
  sp.activeNodeId = bossNode.id;
  sp.currentNodeId = bossNode.id;
  sp.activeAffixes = ['armored'];
  state.mapIndex = 2;
  state.mapId = 'spire_act_3';
  state.wave = 21;
  state.map = {
    ...state.map,
    id: 'spire_act_3',
    index: 2,
    waves: Array.from({ length: 21 }, (_, idx) => (idx === 20 ? bossNode.waveDef! : bossNode.waveDef!)),
  };
  state.hp = Math.max(1, state.maxHp - 4);
  state.gold = 120;
  state.slates = { '10,10': 'slate_vortex' };
  state.phase = 'VICTORY';
  return state;
}

describe('Spire 2.0 Endless Mode Core (PR-A1)', () => {
  it('enters endless mode from VICTORY preserving board, towers, slates, and relics', () => {
    const state = makeAct3VictoryState(42);
    const prevGold = state.gold;
    const prevHp = state.hp;
    const prevSlates = { ...state.slates };

    // Cannot enter twice or before VICTORY
    state.phase = 'PREP';
    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(false);
    state.phase = 'VICTORY';

    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    expect(state.endlessMode).toBe(true);
    expect(state.wave).toBe(22);
    expect(state.phase).toBe('PLACE_5');
    expect(state.spire!.endlessFloorsCleared).toBe(0);
    expect(state.spire!.activeAffixes).toEqual([]);
    expect(state.gold).toBe(prevGold + SPIRE_DATA.endless.entryGoldBonus);
    expect(state.hp).toBe(Math.min(state.maxHp, prevHp + SPIRE_DATA.endless.entryHealAmount));
    expect(state.slates).toEqual(prevSlates);
    expect(state.drawsRemainingThisWave).toBe(1);

    // Re-entering while already endless is rejected
    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(false);
    assertInvariants(state);
  });

  it('scales Endless F1 (W22) strictly above Act 3 tail waves and rotates Bosses every 3 floors', () => {
    const ws = SPIRE_DATA.waveScaling;
    const a3Graph = generateSpireActGraph(42, 3, 0, SPIRE2_FLOORS_PER_ACT);
    const a3CombatF6 = a3Graph.find((n) => n.kind === 'combat' && n.floor === 5 && n.waveDef)!;
    const a3CombatTotalHp = a3CombatF6.waveDef!.groups.reduce((s, g) => s + g.count * g.hpPerUnit, 0);

    const w22 = buildSpireEndlessWaveDef(22, 42, 0);
    const w23 = buildSpireEndlessWaveDef(23, 42, 0);
    const w24 = buildSpireEndlessWaveDef(24, 42, 0);
    const w27 = buildSpireEndlessWaveDef(27, 42, 0);
    const w30 = buildSpireEndlessWaveDef(30, 42, 0);

    const w22TotalHp = w22.groups.reduce((s, g) => s + g.count * g.hpPerUnit, 0);
    const w23TotalHp = w23.groups.reduce((s, g) => s + g.count * g.hpPerUnit, 0);
    expect(w22TotalHp).toBeGreaterThan(a3CombatTotalHp);
    expect(w22TotalHp).toBeGreaterThan(100_000); // not legacy Map 3 16.8k baseline
    expect(w23TotalHp).toBeGreaterThan(w22TotalHp * 1.15);

    expect(w22.isBoss).toBe(false);
    expect(w24.isBoss).toBe(true);
    expect(w27.isBoss).toBe(true);
    expect(w30.isBoss).toBe(true);

    const b24 = w24.groups.find((g) => g.archetype.startsWith('BOSS_'))!;
    const b27 = w27.groups.find((g) => g.archetype.startsWith('BOSS_'))!;
    expect(b24.archetype).not.toBe(b27.archetype);
    const expectedB24 = Math.round(
      Math.round(Math.round(ws.baseHp * Math.pow(ws.hpExp, 20) * ws.actHpMult[2]) * Math.pow(SPIRE_DATA.endless.hpGrowthPerFloor, 3)) *
        ws.bossHpMult,
    );
    expect(b24.hpPerUnit).toBe(expectedB24);
  });

  it('advances cleanly across non-boss and Boss endless floors without returning to VICTORY or SPIRE_MAP', () => {
    const state = makeAct3VictoryState(99);
    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);

    // Clear W22 (non-boss) -> W23 PLACE_5
    handleSpireWaveClear(state, openSpireRewardDraft);
    expect(state.wave).toBe(23);
    expect(state.spire!.endlessFloorsCleared).toBe(1);
    expect(state.phase).toBe('PLACE_5');
    assertInvariants(state);

    // Clear W23 (non-boss) -> W24 (Boss) PLACE_5
    handleSpireWaveClear(state, openSpireRewardDraft);
    expect(state.wave).toBe(24);
    expect(state.spire!.endlessFloorsCleared).toBe(2);
    expect(state.phase).toBe('PLACE_5');
    assertInvariants(state);

    // Clear W24 (Boss) -> REWARD with relic choices + Black Market shop
    handleSpireWaveClear(state, openSpireRewardDraft);
    expect(state.spire!.endlessFloorsCleared).toBe(3);
    expect(state.phase).toBe('REWARD');
    expect(state.rewardDraft?.shop).not.toBeNull();
    expect(state.rewardDraft?.relicOptions.length).toBeGreaterThan(0);

    // Picking a relic closes REWARD and advances directly to W25 PLACE_5
    const relicPick = state.rewardDraft!.relicOptions[0]!;
    expect(dispatchCommand(state, { type: 'PICK_REWARD_RELIC', relicId: relicPick })).toBe(true);
    expect(state.phase).toBe('PLACE_5');
    expect(state.wave).toBe(25);
    assertInvariants(state);
  });

  it('gracefully converts exhausted relic pool into bonus gold on endless Boss clear', () => {
    const state = makeAct3VictoryState(123);
    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    state.relics = [...getAvailableSpire2RelicIds(state, ['shared', 'school', 'boss'])];
    state.wave = 24;
    const prevGold = state.gold;

    handleSpireWaveClear(state, openSpireRewardDraft);
    expect(state.gold).toBeGreaterThanOrEqual(prevGold + 50);
    expect(state.phase).toBe('PLACE_5');
    expect(state.wave).toBe(25);
    assertInvariants(state);
  });

  it('spawns endless enemies with scaled armor and maintains bit-exact JSON round-trip determinism', () => {
    const state = makeAct3VictoryState(77);
    expect(dispatchCommand(state, { type: 'ENTER_ENDLESS_MODE' })).toBe(true);
    state.phase = 'PREP';
    expect(dispatchCommand(state, { type: 'START_WAVE' })).toBe(true);

    // Advance enough ticks to spawn first enemy on W22 (endlessFloor = 1 -> +armorPerFloor)
    stepSimulation(state, FIXED_DT * 30);
    expect(state.enemies.length).toBeGreaterThan(0);
    expect(state.enemies[0]!.baseArmor).toBeGreaterThanOrEqual(SPIRE_DATA.endless.armorPerFloor);

    const hBefore = hashState(state);
    const roundTripped = JSON.parse(JSON.stringify(state)) as GameState;
    expect(hashState(roundTripped)).toBe(hBefore);
    assertInvariants(roundTripped);
  });
});
