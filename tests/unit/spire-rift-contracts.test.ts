import { describe, expect, it } from 'vitest';
import {
  SPIRE2_FLOORS_PER_ACT,
  SPIRE_DATA,
  assertInvariants,
  createSpireRunState,
  deserializeState,
  generateSpireActGraph,
  getSelectableSpireNodeIds,
  getSpireActiveAffixBonuses,
  handleSpireWaveClear,
  hashState,
  selectSpireNode,
  serializeState,
} from '../../src/core/simulation';
import type { SpireNodeContract, Tower } from '../../src/core/types';

function makeTower(id: number, q: number, r: number, tier: 1 | 2 | 3 | 4 | 5 | 6 | 7): Tower {
  return {
    id,
    coord: { q, r },
    color: 'red',
    tier,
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

describe('Spire Rift Contracts (Option A PR-B)', () => {
  it('exposes validated contractRisks and contractRewards pools in SPIRE_DATA', () => {
    expect(SPIRE_DATA.contractRisks.length).toBeGreaterThanOrEqual(4);
    expect(SPIRE_DATA.contractRewards.length).toBeGreaterThanOrEqual(5);
    expect(new Set(SPIRE_DATA.contractRisks.map((r) => r.id)).size).toBe(SPIRE_DATA.contractRisks.length);
    expect(new Set(SPIRE_DATA.contractRewards.map((r) => r.id)).size).toBe(SPIRE_DATA.contractRewards.length);
  });

  it('generates deterministic 3-card floors, full connectivity, F1 calm, F4/F6 shop, and distinct contracts per floor', () => {
    const g1 = generateSpireActGraph(4242, 1, 0, SPIRE2_FLOORS_PER_ACT);
    const g2 = generateSpireActGraph(4242, 1, 0, SPIRE2_FLOORS_PER_ACT);
    expect(g1).toEqual(g2);

    for (let f = 0; f < SPIRE2_FLOORS_PER_ACT; f++) {
      const row = g1.filter((n) => n.floor === f);
      if (f === SPIRE2_FLOORS_PER_ACT - 1) {
        expect(row).toHaveLength(1);
        expect(row[0]!.kind).toBe('boss');
        expect(row[0]!.contract).toBeUndefined();
        continue;
      }

      expect(row).toHaveLength(3);
      const nextIds = g1.filter((n) => n.floor === f + 1).map((n) => n.id);
      for (const n of row) {
        expect(n.nextIds).toEqual(nextIds);
      }

      if (f === 0) {
        // Opening floor stays clean without gamble modifiers
        expect(row.every((n) => n.kind === 'combat' && !n.contract)).toBe(true);
      } else {
        const contracted = row.filter((n) => Boolean(n.contract));
        expect(contracted.length).toBeGreaterThanOrEqual(1);
        expect(contracted.length).toBeLessThanOrEqual(2);
        expect(new Set(contracted.map((n) => n.contract!.riskId)).size).toBe(contracted.length);
        expect(new Set(contracted.map((n) => n.contract!.rewardId)).size).toBe(contracted.length);
        for (const n of contracted) {
          expect((n.affixes?.length ?? 0)).toBeLessThanOrEqual(3);
        }
      }

      if (f === 3 || f === 5) {
        expect(row.some((n) => n.kind === 'shop')).toBe(true);
        expect(row.filter((n) => n.kind === 'shop').every((n) => !n.contract)).toBe(true);
      }
    }
  });

  it('applies active contract speedMult/armorBonus only during the contracted node and stays isolated', () => {
    const s = createSpireRunState(777, { schoolId: 'tinker' });
    const f1Node = s.spire!.graph.find((n) => n.floor === 1 && n.kind === 'combat')!;
    const f0Node = s.spire!.graph.find((n) => n.floor === 0)!;
    f1Node.affixes = [];
    f1Node.contract = {
      riskId: 'test_rush_armor',
      riskName: '急行重甲',
      riskLabel: '怪速 +15% · +8 護甲',
      speedMult: 1.15,
      hpMult: 1,
      armorBonus: 8,
      extraAffix: false,
      rewardId: 'bonus_gold',
      rewardLabel: '+35G',
      bonusGold: 35,
      bonusRerolls: 0,
      bonusSlate: 0,
      upgradeLowestTower: false,
      healHp: 0,
      fallbackGold: 0,
    };

    s.spire!.currentNodeId = f0Node.id;
    s.spire!.visitedNodeIds.push(f0Node.id);
    expect(getSelectableSpireNodeIds(s)).toHaveLength(3);
    expect(selectSpireNode(s, f1Node.id)).toBe(true);

    const activeBonus = getSpireActiveAffixBonuses(s);
    expect(activeBonus.speedMult).toBeCloseTo(1.15, 5);
    expect(activeBonus.armorBonus).toBe(8);

    // Switching to endless mode must ignore main-run contract modifiers
    s.endlessMode = true;
    const endlessBonus = getSpireActiveAffixBonuses(s);
    expect(endlessBonus.speedMult).toBe(1);
    expect(endlessBonus.armorBonus).toBe(0);
  });

  it('grants every contract reward type with proper cap/fallback rules on wave clear', () => {
    const clearWith = (contract: SpireNodeContract, setup?: (s: ReturnType<typeof createSpireRunState>) => void) => {
      const s = createSpireRunState(909, { schoolId: 'tinker' });
      const node = s.spire!.graph.find((n) => n.floor === 0)!;
      node.kind = 'combat';
      node.rewardKind = 'gold';
      node.contract = contract;
      s.spire!.activeNodeId = node.id;
      s.spire!.currentNodeId = node.id;
      s.spire!.visitedNodeIds.push(node.id);
      s.phase = 'COMBAT';
      s.gold = 100;
      s.hp = s.maxHp;
      s.waveStartHp = s.hp + 1; // avoid flawless bonuses
      if (setup) setup(s);
      const before = {
        gold: s.gold,
        rerolls: s.freeRerollsLeftThisMap,
        hand: s.spire!.terraformHand.length,
        hp: s.hp,
      };
      handleSpireWaveClear(s);
      return { s, before };
    };

    const baseGoldGain = SPIRE_DATA.spire2Economy.goldRewardBase + 1 * SPIRE_DATA.spire2Economy.goldRewardPerAct;
    const emptyBase: SpireNodeContract = {
      riskId: 'r',
      riskName: 'R',
      riskLabel: 'R',
      speedMult: 1,
      hpMult: 1,
      armorBonus: 0,
      extraAffix: false,
      rewardId: 'rw',
      rewardLabel: 'RW',
      bonusGold: 0,
      bonusRerolls: 0,
      bonusSlate: 0,
      upgradeLowestTower: false,
      healHp: 0,
      fallbackGold: 0,
    };

    const goldRes = clearWith({ ...emptyBase, bonusGold: 35 });
    expect(goldRes.s.gold).toBe(goldRes.before.gold + baseGoldGain + 35);

    const rerollRes = clearWith({ ...emptyBase, bonusRerolls: 1 });
    expect(rerollRes.s.freeRerollsLeftThisMap).toBe(rerollRes.before.rerolls + 1);

    const slateRes = clearWith({ ...emptyBase, bonusSlate: 1 });
    expect(slateRes.s.spire!.terraformHand.length).toBe(slateRes.before.hand + 1);

    const upgradeRes = clearWith({ ...emptyBase, upgradeLowestTower: true, fallbackGold: 30 }, (s) => {
      s.towers.push(makeTower(1, 10, 10, 2), makeTower(2, 11, 10, 4));
    });
    expect(upgradeRes.s.towers.find((t) => t.id === 1)!.tier).toBe(3);
    expect(upgradeRes.s.towers.find((t) => t.id === 2)!.tier).toBe(4);

    const upgradeFallback = clearWith({ ...emptyBase, upgradeLowestTower: true, fallbackGold: 30 });
    expect(upgradeFallback.s.gold).toBe(upgradeFallback.before.gold + baseGoldGain + 30);

    const healRes = clearWith({ ...emptyBase, healHp: 2, fallbackGold: 25 }, (s) => {
      s.hp = s.maxHp - 5;
      s.waveStartHp = s.hp + 1;
    });
    expect(healRes.s.hp).toBe(healRes.before.hp + 2);

    const healFallback = clearWith({ ...emptyBase, healHp: 2, fallbackGold: 25 });
    expect(healFallback.s.hp).toBe(healFallback.s.maxHp);
    expect(healFallback.s.gold).toBe(healFallback.before.gold + baseGoldGain + 25);
  });

  it('preserves bit-exact save/load round-trip with and without contract field', () => {
    const s = createSpireRunState(20261227, { schoolId: 'sculptor' });
    assertInvariants(s);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));

    // Simulate legacy save node without contract field
    for (const n of s.spire!.graph) {
      delete n.contract;
    }
    const legacyRestored = deserializeState(serializeState(s));
    expect(hashState(legacyRestored)).toBe(hashState(s));
    assertInvariants(legacyRestored);
  });
});
