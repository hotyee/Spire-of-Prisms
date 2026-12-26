import { describe, expect, it } from 'vitest';
import {
  SCHOOL_DEFS,
  SCHOOL_IDS,
  applyTinkerActBonus,
  assertInvariants,
  checkInvariants,
  createSpireRunState,
  getActiveSchoolId,
  normalizeSchoolId,
} from '../../src/core/simulation';
import { hexKey } from '../../src/core/hex';

describe('Spire M7-A: School identity & legacy Lord ID mapping', () => {
  it('defines all 6 redesigned schools with distinct metadata (prism_lens replaces mirror, ember_mortar + volt_conductor added)', () => {
    expect(SCHOOL_IDS).toEqual([
      'tinker',
      'ember_mortar',
      'volt_conductor',
      'prism_lens',
      'prism_weaver',
      'sculptor',
    ]);
    const names = new Set(SCHOOL_IDS.map((id) => SCHOOL_DEFS[id].name));
    expect(names.size).toBe(6);
  });

  it('maps legacy Lord IDs and retired mirror ID safely to active SchoolIds', () => {
    expect(normalizeSchoolId('architect')).toBe('tinker');
    expect(normalizeSchoolId('geometer')).toBe('prism_lens');
    expect(normalizeSchoolId('mirror')).toBe('prism_lens');
    expect(normalizeSchoolId('prism_lens')).toBe('prism_lens');
    expect(normalizeSchoolId('gambler')).toBe('prism_weaver');
    expect(normalizeSchoolId('alchemist')).toBe('sculptor');
    expect(normalizeSchoolId('unknown')).toBe('tinker');
    expect(normalizeSchoolId(null)).toBe('tinker');

    const s = createSpireRunState(42, { schoolId: 'prism_lens' });
    expect(getActiveSchoolId(s)).toBe('prism_lens');
    assertInvariants(s);
  });
});

describe('Spire M7-A: Tinker baseline bonus', () => {
  it('grants +1 free reroll at run start and +2 on Act expansion (no extra checkpoint card under 1-per-Act rule)', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'tinker';
    const prevRerolls = s.freeRerollsLeftThisMap;
    const prevHand = s.spire!.terraformHand.length;
    applyTinkerActBonus(s, true);
    expect(s.freeRerollsLeftThisMap).toBe(prevRerolls + 1);
    expect(s.spire!.terraformHand.length).toBe(prevHand);
    applyTinkerActBonus(s, false);
    expect(s.freeRerollsLeftThisMap).toBe(prevRerolls + 3);
    expect(s.spire!.terraformHand.length).toBe(prevHand);
  });

  it('invariants reject orphan prismDirs entries and out-of-range directions', () => {
    const s = createSpireRunState(42, { schoolId: 'prism_lens' });
    const c = s.path[2]!;
    s.prismDirs = { [hexKey(c)]: 2 };
    expect(checkInvariants(s).some((e) => e.includes('non-prism tile'))).toBe(true);

    s.tiles[hexKey(c)] = 'ancient_prism';
    s.prismDirs = { [hexKey(c)]: 6 };
    expect(checkInvariants(s).some((e) => e.includes('invalid direction'))).toBe(true);
  });
});
