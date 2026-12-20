import { describe, expect, it } from 'vitest';
import {
  PRIMARY_GEM_COLORS,
  SPIRE2_MAX_POOL_LEVEL,
  SPIRE2_MAX_TERRAIN_CORE_LEVEL,
  SPIRE2_STARTING_HP,
  assertInvariants,
  clearCandidates,
  createSpireRunState,
  dispatchCommand,
  getAvailablePoolColors,
  getMaxPoolLevel,
  getNextPoolUpgradeCost,
  getSelectableSpireNodeIds,
  getTerrainCoreMult,
  getTerrainCoreUpgradeCost,
  hashState,
  isSpire2Mode,
  placeCandidate,
  resolveRefractionForm,
  selectSpireNode,
  transmuteCandidate,
  upgradePool,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import { hexKey } from '../../src/core/hex';

function pickOpenCoords(state: ReturnType<typeof createSpireRunState>, count: number) {
  const c = getSpireCenter();
  const out = [];
  for (let dq = -2; dq <= 2 && out.length < count; dq++) {
    for (let dr = -2; dr <= 2 && out.length < count; dr++) {
      const h = { q: c.q + dq, r: c.r + dr };
      if (state.tiles[hexKey(h)] === 'empty') out.push(h);
    }
  }
  return out;
}

describe('Spire 2.0 M8-A: 3 primary colors, refraction recipes, 4-tier pool & Terrain Core', () => {
  it('enables 15 HP, 3 primary colors, and 4-tier streamlined pool in spire2Mode while preserving legacy', () => {
    const legacy = createSpireRunState(101);
    expect(isSpire2Mode(legacy)).toBe(false);
    expect(legacy.maxHp).toBe(20);
    expect(getAvailablePoolColors(legacy).length).toBe(5);
    expect(getMaxPoolLevel(legacy)).toBeGreaterThan(4);

    const s2 = createSpireRunState(101, { spire2Mode: true, schoolId: 'tinker' });
    expect(isSpire2Mode(s2)).toBe(true);
    expect(s2.maxHp).toBe(SPIRE2_STARTING_HP);
    expect(s2.hp).toBe(SPIRE2_STARTING_HP);
    expect(getAvailablePoolColors(s2)).toEqual(PRIMARY_GEM_COLORS);
    expect(getMaxPoolLevel(s2)).toBe(SPIRE2_MAX_POOL_LEVEL);
    assertInvariants(s2);
  });

  it('only rolls and transmutes red/yellow/blue primary colors in spire2Mode', () => {
    const s = createSpireRunState(202, { spire2Mode: true, schoolId: 'tinker' });
    const firstNode = getSelectableSpireNodeIds(s)[0]!;
    expect(selectSpireNode(s, firstNode)).toBe(true);
    const coords = pickOpenCoords(s, 5);
    s.gold = 999;

    const seen = new Set<string>();
    for (let round = 0; round < 12; round++) {
      clearCandidates(s);
      for (const h of coords) {
        expect(placeCandidate(s, h)).toBe(true);
      }
      for (const c of s.candidates) {
        seen.add(c.color);
      }
      expect(transmuteCandidate(s, 0)).toBe(true);
      seen.add(s.candidates[0]!.color);
    }
    expect([...seen].every((c) => c === 'red' || c === 'yellow' || c === 'blue')).toBe(true);
    expect(seen.has('green')).toBe(false);
    expect(seen.has('purple')).toBe(false);
    assertInvariants(s);
  });

  it('resolves secondary and white prism optical refraction recipes cleanly', () => {
    expect(resolveRefractionForm(['red', 'yellow'], 2)).toBeNull();
    expect(resolveRefractionForm(['red', 'yellow'], 3)?.id).toBe('orange_flare');
    expect(resolveRefractionForm(['blue', 'yellow'], 3)?.id).toBe('green_blight');
    expect(resolveRefractionForm(['red', 'blue'], 3)?.id).toBe('purple_shatter');
    expect(resolveRefractionForm(['red', 'yellow', 'blue'], 3)?.id).toBe('orange_flare');
    expect(resolveRefractionForm(['red', 'yellow', 'blue'], 4)?.id).toBe('white_prism');
  });

  it('supports streamlined 4-tier pool upgrades for tower schools (25/45/70G)', () => {
    const s = createSpireRunState(303, { spire2Mode: true, schoolId: 'tinker' });
    s.gold = 200;
    expect(getNextPoolUpgradeCost(s)).toBe(25);
    expect(upgradePool(s)).toBe(true);
    expect(s.poolLevel).toBe(2);
    expect(getNextPoolUpgradeCost(s)).toBe(45);
    expect(upgradePool(s)).toBe(true);
    expect(s.poolLevel).toBe(3);
    expect(getNextPoolUpgradeCost(s)).toBe(70);
    expect(upgradePool(s)).toBe(true);
    expect(s.poolLevel).toBe(4);
    expect(getNextPoolUpgradeCost(s)).toBeNull();
    expect(upgradePool(s)).toBe(false);
    assertInvariants(s);
  });

  it('replaces gem pool upgrades with Terrain Core Lv.1->4 for Sculptor', () => {
    const s = createSpireRunState(404, { spire2Mode: true, schoolId: 'sculptor' });
    s.gold = 200;
    expect(getNextPoolUpgradeCost(s)).toBeNull();
    expect(upgradePool(s)).toBe(false);

    expect(getTerrainCoreUpgradeCost(s)).toBe(25);
    expect(getTerrainCoreMult(s)).toBe(1);
    expect(dispatchCommand(s, { type: 'UPGRADE_TERRAIN_CORE' })).toBe(true);
    expect(s.terrainCoreLevel).toBe(2);
    expect(getTerrainCoreMult(s)).toBeCloseTo(1.2);
    expect(dispatchCommand(s, { type: 'UPGRADE_TERRAIN_CORE' })).toBe(true);
    expect(dispatchCommand(s, { type: 'UPGRADE_TERRAIN_CORE' })).toBe(true);
    expect(s.terrainCoreLevel).toBe(SPIRE2_MAX_TERRAIN_CORE_LEVEL);
    expect(getTerrainCoreMult(s)).toBeCloseTo(1.6);
    expect(getTerrainCoreUpgradeCost(s)).toBeNull();
    expect(dispatchCommand(s, { type: 'UPGRADE_TERRAIN_CORE' })).toBe(false);
    assertInvariants(s);

    // Save/load JSON round-trip preserves determinism
    const roundTrip = JSON.parse(JSON.stringify(s));
    expect(hashState(roundTrip)).toBe(hashState(s));
  });
});
