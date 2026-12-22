import { describe, expect, it } from 'vitest';
import {
  DUAL_SLATE_IDS,
  SPIRE2_BASE_MAX_CHECKPOINTS,
  SPIRE2_HARD_MAX_CHECKPOINTS,
  applyMergeRefractionPulse,
  assertInvariants,
  createSpireRunState,
  getAvailableDualSlatesForSchool,
  getCheckpointOverflowRewardKind,
  getCheckpointPotencyMult,
  getSpire2MaxCheckpoints,
  hashState,
  resolveTerrainReaction,
  tryFuseAdjacentTerrain,
  upgradeCheckpointAffix,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';
import { hexKey, hexNeighbors } from '../../src/core/hex';

describe('Spire 2.0 M8-C: Dual-mode slates, terrain reactions, checkpoints 3->6, pulse & fusion', () => {
  it('defines 10 dual-mode slates and excludes tower-only slates from Sculptor pool', () => {
    expect(DUAL_SLATE_IDS.length).toBe(10);
    const tinkerSlates = getAvailableDualSlatesForSchool('tinker');
    expect(tinkerSlates.length).toBe(10);

    const sculptorSlates = getAvailableDualSlatesForSchool('sculptor');
    expect(sculptorSlates.every((s) => s.sculptorAllowed)).toBe(true);
    expect(sculptorSlates.some((s) => s.id === 'slate2_sniper')).toBe(false);
    expect(sculptorSlates.some((s) => s.id === 'slate2_purity')).toBe(false);
    expect(sculptorSlates.some((s) => s.id === 'slate2_rift_amp')).toBe(true);
  });

  it('resolves all 4 cross-terrain reactions cleanly', () => {
    const base = {
      hasLavaOrMagma: false,
      hasMireOrStasis: false,
      hasSteamVent: false,
      hasPlateau: false,
      hasPrismOrAxis: false,
      isChilled: false,
      isFrozen: false,
      isPoisoned: false,
      isBurning: false,
      isShocked: false,
      maxHp: 1000,
      isBoss: false,
    };
    expect(resolveTerrainReaction({ ...base, hasLavaOrMagma: true, hasMireOrStasis: true })?.id).toBe('thermal_shock');
    expect(resolveTerrainReaction({ ...base, isPoisoned: true, isBurning: true })?.id).toBe('venom_flare');
    expect(resolveTerrainReaction({ ...base, isFrozen: true, hasPlateau: true })?.id).toBe('cryo_shatter');
    expect(resolveTerrainReaction({ ...base, isShocked: true, hasPrismOrAxis: true })?.id).toBe('astral_chain');
    expect(resolveTerrainReaction(base)).toBeNull();
  });

  it('supports dynamic checkpoint cap 3->6, upgrades (*->*+->**), and school-aware overflow', () => {
    const s = createSpireRunState(909, { spire2Mode: true, schoolId: 'sculptor' });
    expect(getSpire2MaxCheckpoints(s)).toBe(SPIRE2_BASE_MAX_CHECKPOINTS);
    expect(getCheckpointOverflowRewardKind(s)).toBe('terrain');

    s.relics.push('S2R-S03');
    expect(getSpire2MaxCheckpoints(s)).toBe(5);
    s.relics.push('S2R-B02');
    expect(getSpire2MaxCheckpoints(s)).toBe(SPIRE2_HARD_MAX_CHECKPOINTS);

    const cp = getSpireCenter();
    s.map.checkpoints.push(cp);
    s.tiles[hexKey(cp)] = 'checkpoint';
    expect(getCheckpointPotencyMult(s, cp)).toBe(1);
    expect(upgradeCheckpointAffix(s, cp)).toBe(2);
    expect(getCheckpointPotencyMult(s, cp)).toBeCloseTo(1.6);
    expect(upgradeCheckpointAffix(s, cp)).toBe(3);
    expect(getCheckpointPotencyMult(s, cp)).toBeCloseTo(2.2);
    expect(upgradeCheckpointAffix(s, cp)).toBeNull(); // capped at **
    assertInvariants(s);

    const tinker = createSpireRunState(910, { spire2Mode: true, schoolId: 'tinker' });
    expect(getCheckpointOverflowRewardKind(tinker)).toBe('altar_slate');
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
