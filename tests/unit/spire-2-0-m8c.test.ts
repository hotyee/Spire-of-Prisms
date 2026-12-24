import { describe, expect, it } from 'vitest';
import {
  DUAL_SLATE_IDS,
  applyMergeRefractionPulse,
  assertInvariants,
  createSpireRunState,
  getAvailableDualSlatesForSchool,
  hashState,
  tryFuseAdjacentTerrain,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import { hexKey, hexNeighbors } from '../../src/core/hex';

describe('Spire 2.0 M8-C: 11 Unified Spatial Slates, pulse & legacy fusion helpers', () => {
  it('defines 11 unified zero-damage spatial slates available to all schools', () => {
    expect(DUAL_SLATE_IDS.length).toBe(11);
    const tinkerSlates = getAvailableDualSlatesForSchool('tinker');
    const sculptorSlates = getAvailableDualSlatesForSchool('sculptor');
    expect(tinkerSlates.length).toBe(11);
    expect(sculptorSlates.length).toBe(11);
    expect(sculptorSlates.every((s) => s.sculptorAllowed)).toBe(true);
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
