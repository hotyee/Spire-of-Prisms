import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  createTerraformCard,
} from '../../src/core/simulation';

describe('Spire 2.0 M12 Polish — Unified Spatial Slates', () => {
  it('offers unified 11 zero-damage spatial slates to Sculptor without dual-mode descriptions', () => {
    const state = createSpireRunState(20261204, { spire2Mode: true, schoolId: 'sculptor' });
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const c = createTerraformCard(state, 'slate');
      expect(c.slateId).toBeTruthy();
      expect(c.description).not.toContain('地形：');
      seen.add(c.slateId!);
    }
    expect(seen.has('slate_sniper')).toBe(true);
    expect(seen.has('slate_purity')).toBe(true);
    expect(seen.has('slate_repulse')).toBe(true);
  });
});
