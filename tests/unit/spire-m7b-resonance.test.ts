import { describe, expect, it } from 'vitest';
import {
  RESONANCE_MAX_CHAINS_PER_WAVE,
  RESONANCE_REROLL_COST_MULT,
  assertInvariants,
  checkInvariants,
  confirmBuildTower,
  createSpireRunState,
  deserializeState,
  getRerollBaseCost,
  getSchoolRerollCostMult,
  getSpireCenter,
  hashState,
  resetResonanceChainsForWave,
  serializeState,
  tryGrantResonanceBonusDraw,
} from '../../src/core/simulation';
import { hexKey } from '../../src/core/hex';

describe('Spire M7-B: Resonance Alchemist (連消補抽)', () => {
  it('grants +1 free draw per merge up to 3 times per wave, and resets next wave', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'resonance';
    s.drawsRemainingThisWave = 1;
    s.resonanceChainsThisWave = 0;

    // Non-merge never triggers a bonus draw
    expect(tryGrantResonanceBonusDraw(s, false)).toBe(false);
    expect(s.drawsRemainingThisWave).toBe(1);
    expect(s.resonanceChainsThisWave).toBe(0);

    // 3 consecutive merges grant 3 bonus draws
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(true);
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(true);
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(true);
    expect(s.drawsRemainingThisWave).toBe(4);
    expect(s.resonanceChainsThisWave).toBe(RESONANCE_MAX_CHAINS_PER_WAVE);

    // 4th merge is capped
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(false);
    expect(s.drawsRemainingThisWave).toBe(4);
    assertInvariants(s);

    // Reset clears counter cleanly
    resetResonanceChainsForWave(s);
    expect(s.resonanceChainsThisWave).toBe(0);
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(true);
  });

  it('triggers automatically inside confirmBuildTower when candidates merge, keeping PLACE_5 active', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'resonance';
    s.phase = 'PLACE_5';
    s.drawsRemainingThisWave = 1;
    s.resonanceChainsThisWave = 0;
    const c = getSpireCenter();
    const coords = [
      { q: c.q - 2, r: c.r },
      { q: c.q - 1, r: c.r },
      { q: c.q, r: c.r },
      { q: c.q + 1, r: c.r },
      { q: c.q + 2, r: c.r },
    ];
    for (const h of coords) s.tiles[hexKey(h)] = 'empty';
    // Two matching red T1 candidates -> selecting index 0 merges into red T2
    s.candidates = coords.map((coord, index) => ({
      index,
      coord,
      color: index < 2 ? 'red' : 'blue',
      tier: 1,
      locked: false,
    }));

    expect(confirmBuildTower(s, 0)).toBe(true);
    expect(s.resonanceChainsThisWave).toBe(1);
    expect(s.drawsRemainingThisWave).toBe(1); // 1 + 1 bonus - 1 consumed
    expect(s.phase).toBe('PLACE_5');
    assertInvariants(s);
  });

  it('applies +50% paid reroll cost tradeoff while keeping free rerolls at 0G', () => {
    const base = createSpireRunState(42);
    base.freeRerollsLeftThisMap = 0;
    base.rerollsThisWave = 0;
    const normalCost = getRerollBaseCost(base);
    expect(getSchoolRerollCostMult(base)).toBe(1);

    const res = createSpireRunState(42);
    res.schoolId = 'resonance';
    res.freeRerollsLeftThisMap = 0;
    res.rerollsThisWave = 0;
    expect(getSchoolRerollCostMult(res)).toBe(RESONANCE_REROLL_COST_MULT);
    expect(getRerollBaseCost(res)).toBe(Math.ceil(normalCost * RESONANCE_REROLL_COST_MULT));

    // Free map reroll stays 0G
    res.freeRerollsLeftThisMap = 1;
    expect(getRerollBaseCost(res)).toBe(0);
  });

  it('is inert for other schools and preserves bit-exact save round trips', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'tinker';
    expect(tryGrantResonanceBonusDraw(s, true)).toBe(false);

    s.schoolId = 'resonance';
    s.resonanceChainsThisWave = 2;
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.resonanceChainsThisWave).toBe(2);
  });

  it('invariants catch out-of-range resonanceChainsThisWave (red team)', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'resonance';
    s.resonanceChainsThisWave = 4;
    expect(checkInvariants(s).some((e) => e.includes('resonanceChainsThisWave'))).toBe(true);

    s.resonanceChainsThisWave = -1;
    expect(checkInvariants(s).some((e) => e.includes('resonanceChainsThisWave'))).toBe(true);
  });
});
