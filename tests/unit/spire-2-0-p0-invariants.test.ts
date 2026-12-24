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

  it('accepts valid prismDirs on ancient_prism tiles and clears when overwritten by another fixture', () => {
    const state = createSpireRunState(20261602, { spire2Mode: true, schoolId: 'prism_lens' });
    const target = state.path.find((h) => state.tiles[hexKey(h)] === 'empty')!;
    const k = hexKey(target);
    const prismCard = createTerraformCard(state, 'ancient_prism');
    state.spire!.terraformHand.push(prismCard);
    expect(applyTerraformCard(state, prismCard.uid, target)).toBe(true);
    expect(state.tiles[k]).toBe('ancient_prism');
    state.prismDirs = { [k]: 3 };
    expect(() => assertInvariants(state)).not.toThrow();

    const slateCard = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
    state.spire!.terraformHand.push(slateCard);
    expect(applyTerraformCard(state, slateCard.uid, target)).toBe(false);
    expect(state.tiles[k]).toBe('ancient_prism');
    expect(state.prismDirs[k]).toBe(3);
  });
});
