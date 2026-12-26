import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  buyShopItem,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  generateSpireActGraph,
  getBlackMarketSlatePriceMult,
  getSpire2ShopHealAmount,
  isShopHealBlocked,
  selectSpireNode,
  serializeState,
  SPIRE2_FLOORS_PER_ACT,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';

describe('Spire 2.0 4-Node Map Streamlining', () => {
  it('generates strictly combat, elite, shop, and boss nodes across 30 seeds x 3 Acts', () => {
    const allowed = new Set(['combat', 'elite', 'shop', 'boss']);
    for (let seed = 1; seed <= 30; seed++) {
      for (const act of [1, 2, 3] as const) {
        const graph = generateSpireActGraph(seed * 97, act, 0, SPIRE2_FLOORS_PER_ACT);
        expect(graph.length).toBeGreaterThan(0);
        for (const node of graph) {
          expect(allowed.has(node.kind)).toBe(true);
        }
        expect(graph.some((n) => n.kind === 'shop')).toBe(true);
        expect(graph.some((n) => n.kind === 'boss')).toBe(true);
      }
    }
  });

  it('rejects retired shrine, event, and campfire nodes in selectSpireNode', () => {
    for (const kind of ['shrine', 'event', 'campfire'] as const) {
      const state = createSpireRunState(20261225, { schoolId: 'tinker' });
      const f0 = state.spire!.graph.find((n) => n.floor === 0)!;
      f0.kind = kind;
      expect(selectSpireNode(state, f0.id, openSpireRewardDraft)).toBe(false);
      expect(state.phase).toBe('SPIRE_MAP');
      expect(state.spire!.totalFloorsCleared).toBe(0);
    }
  });

  it('rejects retired MARKET_COPY_CARD, MARKET_UPGRADE_CARD, and MARKET_REMOVE_CARD commands', () => {
    const state = createSpireRunState(20261226, { schoolId: 'tinker' });
    state.gold = 500;
    const card = state.spire!.terraformHand.find((c) => c.kind !== 'checkpoint')!;
    openSpireRewardDraft(state, 'shop');

    const asCmd = (payload: Record<string, unknown>) =>
      payload as unknown as Parameters<typeof dispatchCommand>[1];
    expect(dispatchCommand(state, asCmd({ type: 'MARKET_COPY_CARD', cardUid: card.uid }))).toBe(false);
    expect(dispatchCommand(state, asCmd({ type: 'MARKET_UPGRADE_CARD', cardUid: card.uid }))).toBe(false);
    expect(dispatchCommand(state, asCmd({ type: 'MARKET_REMOVE_CARD', cardUid: card.uid }))).toBe(false);
  });

  it('applies +5 / +3 (A3+) Black Market repair heal and blocks it under S2R-B01', () => {
    const s2 = createSpireRunState(20261227, { schoolId: 'tinker', ascension: 2 });
    s2.gold = 300;
    s2.hp = 6;
    expect(getSpire2ShopHealAmount(s2)).toBe(5);
    openSpireRewardDraft(s2, 'shop');
    const healIdx2 = s2.rewardDraft!.shop!.items.findIndex((i) => i.kind === 'heal');
    expect(healIdx2).toBeGreaterThanOrEqual(0);
    expect(buyShopItem(s2, healIdx2)).toBe(true);
    expect(s2.hp).toBe(11);

    const s3 = createSpireRunState(20261227, { schoolId: 'tinker', ascension: 3 });
    s3.gold = 300;
    s3.hp = 6;
    expect(getSpire2ShopHealAmount(s3)).toBe(3);
    openSpireRewardDraft(s3, 'shop');
    const healIdx3 = s3.rewardDraft!.shop!.items.findIndex((i) => i.kind === 'heal');
    expect(buyShopItem(s3, healIdx3)).toBe(true);
    expect(s3.hp).toBe(9);

    const sb = createSpireRunState(20261227, { schoolId: 'tinker', ascension: 0 });
    sb.gold = 300;
    sb.hp = 6;
    sb.relics.push('S2R-B01');
    expect(isShopHealBlocked(sb)).toBe(true);
    openSpireRewardDraft(sb, 'shop');
    const healIdxB = sb.rewardDraft!.shop!.items.findIndex((i) => i.kind === 'heal');
    expect(buyShopItem(sb, healIdxB)).toBe(false);
    expect(sb.hp).toBe(6);
  });

  it('grants bonus spatial slate on Black Market entry with S2R-C06 and halves slate prices with S2R-C10', () => {
    const sc = createSpireRunState(20261228, { schoolId: 'tinker', ascension: 0 });
    sc.relics.push('S2R-C06');
    const f0 = sc.spire!.graph.find((n) => n.floor === 0)!;
    f0.kind = 'shop';
    const handBefore = sc.spire!.terraformHand.length;
    expect(selectSpireNode(sc, f0.id, openSpireRewardDraft)).toBe(true);
    expect(sc.spire!.terraformHand.length).toBe(handBefore + 1);
    assertInvariants(sc);

    const sBase = createSpireRunState(20261229, { schoolId: 'tinker', ascension: 0 });
    openSpireRewardDraft(sBase, 'shop');
    const basePrices = sBase.rewardDraft!.shop!.items
      .filter((i) => i.kind === 'terraform')
      .map((i) => i.price);

    const s10 = createSpireRunState(20261229, { schoolId: 'tinker', ascension: 0 });
    s10.relics.push('S2R-C10');
    expect(getBlackMarketSlatePriceMult(s10)).toBe(0.5);
    openSpireRewardDraft(s10, 'shop');
    const s10Slates = s10.rewardDraft!.shop!.items.filter((i) => i.kind === 'terraform');
    expect(s10Slates.length).toBe(basePrices.length + 1);
    expect(s10Slates[0]!.price).toBe(Math.round(75 * 0.5));
    expect(s10Slates[s10Slates.length - 1]!.price).toBe(Math.round(65 * 0.5));

    // Stacks with A4 +20% surcharge
    const s10a4 = createSpireRunState(20261229, { schoolId: 'tinker', ascension: 4 });
    s10a4.relics.push('S2R-C10');
    openSpireRewardDraft(s10a4, 'shop');
    const s10a4Slates = s10a4.rewardDraft!.shop!.items.filter((i) => i.kind === 'terraform');
    expect(s10a4Slates[0]!.price).toBe(Math.round(75 * 0.5 * 1.2));
    expect(s10a4Slates[s10a4Slates.length - 1]!.price).toBe(Math.round(65 * 0.5 * 1.2));
  });

  it('migrates legacy saves containing retired nodes and pending modals cleanly to shop', () => {
    const state = createSpireRunState(20261230, { schoolId: 'tinker' });
    state.spire!.graph[0]!.kind = 'shrine';
    state.spire!.graph[1]!.kind = 'event';
    state.spire!.graph[2]!.kind = 'campfire';
    const rawSpire = state.spire as unknown as Record<string, unknown>;
    rawSpire.pendingCampfire = true;
    rawSpire.pendingEventId = 'shattered_obelisk';
    rawSpire.pendingSpire2EventId = 's2e_forgotten_anvil';
    rawSpire.pendingShrineChoices = [state.spire!.terraformHand[2]!];

    const restored = deserializeState(serializeState(state));
    const restoredRaw = restored.spire as unknown as Record<string, unknown>;
    expect(restored.spire!.graph[0]!.kind).toBe('shop');
    expect(restored.spire!.graph[1]!.kind).toBe('shop');
    expect(restored.spire!.graph[2]!.kind).toBe('shop');
    expect(restoredRaw.pendingCampfire).toBeUndefined();
    expect(restoredRaw.pendingEventId).toBeUndefined();
    expect(restoredRaw.pendingSpire2EventId).toBeUndefined();
    expect(restoredRaw.pendingShrineChoices).toBeUndefined();
    assertInvariants(restored);
  });
});
