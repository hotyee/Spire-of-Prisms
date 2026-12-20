import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  confirmBuildTower,
  createSpireRunState,
  demolishWall,
  handleSpireWaveClear,
} from '../../src/core/simulation';

describe('Spire 2.0 M14 Audit Polish — Remaining Relic Passives & Consistency', () => {
  it('makes demolishWall free (0G) with S2R-C07 in Spire 2.0', () => {
    const state = createSpireRunState(20261501, { spire2Mode: true, schoolId: 'tinker' });
    state.phase = 'PREP';
    state.relics.push('S2R-C07');
    const target = state.path[3]!;
    state.tiles[hexKey(target)] = 'wall';
    state.gold = 50;

    expect(demolishWall(state, target)).toBe(true);
    expect(state.gold).toBe(50);
    expect(state.tiles[hexKey(target)]).toBe('empty');
  });

  it('refunds 15G with S2R-C02 near gates and grants +0.2 mergeHasteBonus with S2R-R04 after >=2 chains', () => {
    const state = createSpireRunState(20261502, { spire2Mode: true, schoolId: 'resonance' });
    state.relics.push('S2R-C02', 'S2R-R04');
    state.phase = 'PLACE_5';
    state.resonanceChainsThisWave = 2;
    state.gold = 20;
    const nearStart = state.path[1]!;
    state.candidates = [0, 1, 2, 3, 4].map((i) => ({
      index: i,
      coord: i === 0 ? nearStart : state.path[3 + i]!,
      color: 'red',
      tier: 1,
      locked: false,
    }));

    expect(confirmBuildTower(state, 0, false)).toBe(true);
    expect(state.gold).toBe(35); // +15G refund from S2R-C02
    expect(state.towers[0]!.mergeHasteBonus).toBeCloseTo(0.2, 5);
  });

  it('grants +1 free reroll on even flawless clear with S2R-T03', () => {
    const state = createSpireRunState(20261503, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-T03');
    state.spire!.totalFloorsCleared = 1; // will become 2 on clear
    state.waveStartHp = state.hp;
    const prevFree = state.freeRerollsLeftThisMap;
    const combatNode = state.spire!.graph.find((n) => n.kind === 'combat')!;
    state.spire!.activeNodeId = combatNode.id;

    handleSpireWaveClear(state);
    expect(state.freeRerollsLeftThisMap).toBe(prevFree + 1);
  });
});
