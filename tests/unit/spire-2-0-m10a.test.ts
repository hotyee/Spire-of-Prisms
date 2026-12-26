import { describe, expect, it } from 'vitest';
import {
  PRIMARY_GEM_COLORS,
  SPIRE2_STARTING_HP,
  assertInvariants,
  createSpireRunState,
  drawSpire2RelicChoices,
  expandSpireBoardToAct,
  getAvailablePoolColors,
  getAvailableSpire2RelicIds,
  hashState,
  isSpire2Mode,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';

describe('Spire 2.0 M10-A: End-to-end live cutover integration across all 6 schools', () => {
  it('runs a full Spire 2.0 loop (start -> relics -> expansion -> save round-trip) for every school', () => {
    for (const schoolId of SCHOOL_IDS) {
      const s = createSpireRunState(20261220, { spire2Mode: true, schoolId });
      expect(isSpire2Mode(s)).toBe(true);
      expect(s.maxHp).toBe(SPIRE2_STARTING_HP);
      expect(getAvailablePoolColors(s)).toEqual(PRIMARY_GEM_COLORS);

      // Zero-dead-slot relic draft (20 shared + 5 own school)
      expect(getAvailableSpire2RelicIds(s, ['shared', 'school']).length).toBe(25);
      const relicPick = drawSpire2RelicChoices(s, 1, ['shared', 'school'])[0]!;
      s.relics.push(relicPick);

      // Act 1 -> Act 2 expansion keeps board clean (no blocking landmarks), grants terraform cards
      const handBeforeExp = s.spire!.terraformHand.length;
      const goldBeforeExp = s.gold;
      expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
      expect(s.spire!.act).toBe(2);
      const expectedAdded =
        s.schoolId === 'prism_lens' || s.schoolId === 'ember_mortar' || s.schoolId === 'volt_conductor' ? 4 : 3;
      expect(s.spire!.terraformHand.length).toBe(handBeforeExp + expectedAdded);
      expect(s.gold).toBe(goldBeforeExp);

      assertInvariants(s);
      const rt = JSON.parse(JSON.stringify(s));
      expect(hashState(rt)).toBe(hashState(s));
    }
  });
});
