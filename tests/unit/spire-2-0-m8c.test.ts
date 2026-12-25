import { describe, expect, it } from 'vitest';
import {
  DUAL_SLATE_IDS,
  applyMergeRefractionPulse,
  assertInvariants,
  createSpireRunState,
  getAvailableDualSlatesForSchool,
  hashState,
} from '../../src/core/simulation';
import { getSpireCenter } from '../../src/core/spire';

describe('Spire 2.0 M8-C: 11 Unified Spatial Slates & merge refraction pulse', () => {
  it('defines 11 unified zero-damage spatial slates available to all schools', () => {
    expect(DUAL_SLATE_IDS.length).toBe(11);
    const tinkerSlates = getAvailableDualSlatesForSchool('tinker');
    const sculptorSlates = getAvailableDualSlatesForSchool('sculptor');
    expect(tinkerSlates.length).toBe(11);
    expect(sculptorSlates.length).toBe(11);
    expect(sculptorSlates.every((s) => s.sculptorAllowed)).toBe(true);
  });

  it('applies merge refraction pulse idempotently to 1-ring neighbors', () => {
    const s = createSpireRunState(1010, { spire2Mode: true, schoolId: 'sculptor' });
    const c = getSpireCenter();
    expect(applyMergeRefractionPulse(s, c)).toBe(6);
    expect(s.pulsedHexes?.length).toBe(6);
    expect(applyMergeRefractionPulse(s, c)).toBe(0);

    assertInvariants(s);
    const rt = JSON.parse(JSON.stringify(s));
    expect(hashState(rt)).toBe(hashState(s));
  });
});
