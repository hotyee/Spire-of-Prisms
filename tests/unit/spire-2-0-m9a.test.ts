import { describe, expect, it } from 'vitest';
import {
  SPIRE2_RELICS,
  SPIRE2_RELICS_BY_ID,
  applyEclipseSpecimenOnKill,
  applyShattererOathImmediate,
  applyShattererOathOnWaveClear,
  assertInvariants,
  createSpireRunState,
  drawSpire2RelicChoices,
  getAvailableSpire2RelicIds,
  getBlackMarketExtraSlateCount,
  getBlackMarketPriceMult,
  getCopyCardPriceMult,
  getCrownFloorStartGold,
  getFlawlessRelicExtraGold,
  getGoldenWeightInterest,
  getOmniprismEnemyArmorBonus,
  getOuterRingEffectMult,
  getSharpTurnVulnBonus,
  getSpire2ExpansionOptionCount,
  getSundialAltarSlateMult,
  getSundialEnemySpeedMult,
  getSundialSlateCooldownMult,
  hasOmniprismSigil,
  hashState,
  isCampfireHealBlocked,
  isNearGateBonusRange,
  isShopHealBlocked,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';

describe('Spire 2.0 M9-A: 36 zero-dead-slot relic pool, 12 shared relics & 4 Boss sigils', () => {
  it('validates 42 unique relics (12 shared + 4x5 + 2x3 new school + 4 boss)', () => {
    expect(SPIRE2_RELICS.length).toBe(42);
    expect(new Set(SPIRE2_RELICS.map((r) => r.id)).size).toBe(42);
    expect(SPIRE2_RELICS.filter((r) => r.pool === 'shared').length).toBe(12);
    expect(SPIRE2_RELICS.filter((r) => r.pool === 'boss').length).toBe(4);
    for (const sc of SCHOOL_IDS) {
      const expected = sc === 'ember_mortar' || sc === 'volt_conductor' ? 3 : 5;
      expect(SPIRE2_RELICS.filter((r) => r.pool === 'school' && r.schoolId === sc).length).toBe(expected);
    }
  });

  it('strictly filters out other schools relics and owned relics (zero cross-contamination)', () => {
    for (const sc of SCHOOL_IDS) {
      const s = createSpireRunState(111, { spire2Mode: true, schoolId: sc });
      const pool = getAvailableSpire2RelicIds(s, ['shared', 'school']);
      expect(pool.length).toBe(sc === 'ember_mortar' || sc === 'volt_conductor' ? 15 : 17); // 12 shared + own school
      for (const id of pool) {
        const def = SPIRE2_RELICS_BY_ID[id]!;
        if (def.pool === 'school') {
          expect(def.schoolId).toBe(sc);
        }
      }
      // Owned exclusion
      s.relics.push(pool[0]!);
      expect(getAvailableSpire2RelicIds(s, ['shared', 'school'])).not.toContain(pool[0]!);
    }

    const b = createSpireRunState(222, { spire2Mode: true, schoolId: 'sculptor' });
    const bossPool = getAvailableSpire2RelicIds(b, ['boss']);
    expect(bossPool.length).toBe(4);
    expect(bossPool.every((id) => SPIRE2_RELICS_BY_ID[id]!.pool === 'boss')).toBe(true);
  });

  it('draws relic choices deterministically', () => {
    const s1 = createSpireRunState(333, { spire2Mode: true, schoolId: 'prism_lens' });
    const s2 = createSpireRunState(333, { spire2Mode: true, schoolId: 'prism_lens' });
    expect(drawSpire2RelicChoices(s1, 3)).toEqual(drawSpire2RelicChoices(s2, 3));
    expect(hashState(JSON.parse(JSON.stringify(s1)))).toBe(hashState(s1));
  });

  it('evaluates all 12 shared relic helpers accurately', () => {
    const s = createSpireRunState(444, { spire2Mode: true, schoolId: 'tinker' });
    expect(getSharpTurnVulnBonus(s, 3)).toBe(0);
    s.relics.push('S2R-C01', 'S2R-C02', 'S2R-C03', 'S2R-C05', 'S2R-C09', 'S2R-C10', 'S2R-C11', 'S2R-C12');

    expect(getSharpTurnVulnBonus(s, 3)).toBeCloseTo(0.54);
    expect(getSharpTurnVulnBonus(s, 9)).toBeCloseTo(0.9); // capped at 5
    expect(isNearGateBonusRange(s, s.map.start)).toBe(true);
    expect(getSpire2ExpansionOptionCount(s)).toBe(4);

    s.gold = 59;
    expect(getGoldenWeightInterest(s)).toBe(0);
    s.gold = 60;
    expect(getGoldenWeightInterest(s)).toBe(8);
    expect(getBlackMarketPriceMult(s)).toBe(1);
    expect(getFlawlessRelicExtraGold(s)).toBe(8);
    expect(getCopyCardPriceMult(s)).toBe(0.5);
    expect(getBlackMarketExtraSlateCount(s)).toBe(1);
    expect(getOuterRingEffectMult(s, true)).toBeCloseTo(1.25);
    expect(getOuterRingEffectMult(s, false)).toBe(1);

    const hpBefore = s.maxHp;
    const goldBefore = s.gold;
    expect(applyEclipseSpecimenOnKill(s, true, 0)).toBe(true);
    expect(s.maxHp).toBe(hpBefore + 1);
    expect(s.gold).toBe(goldBefore);
    expect(applyEclipseSpecimenOnKill(s, true, 6)).toBe(false); // capped at +6
    assertInvariants(s);
  });

  it('evaluates all 4 chapter Boss sigils accurately', () => {
    const s = createSpireRunState(555, { spire2Mode: true, schoolId: 'sculptor' });
    expect(getCrownFloorStartGold(s)).toBe(0);
    expect(isCampfireHealBlocked(s)).toBe(false);
    expect(isShopHealBlocked(s)).toBe(false);
    expect(hasOmniprismSigil(s)).toBe(false);

    s.relics.push('S2R-B01', 'S2R-B02', 'S2R-B03', 'S2R-B04');
    expect(getCrownFloorStartGold(s)).toBe(35);
    expect(isCampfireHealBlocked(s)).toBe(true);
    expect(isShopHealBlocked(s)).toBe(true);
    expect(getSundialAltarSlateMult(s)).toBeCloseTo(1.4);
    expect(getSundialSlateCooldownMult(s)).toBeCloseTo(0.8);
    expect(getSundialEnemySpeedMult(s)).toBeCloseTo(1.18);
    expect(hasOmniprismSigil(s)).toBe(true);
    expect(getOmniprismEnemyArmorBonus(s)).toBe(12);

    const maxBefore = s.maxHp;
    applyShattererOathImmediate(s);
    expect(s.maxHp).toBe(maxBefore - 3);
    s.hp = 5;
    applyShattererOathOnWaveClear(s);
    expect(s.hp).toBe(7);
    assertInvariants(s);
  });
});
