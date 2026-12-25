import { describe, expect, it } from 'vitest';
import {
  SPIRE2_EVENTS,
  SPIRE2_MARKET_REMOVE_REFUND,
  assertInvariants,
  copyTerraformCardInMarket,
  createSpireRunState,
  getMarketCopyCost,
  getMarketUpgradeCost,
  hashState,
  pickSpire2EventForNode,
  removeTerraformCardInMarket,
  resolveSpire2Campfire,
  resolveSpire2EventChoice,
  upgradeTerraformCardInMarket,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';

describe('Spire 2.0 M9-C: 14 dynamic events, market services & campfire 4-pick-1', () => {
  it('validates 14 unique events (8 shared + 6 school-highlighted) and isolates school events', () => {
    expect(SPIRE2_EVENTS.length).toBe(14);
    expect(new Set(SPIRE2_EVENTS.map((e) => e.id)).size).toBe(14);
    expect(SPIRE2_EVENTS.filter((e) => e.pool === 'shared').length).toBe(8);
    for (const sc of SCHOOL_IDS) {
      expect(SPIRE2_EVENTS.filter((e) => e.pool === 'school' && e.schoolId === sc).length).toBe(1);
    }

    // Never returns another school's exclusive event
    const s = createSpireRunState(42, { spire2Mode: true, schoolId: 'sculptor' });
    for (let i = 0; i < 40; i++) {
      const ev = pickSpire2EventForNode(s);
      if (ev.pool === 'school') {
        expect(ev.schoolId).toBe('sculptor');
      }
    }
  });

  it('resolves key Spire 2.0 events accurately including astrolabe rewriter & Sculptor stele', () => {
    const s = createSpireRunState(100, { spire2Mode: true, schoolId: 'sculptor' });
    s.gold = 100;
    expect(resolveSpire2EventChoice(s, 's2e_lightbreaker_scale', 0)).toBe(true);
    expect(s.maxHp).toBe(13);
    expect(s.relics.length).toBe(1);

    const handBefore = s.spire!.terraformHand.length;
    expect(resolveSpire2EventChoice(s, 's2e_astrolabe_rewriter', 0)).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(handBefore + 1);

    const steleHandBefore = s.spire!.terraformHand.length;
    expect(resolveSpire2EventChoice(s, 's2e_earth_awakening_stele', 0)).toBe(true);
    expect(s.spire!.terraformHand.slice(steleHandBefore).map((c) => c.slateId)).toEqual([
      'slate_bend',
      'slate_stasis',
    ]);
    assertInvariants(s);
  });

  it('supports Black Market copy, upgrade, and remove services with S2R-C10 & S2R-C05 scaling', () => {
    const s = createSpireRunState(200, { spire2Mode: true, schoolId: 'tinker' });
    s.gold = 200;
    const card = s.spire!.terraformHand.find((c) => c.kind !== 'checkpoint')!;
    const startHand = s.spire!.terraformHand.length;
    const startCharges = card.charges ?? 1;

    expect(getMarketCopyCost(s)).toBe(45);
    expect(getMarketUpgradeCost(s)).toBe(40);
    s.relics.push('S2R-C10'); // half-price copy
    expect(getMarketCopyCost(s)).toBe(23);

    expect(copyTerraformCardInMarket(s, card.uid)).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(startHand + 1);

    expect(upgradeTerraformCardInMarket(s, card.uid)).toBe(true);
    expect(card.charges).toBe(startCharges + 1);

    const goldBeforeRemove = s.gold;
    expect(removeTerraformCardInMarket(s, card.uid)).toBe(true);
    expect(s.gold).toBe(goldBeforeRemove + SPIRE2_MARKET_REMOVE_REFUND);
    expect(s.spire!.terraformHand.length).toBe(startHand);
    assertInvariants(s);
  });

  it('supports Campfire 4-pick-1 with S2R-B01 heal block and S2R-C06 bonus terrain card', () => {
    const s = createSpireRunState(300, { spire2Mode: true, schoolId: 'tinker' });
    s.hp = 8;
    expect(resolveSpire2Campfire(s, 'rest')).toBe(true);
    expect(s.hp).toBe(13);

    s.relics.push('S2R-B01', 'S2R-C06');
    expect(resolveSpire2Campfire(s, 'rest')).toBe(false); // blocked by Crown sigil
    const handBefore = s.spire!.terraformHand.length;
    expect(resolveSpire2Campfire(s, 'salvage')).toBe(true);
    // +1 bonus terrain card from S2R-C06
    expect(s.spire!.terraformHand.length).toBe(handBefore + 1);
    assertInvariants(s);
  });

  it('keeps Act 2/3 expansion rings clean with zero random landmarks', async () => {
    const { expandSpireBoardToAct } = await import('../../src/core/simulation');
    const s1 = createSpireRunState(400, { spire2Mode: true, schoolId: 'sculptor' });
    const s2 = createSpireRunState(400, { spire2Mode: true, schoolId: 'sculptor' });
    const beforeKeys = new Set(Object.entries(s1.tiles).filter(([, t]) => t !== 'void').map(([k]) => k));
    expect(expandSpireBoardToAct(s1, 2, 'ring')).toBe(true);
    expect(expandSpireBoardToAct(s2, 2, 'ring')).toBe(true);

    const addedEntries = Object.entries(s1.tiles).filter(([k, t]) => t !== 'void' && !beforeKeys.has(k));
    expect(addedEntries.length).toBeGreaterThan(0);
    expect(addedEntries.every(([, t]) => t === 'empty' || t === 'start' || t === 'goal')).toBe(true);
    expect(hashState(JSON.parse(JSON.stringify(s1)))).toBe(hashState(s1));
    assertInvariants(s1);
  });
});
