import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  resolveSpireCampfire,
  SPIRE2_MARKET_REMOVE_REFUND,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';

describe('Spire 2.0 M12 Polish — Market Services, Checkpoint Upgrade, Pool Cap & Dual Slates', () => {
  it('supports MARKET_COPY_CARD, MARKET_UPGRADE_CARD, and MARKET_REMOVE_CARD only in shop phase', () => {
    const state = createSpireRunState(20261201, { spire2Mode: true, schoolId: 'tinker' });
    const card = state.spire!.terraformHand[0]!;
    state.gold = 300;

    // Outside shop -> rejected safely
    expect(dispatchCommand(state, { type: 'MARKET_COPY_CARD', cardUid: card.uid })).toBe(false);

    openSpireRewardDraft(state, 'shop');
    const initialLen = state.spire!.terraformHand.length;
    expect(dispatchCommand(state, { type: 'MARKET_COPY_CARD', cardUid: card.uid })).toBe(true);
    expect(state.spire!.terraformHand.length).toBe(initialLen + 1);

    expect(dispatchCommand(state, { type: 'MARKET_UPGRADE_CARD', cardUid: card.uid })).toBe(true);
    expect(card.charges).toBe(2);

    const goldBeforeRm = state.gold;
    const copiedUid = state.spire!.terraformHand[state.spire!.terraformHand.length - 1]!.uid;
    expect(dispatchCommand(state, { type: 'MARKET_REMOVE_CARD', cardUid: copiedUid })).toBe(true);
    expect(state.gold).toBe(goldBeforeRm + SPIRE2_MARKET_REMOVE_REFUND);
    expect(state.spire!.terraformHand.length).toBe(initialLen);
    assertInvariants(state);
  });

  it('supports UPGRADE_CHECKPOINT (1 -> 2 -> 3) for 35G each and rejects beyond level 3', () => {
    const state = createSpireRunState(20261202, { spire2Mode: true, schoolId: 'tinker' });
    const cp = state.path[3]!;
    state.tiles[hexKey(cp)] = 'checkpoint';
    state.map.checkpoints.push(cp);
    state.gold = 100;

    expect(dispatchCommand(state, { type: 'UPGRADE_CHECKPOINT', coord: cp })).toBe(true);
    expect(state.checkpointLevels?.[hexKey(cp)]).toBe(2);
    expect(state.gold).toBe(65);

    expect(dispatchCommand(state, { type: 'UPGRADE_CHECKPOINT', coord: cp })).toBe(true);
    expect(state.checkpointLevels?.[hexKey(cp)]).toBe(3);
    expect(state.gold).toBe(30);

    // Already maxed -> rejected
    state.gold = 100;
    expect(dispatchCommand(state, { type: 'UPGRADE_CHECKPOINT', coord: cp })).toBe(false);
    expect(state.gold).toBe(100);
  });

  it('caps poolLevel at 4 in Spire 2.0 campfire upgrade_pool and grants +50G overflow', () => {
    const state = createSpireRunState(20261203, { spire2Mode: true, schoolId: 'tinker' });
    state.poolLevel = 4;
    state.gold = 50;
    state.spire!.pendingCampfire = true;

    expect(resolveSpireCampfire(state, 'upgrade_pool')).toBe(true);
    expect(state.poolLevel).toBe(4);
    expect(state.gold).toBe(100);
    assertInvariants(state);
  });

  it('filters out tower-only slates for Sculptor in Spire 2.0 and populates dual-mode descriptions', () => {
    const state = createSpireRunState(20261204, { spire2Mode: true, schoolId: 'sculptor' });
    for (let i = 0; i < 40; i++) {
      const c = createTerraformCard(state, 'slate');
      expect(c.slateId).not.toBe('slate_sniper');
      expect(c.slateId).not.toBe('slate_purity');
      expect(c.description).toContain('地形：');
    }
  });
});
