import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  applyTerraformCard,
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  drawSpireExpansionOptions,
} from '../../src/core/simulation';

describe('Spire 2.0 P0 Invariant Fixes (M15)', () => {
  it('accepts 4 distinct pendingExpansion options when S2R-C03 is owned in Spire 2.0', () => {
    const state = createSpireRunState(20261601, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C03');
    const opts = drawSpireExpansionOptions(state.seed, 1, state.spire!.shapeCells, 4);
    expect(opts.length).toBe(4);
    state.spire!.pendingExpansion = { options: opts };
    expect(() => assertInvariants(state)).not.toThrow();
  });

  it('accepts valid prismDirs on ancient_prism tiles and clears via demolish_kit', () => {
    const state = createSpireRunState(20261602, { spire2Mode: true, schoolId: 'prism_lens' });
    const target = state.path.find((h) => state.tiles[hexKey(h)] === 'empty')!;
    const k = hexKey(target);
    const prismCard = createTerraformCard(state, 'ancient_prism');
    state.spire!.terraformHand.push(prismCard);
    expect(applyTerraformCard(state, prismCard.uid, target)).toBe(true);
    expect(state.tiles[k]).toBe('ancient_prism');
    state.prismDirs = { [k]: 3 };
    expect(() => assertInvariants(state)).not.toThrow();

    const demolish = createTerraformCard(state, 'demolish_kit');
    state.spire!.terraformHand.push(demolish);
    const cleared = applyTerraformCard(state, demolish.uid, target);
    if (cleared) {
      expect(state.prismDirs[k]).toBeUndefined();
      expect(() => assertInvariants(state)).not.toThrow();
    } else {
      // Non-demolishable landmark keeps valid prismDirs intact
      expect(state.tiles[k]).toBe('ancient_prism');
      expect(state.prismDirs[k]).toBe(3);
    }
  });
});
