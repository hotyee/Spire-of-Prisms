import { describe, expect, it } from 'vitest';
import { dealDamageToEnemy, spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import { assertInvariants } from '../../src/core/invariants';
import {
  confirmBuildTower,
  createSpireRunState,
  demolishWall,
  deserializeState,
  extractTowerToGemBag,
  getExtractTowerCost,
  getFlawlessRelicExtraGold,
  getGoldenWeightInterest,
  handleSpireWaveClear,
  hashState,
  rerollShop,
  selectSpireNode,
  serializeState,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';
import { applyTerraformCard, createTerraformCard } from '../../src/core/terraform';
import type { Tower } from '../../src/core/types';

function addTower(id: number, q: number, r: number): Tower {
  return {
    id,
    coord: { q, r },
    color: 'red',
    tier: 1,
    overcharge: 0,
    elementSockets: [],
    ruleCoreIds: [],
    targeting: 'first',
    pinnedDir: null,
    pinnedHex: null,
    cooldown: 0,
    mergeHasteBonus: 0,
    totalDamage: 0,
    kills: 0,
    lastFireAngle: 0,
    lastFireTime: -99,
  };
}

describe('Spire 2.0 Economy Rebalance (PR-A)', () => {
  it('enforces S2R-C07 free demolish & free extract once per floor, resetting on next floor', () => {
    const state = createSpireRunState(20261601, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C07');
    state.phase = 'PREP';
    state.gold = 50;

    const w1 = state.path[3]!;
    const w2 = state.path[4]!;
    state.tiles[hexKey(w1)] = 'wall';
    state.tiles[hexKey(w2)] = 'wall';

    expect(demolishWall(state, w1)).toBe(true);
    expect(state.gold).toBe(50); // 1st demolish free
    expect(demolishWall(state, w2)).toBe(true);
    expect(state.gold).toBe(40); // 2nd demolish costs 10G

    const t1Coord = state.path[5]!;
    const t2Coord = state.path[6]!;
    state.tiles[hexKey(t1Coord)] = 'tower';
    state.tiles[hexKey(t2Coord)] = 'tower';
    state.towers.push(addTower(901, t1Coord.q, t1Coord.r), addTower(902, t2Coord.q, t2Coord.r));

    expect(getExtractTowerCost(state)).toBe(0);
    expect(extractTowerToGemBag(state, 901)).toBe(true);
    expect(state.gold).toBe(40); // 1st extract free
    expect(getExtractTowerCost(state)).toBe(15);
    expect(extractTowerToGemBag(state, 902)).toBe(true);
    expect(state.gold).toBe(25); // 2nd extract costs 15G

    // Reset on entering next floor
    state.phase = 'SPIRE_MAP';
    const nextNode = state.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(selectSpireNode(state, nextNode.id)).toBe(true);
    expect(state.demolishesThisFloor).toBe(0);
    expect(state.extractsThisFloor).toBe(0);
    expect(getExtractTowerCost(state)).toBe(0);
    assertInvariants(state);
  });

  it('enforces S2R-C02 +15G near-gate refund once per floor across towers and slates', () => {
    const state = createSpireRunState(20261602, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C02');
    state.phase = 'PLACE_5';
    state.gold = 20;

    const near1 = state.path[1]!;
    state.candidates = [0, 1, 2, 3, 4].map((i) => ({
      index: i,
      coord: i === 0 ? near1 : state.path[3 + i]!,
      color: 'red',
      tier: 1,
      locked: false,
    }));
    expect(confirmBuildTower(state, 0, false)).toBe(true);
    expect(state.gold).toBe(35); // +15G once
    expect(state.nearGateRefundsThisFloor).toBe(1);

    // 2nd near-gate slate on same floor should grant 0G
    const slateCard = createTerraformCard(state, 'slate', { slateId: 'slate_alchemy' });
    state.spire!.terraformHand.push(slateCard);
    expect(applyTerraformCard(state, slateCard.uid, state.path[2]!)).toBe(true);
    expect(state.gold).toBe(35);

    // Reset on next floor allows slate to trigger refund once
    state.phase = 'SPIRE_MAP';
    const nextNode = state.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat')!;
    expect(selectSpireNode(state, nextNode.id)).toBe(true);
    expect(state.nearGateRefundsThisFloor).toBe(0);
    const slateCard2 = createTerraformCard(state, 'slate', { slateId: 'slate_bend' });
    state.spire!.terraformHand.push(slateCard2);
    expect(applyTerraformCard(state, slateCard2.uid, state.path[1]!)).toBe(true);
    expect(state.gold).toBe(50);
    assertInvariants(state);
  });

  it('grants +1G per kill from slate_alchemy with no per-wave cap', () => {
    const state = createSpireRunState(20261603, { spire2Mode: true, schoolId: 'sculptor' });
    state.phase = 'COMBAT';
    const killHex = state.path[3]!;
    state.slates = { [hexKey(killHex)]: 'slate_alchemy' };
    state.gold = 0;

    for (let i = 0; i < 25; i++) {
      const e = spawnEnemy(state, 'GRUNT', 10, {
        x: 0,
        y: 0,
        path: [killHex],
        pathIndex: 0,
        progress: 0,
        currentHex: killHex,
      });
      dealDamageToEnemy(state, e, 100, { sourceTower: null, isTrueDamage: true });
    }
    // GRUNT rewardGold (1G) + slate_alchemy (+1G) = 2G per kill, uncapped
    expect(state.gold).toBe(50);
  });

  it('applies updated gold relic amounts and S2R-C11 zero bonus gold', () => {
    const state = createSpireRunState(20261604, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C05', 'S2R-C09', 'S2R-C10', 'S2R-C11');
    state.gold = 100;
    expect(getGoldenWeightInterest(state)).toBe(8);
    expect(getFlawlessRelicExtraGold(state)).toBe(8);

    // S2R-C10 refunds +6G on slate placement
    const card = createTerraformCard(state, 'slate', { slateId: 'slate_alchemy' });
    state.spire!.terraformHand.push(card);
    expect(applyTerraformCard(state, card.uid, state.path[4]!)).toBe(true);
    expect(state.gold).toBe(106);

    // S2R-C11 gives +1 maxHp and +0G bonus on elite kill
    state.phase = 'COMBAT';
    const hpBefore = state.maxHp;
    const herald = spawnEnemy(state, 'HERALD', 10);
    const goldBefore = state.gold;
    dealDamageToEnemy(state, herald, 100, { sourceTower: null, isTrueDamage: true });
    expect(state.maxHp).toBe(hpBefore + 1);
    expect(state.gold).toBe(goldBefore + herald.rewardGold);

    // Flawless clear grants base flawless (8) + S2R-C09 (8) + S2R-C05 interest (8) = +24G
    const clearGoldBefore = state.gold;
    state.waveStartHp = state.hp;
    const combatNode = state.spire!.graph.find((n) => n.kind === 'combat')!;
    state.spire!.activeNodeId = combatNode.id;
    handleSpireWaveClear(state);
    expect(state.gold).toBe(clearGoldBefore + 8 + 8 + 8);
  });

  it('aligns Black Market prices with flat non-escalating rerolls and preserves save round-trip', () => {
    const s0 = createSpireRunState(20261605, { spire2Mode: true, schoolId: 'tinker', ascension: 0 });
    s0.gold = 500;
    openSpireRewardDraft(s0, 'shop');
    const relic0 = s0.rewardDraft!.shop!.items.find((i) => i.kind === 'relic')!;
    const slates0 = s0.rewardDraft!.shop!.items.filter((i) => i.kind === 'terraform');
    expect(relic0.price).toBe(150);
    expect(slates0.map((i) => i.price)).toEqual([75, 65]);
    expect(s0.rewardDraft!.shop!.rerollCost).toBe(25);
    expect(rerollShop(s0)).toBe(true);
    expect(s0.rewardDraft!.shop!.rerollCost).toBe(25);

    const s4 = createSpireRunState(20261605, { spire2Mode: true, schoolId: 'tinker', ascension: 4 });
    openSpireRewardDraft(s4, 'shop');
    const relic4 = s4.rewardDraft!.shop!.items.find((i) => i.kind === 'relic')!;
    expect(relic4.price).toBe(180);

    s0.extractsThisFloor = 1;
    s0.nearGateRefundsThisFloor = 1;
    const restored = deserializeState(serializeState(s0));
    expect(hashState(restored)).toBe(hashState(s0));
    assertInvariants(restored);
  });
});
