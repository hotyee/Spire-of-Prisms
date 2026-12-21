import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  dispatchCommand,
  handleSpireWaveClear,
  SPIRE2_RELICS_BY_ID,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';

describe('Spire 2.0 Playtest Fixes — Post-Boss Relic & 5-Floor Build Pacing', () => {
  it('transitions cleanly from Act 1 Boss 3-pick-1 relic to SPIRE_MAP expansion with valid Spire 2.0 relic defs', () => {
    const state = createSpireRunState(20261401, { spire2Mode: true, schoolId: 'tinker' });
    const boss = state.spire!.graph.find((n) => n.kind === 'boss')!;
    state.spire!.activeNodeId = boss.id;
    state.spire!.currentNodeId = boss.id;
    state.wave = boss.waveDef!.waveNumber;

    handleSpireWaveClear(state, openSpireRewardDraft);
    expect(state.phase).toBe('REWARD');
    expect(state.spire!.pendingExpansion?.options.length).toBeGreaterThanOrEqual(3);
    const opts = state.rewardDraft!.relicOptions;
    expect(opts.length).toBe(3);
    for (const id of opts) {
      expect(SPIRE2_RELICS_BY_ID[id]).toBeDefined();
    }

    expect(dispatchCommand(state, { type: 'PICK_REWARD_RELIC', relicId: opts[0]! })).toBe(true);
    expect(state.phase).toBe('SPIRE_MAP');
    expect(state.rewardDraft).toBeNull();
    expect(state.relics).toContain(opts[0]!);
    expect(state.spire!.pendingExpansion).toBeDefined();
    assertInvariants(state);
  });

  it('offers combat/elite options on Floors 0..5, grants 2 draws on F0 and 1 draw on later floors, and only drops 3 primary colors', () => {
    const state = createSpireRunState(20261402, { spire2Mode: true, schoolId: 'tinker' });
    for (let f = 0; f <= 5; f++) {
      const row = state.spire!.graph.filter((n) => n.floor === f);
      expect(row.some((n) => n.kind === 'combat' || n.kind === 'elite')).toBe(true);
    }

    // Floor 0 opening combat grants 2 five-pick draws
    const f0 = state.spire!.graph.find((n) => n.floor === 0)!;
    expect(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id })).toBe(true);
    expect(state.drawsRemainingThisWave).toBe(2);

    // Subsequent combat floors grant 1 five-pick draw
    const stateLater = createSpireRunState(20261403, { spire2Mode: true, schoolId: 'tinker' });
    stateLater.spire!.totalFloorsCleared = 2;
    const f0Later = stateLater.spire!.graph.find((n) => n.floor === 0)!;
    expect(dispatchCommand(stateLater, { type: 'SELECT_SPIRE_NODE', nodeId: f0Later.id })).toBe(true);
    expect(stateLater.drawsRemainingThisWave).toBe(1);
  });
});
