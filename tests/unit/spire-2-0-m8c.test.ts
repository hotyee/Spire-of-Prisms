import { describe, expect, it } from 'vitest';
import {
  DUAL_SLATE_IDS,
  applyMergeRefractionPulse,
  assertInvariants,
  createSpireRunState,
  getAvailableDualSlatesForSchool,
  getSlateDisplayForSchool,
  hashState,
  previewTerrainFusion,
  tryFuseAdjacentTerrain,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import { hexKey, hexNeighbors } from '../../src/core/hex';

describe('Spire 2.0 M8-C: Dual-mode slates, fusion preview, pulse & fusion', () => {
  it('defines 10 dual-mode slates and excludes tower-only slates from Sculptor pool', () => {
    expect(DUAL_SLATE_IDS.length).toBe(10);
    const tinkerSlates = getAvailableDualSlatesForSchool('tinker');
    expect(tinkerSlates.length).toBe(9);
    expect(tinkerSlates.some((s) => s.id === 'slate2_rift_amp')).toBe(false);

    const sculptorSlates = getAvailableDualSlatesForSchool('sculptor');
    expect(sculptorSlates.every((s) => s.sculptorAllowed)).toBe(true);
    expect(sculptorSlates.some((s) => s.id === 'slate2_sniper')).toBe(false);
    expect(sculptorSlates.some((s) => s.id === 'slate2_purity')).toBe(false);
    expect(sculptorSlates.some((s) => s.id === 'slate2_rift_amp')).toBe(true);
  });

  it('returns school-appropriate slate display copy and read-only fusion previews', () => {
    const gemCopy = getSlateDisplayForSchool('slate_axis', 'tinker');
    const sculptorCopy = getSlateDisplayForSchool('slate_axis', 'sculptor');
    expect(gemCopy.description).toContain('塔');
    expect(sculptorCopy.description).toContain('樞紐碑');

    const s = createSpireRunState(1009, { schoolId: 'tinker' });
    const c = getSpireCenter();
    const nLava = hexNeighbors(c)[0]!;
    expect(previewTerrainFusion(s, c, 'lava')).toBeNull();
    s.terrain![hexKey(nLava)] = 'lava';
    const magmaPrev = previewTerrainFusion(s, c, 'lava');
    expect(magmaPrev?.result).toBe('magma_core');
    expect(s.fusedTerrain?.[hexKey(c)]).toBeUndefined(); // read-only
    const steamPrev = previewTerrainFusion(s, c, 'mire');
    expect(steamPrev?.result).toBe('steam_vent');
    expect(steamPrev?.partners.length).toBe(1);
  });

  it('applies merge refraction pulse to 1-ring neighbors and fuses adjacent Sculptor terrain into Tier II', () => {
    const s = createSpireRunState(1010, { spire2Mode: true, schoolId: 'sculptor' });
    const c = getSpireCenter();
    expect(applyMergeRefractionPulse(s, c)).toBe(6);
    expect(s.pulsedHexes?.length).toBe(6);
    // Idempotent on re-pulse
    expect(applyMergeRefractionPulse(s, c)).toBe(0);

    const n = hexNeighbors(c)[0]!;
    s.terrain![hexKey(c)] = 'lava';
    s.terrain![hexKey(n)] = 'lava';
    expect(tryFuseAdjacentTerrain(s, n, 'lava')).toBe('magma_core');
    expect(s.fusedTerrain![hexKey(n)]).toBe('magma_core');

    const c2 = { q: c.q + 3, r: c.r };
    const n2 = hexNeighbors(c2)[0]!;
    s.terrain![hexKey(c2)] = 'mire';
    s.terrain![hexKey(n2)] = 'mire';
    expect(tryFuseAdjacentTerrain(s, n2, 'mire')).toBe('stasis_bog');
    expect(s.fusedTerrain![hexKey(n2)]).toBe('stasis_bog');

    const n3 = hexNeighbors(c)[3]!;
    s.terrain![hexKey(c)] = 'mire';
    s.terrain![hexKey(n3)] = 'lava';
    expect(tryFuseAdjacentTerrain(s, n3, 'lava')).toBe('steam_vent');
    expect(s.fusedTerrain![hexKey(n3)]).toBe('steam_vent');

    assertInvariants(s);
    const rt = JSON.parse(JSON.stringify(s));
    expect(hashState(rt)).toBe(hashState(s));
  });
});
