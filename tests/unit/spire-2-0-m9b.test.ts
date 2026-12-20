import { describe, expect, it } from 'vitest';
import {
  applyResonanceCoreBuff,
  assertInvariants,
  createSpireRunState,
  getExtraCheckpointTrueDmgPct,
  getMirrorDualHitTrueDmg,
  getMirrorEchoDmgMultWithRelic,
  getMirrorEchoInheritRatio,
  getMirrorWallVulnBonus,
  getPrimaryIndexBonuses,
  getResonanceChainCapWithRelic,
  getResonanceChainGold,
  getResonanceEmptyRerollRefund,
  getResonanceRerollTaxMultWithRelic,
  getRulerDamageMult,
  getSculptorBossBurnPctWithRelic,
  getSculptorDraftChoiceCountWithRelic,
  getSculptorResonanceCapWithRelic,
  getSculptorResonancePerStackWithRelic,
  getSelfMirrorBonuses,
  getSketchFreeDemolishPerFloor,
  getSketchMeltBonusGold,
  getTitanForgeAntiHealSec,
  hasAllThreePrimaries,
  hasTerrainSpreadRelic,
  isSelfMirrorAxisTower,
  rollResonanceDieTierBoost,
  shouldGrantMemoReward,
  upgradeLowestTierTower,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import type { GemColor, GemTier, Tower } from '../../src/core/types';

function makeTower(id: number, q: number, r: number, color: GemColor, tier: GemTier = 1): Tower {
  return {
    id,
    coord: { q, r },
    color,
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

describe('Spire 2.0 M9-B: 20 school-specific relics (4 schools x 5)', () => {
  it('evaluates all 5 Tinker relics (S2R-T01..T05)', () => {
    const s = createSpireRunState(1, { spire2Mode: true, schoolId: 'tinker' });
    const c = getSpireCenter();
    s.relics.push('S2R-T01', 'S2R-T02', 'S2R-T03', 'S2R-T04', 'S2R-T05');
    s.map.checkpoints.push(c);
    expect(getRulerDamageMult(s)).toBeCloseTo(1.08);
    expect(getSketchFreeDemolishPerFloor(s)).toBe(2);
    expect(getSketchMeltBonusGold(s)).toBe(6);
    expect(shouldGrantMemoReward(s, 1)).toBe(false);
    expect(shouldGrantMemoReward(s, 2)).toBe(true);

    s.towers.push(makeTower(1, c.q, c.r, 'red', 2), makeTower(2, c.q + 1, c.r, 'yellow', 1));
    expect(hasAllThreePrimaries(s)).toBe(false);
    s.towers.push(makeTower(3, c.q - 1, c.r, 'blue', 3));
    expect(hasAllThreePrimaries(s)).toBe(true);
    expect(getPrimaryIndexBonuses(s)).toEqual({ haste: 0.18, damage: 0.12 });

    const upgraded = upgradeLowestTierTower(s);
    expect(upgraded?.id).toBe(2);
    expect(upgraded?.tier).toBe(2);
  });

  it('evaluates all 5 Mirror relics (S2R-M01..M05)', () => {
    const s = createSpireRunState(2, { spire2Mode: true, schoolId: 'mirror' });
    const c = getSpireCenter();
    expect(getMirrorEchoDmgMultWithRelic(s)).toBe(0.45);
    s.relics.push('S2R-M01', 'S2R-M02', 'S2R-M03', 'S2R-M04', 'S2R-M05');
    expect(getMirrorEchoDmgMultWithRelic(s)).toBe(0.65);

    const axisTower = makeTower(1, c.q, c.r, 'blue', 2);
    const sideTower = makeTower(2, c.q + 1, c.r, 'red', 2);
    expect(isSelfMirrorAxisTower(s, axisTower)).toBe(true);
    expect(getSelfMirrorBonuses(s, axisTower)).toEqual({ dmgMult: 1.35, rangeBonus: 1 });
    expect(isSelfMirrorAxisTower(s, sideTower)).toBe(false);
    expect(getMirrorDualHitTrueDmg(s, 100)).toBe(30);
    expect(getMirrorWallVulnBonus(s, 5)).toBeCloseTo(0.3); // capped at 3
    expect(getMirrorEchoInheritRatio(s)).toBe(0.5);
    assertInvariants(s);
  });

  it('evaluates all 5 Resonance relics (S2R-R01..R05)', () => {
    const s = createSpireRunState(3, { spire2Mode: true, schoolId: 'resonance' });
    expect(getResonanceChainCapWithRelic(s)).toBe(3);
    expect(getResonanceRerollTaxMultWithRelic(s)).toBe(1.5);

    s.relics.push('S2R-R01', 'S2R-R02', 'S2R-R03', 'S2R-R04', 'S2R-R05');
    expect(getResonanceChainCapWithRelic(s)).toBe(5);
    expect(getResonanceChainGold(s)).toBe(8);
    expect(getResonanceEmptyRerollRefund(s, 25)).toBe(12);
    expect(getResonanceRerollTaxMultWithRelic(s)).toBe(1.25);

    const t = makeTower(1, 5, 5, 'yellow', 2);
    s.resonanceChainsThisWave = 1;
    expect(applyResonanceCoreBuff(s, t)).toBe(false);
    s.resonanceChainsThisWave = 2;
    expect(applyResonanceCoreBuff(s, t)).toBe(true);
    expect(t.mergeHasteBonus).toBeCloseTo(0.2);

    // Deterministic roll check
    const sA = createSpireRunState(999, { spire2Mode: true, schoolId: 'resonance' });
    const sB = createSpireRunState(999, { spire2Mode: true, schoolId: 'resonance' });
    sA.relics.push('S2R-R05');
    sB.relics.push('S2R-R05');
    expect(rollResonanceDieTierBoost(sA)).toBe(rollResonanceDieTierBoost(sB));
  });

  it('evaluates all 5 Sculptor relics (S2R-S01..S05)', () => {
    const s = createSpireRunState(4, { spire2Mode: true, schoolId: 'sculptor' });
    expect(getSculptorResonanceCapWithRelic(s)).toBe(20);
    expect(getSculptorResonancePerStackWithRelic(s)).toBe(0.25);
    expect(getSculptorBossBurnPctWithRelic(s)).toBe(0.03);
    expect(getSculptorDraftChoiceCountWithRelic(s)).toBe(3);

    s.relics.push('S2R-S01', 'S2R-S02', 'S2R-S03', 'S2R-S04', 'S2R-S05');
    expect(getSculptorResonanceCapWithRelic(s)).toBe(35);
    expect(getSculptorResonancePerStackWithRelic(s)).toBe(0.3);
    expect(hasTerrainSpreadRelic(s)).toBe(true);
    expect(getExtraCheckpointTrueDmgPct(s, 1)).toBe(0);
    expect(getExtraCheckpointTrueDmgPct(s, 2)).toBe(0.04);
    expect(getSculptorBossBurnPctWithRelic(s)).toBe(0.05);
    expect(getTitanForgeAntiHealSec(s)).toBe(2);
    expect(getSculptorDraftChoiceCountWithRelic(s)).toBe(4);
    assertInvariants(s);
  });
});
