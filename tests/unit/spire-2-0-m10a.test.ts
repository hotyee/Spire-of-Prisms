import { describe, expect, it } from 'vitest';
import {
  PRIMARY_GEM_COLORS,
  SPIRE2_STARTING_HP,
  assertInvariants,
  copyTerraformCardInMarket,
  createSpireRunState,
  drawSpire2RelicChoices,
  expandSpireBoardToAct,
  getAvailablePoolColors,
  getAvailableSpire2RelicIds,
  hashState,
  isSpire2Mode,
  pickSpire2EventForNode,
  resolveSpire2Campfire,
  resolveSpire2EventChoice,
  upgradeTerraformCardInMarket,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';

describe('Spire 2.0 M10-A: End-to-end live cutover integration across all 4 schools', () => {
  it('runs a full Spire 2.0 loop (start -> relics -> event -> market -> campfire -> expansion landmarks -> save round-trip) for every school', () => {
    for (const schoolId of SCHOOL_IDS) {
      const s = createSpireRunState(20261220, { spire2Mode: true, schoolId });
      expect(isSpire2Mode(s)).toBe(true);
      expect(s.maxHp).toBe(SPIRE2_STARTING_HP);
      expect(getAvailablePoolColors(s)).toEqual(PRIMARY_GEM_COLORS);
      expect(s.spire!.orbitalChoices?.length).toBe(3);

      // Zero-dead-slot relic draft (12 shared + own school)
      expect(getAvailableSpire2RelicIds(s, ['shared', 'school']).length).toBe(
        s.schoolId === 'ember_mortar' || s.schoolId === 'volt_conductor' ? 15 : 17,
      );
      const relicPick = drawSpire2RelicChoices(s, 1, ['shared', 'school'])[0]!;
      s.relics.push(relicPick);

      // School-aware dynamic event
      const ev = pickSpire2EventForNode(s);
      if (ev.pool === 'school') expect(ev.schoolId).toBe(schoolId);
      expect(resolveSpire2EventChoice(s, ev.id, 1)).toBe(true);

      // Black Market copy + upgrade
      s.gold += 200;
      const firstCard = s.spire!.terraformHand[0]!;
      expect(copyTerraformCardInMarket(s, firstCard.uid)).toBe(true);
      expect(upgradeTerraformCardInMarket(s, firstCard.uid)).toBe(true);

      // Campfire 4-pick-1
      expect(resolveSpire2Campfire(s, 'salvage')).toBe(true);

      // Act 1 -> Act 2 expansion keeps board clean (no blocking landmarks), grants 2 terraform cards + 30G, refreshes orbital gates
      const handBeforeExp = s.spire!.terraformHand.length;
      const goldBeforeExp = s.gold;
      expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
      expect(s.spire!.act).toBe(2);
      expect(s.spire!.orbitalChoices?.length).toBe(3);
      const expectedAdded =
        s.schoolId === 'prism_lens' || s.schoolId === 'ember_mortar' || s.schoolId === 'volt_conductor' ? 4 : 3;
      expect(s.spire!.terraformHand.length).toBe(handBeforeExp + expectedAdded);
      expect(s.gold).toBe(goldBeforeExp + 30);

      assertInvariants(s);
      const rt = JSON.parse(JSON.stringify(s));
      expect(hashState(rt)).toBe(hashState(s));
    }
  });
});
