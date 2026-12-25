import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  resolveSpireCampfire,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';

describe('Spire 2.0 M12 Polish — Market Services, Checkpoint Upgrade, Pool Cap & Dual Slates', () => {
  it('rejects retired MARKET_COPY_CARD, MARKET_UPGRADE_CARD, and MARKET_REMOVE_CARD even in shop phase', () => {
    const state = createSpireRunState(20261201, { spire2Mode: true, schoolId: 'tinker' });
    const card = state.spire!.terraformHand.find((c) => c.kind !== 'checkpoint')!;
    state.gold = 300;

    expect(dispatchCommand(state, { type: 'MARKET_COPY_CARD', cardUid: card.uid })).toBe(false);

    openSpireRewardDraft(state, 'shop');
    const initialLen = state.spire!.terraformHand.length;
    const goldBefore = state.gold;
    expect(dispatchCommand(state, { type: 'MARKET_COPY_CARD', cardUid: card.uid })).toBe(false);
    expect(dispatchCommand(state, { type: 'MARKET_UPGRADE_CARD', cardUid: card.uid })).toBe(false);
    expect(dispatchCommand(state, { type: 'MARKET_REMOVE_CARD', cardUid: card.uid })).toBe(false);
    expect(state.spire!.terraformHand.length).toBe(initialLen);
    expect(state.gold).toBe(goldBefore);
    expect(card.charges ?? 1).toBe(1);
    assertInvariants(state);
  });

  it('clamps poolLevel at 3 in Spire 2.0 campfire upgrade_pool and grants +50G overflow', () => {
    const state = createSpireRunState(20261203, { spire2Mode: true, schoolId: 'tinker' });
    state.poolLevel = 3;
    state.gold = 50;
    state.spire!.pendingCampfire = true;

    expect(resolveSpireCampfire(state, 'upgrade_pool')).toBe(true);
    expect(state.poolLevel).toBe(3);
    expect(state.gold).toBe(100);
    assertInvariants(state);
  });

  it('offers unified 11 zero-damage spatial slates to Sculptor without dual-mode descriptions', () => {
    const state = createSpireRunState(20261204, { spire2Mode: true, schoolId: 'sculptor' });
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const c = createTerraformCard(state, 'slate');
      expect(c.slateId).toBeTruthy();
      expect(c.description).not.toContain('地形：');
      seen.add(c.slateId!);
    }
    expect(seen.has('slate_sniper')).toBe(true);
    expect(seen.has('slate_purity')).toBe(true);
    expect(seen.has('slate_repulse')).toBe(true);
  });
});
