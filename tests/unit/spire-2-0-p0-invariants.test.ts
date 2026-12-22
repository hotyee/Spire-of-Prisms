import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  applyTerraformCard,
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  drawSpireExpansionOptions,
  syncMirrorWallForPlacement,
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

  it('removes linked Mirror echo wall when terraform overwrites the owner wall', () => {
    const state = createSpireRunState(20261602, { spire2Mode: true, schoolId: 'mirror' });
    const owner = { q: 9, r: 5 };
    const ownerKey = hexKey(owner);
    state.tiles[ownerKey] = 'wall';
    const echo = syncMirrorWallForPlacement(state, owner);
    expect(echo).not.toBeNull();
    const echoKey = hexKey(echo!);
    expect(state.tiles[echoKey]).toBe('wall');
    expect(state.mirrorWalls?.[echoKey]).toBe(ownerKey);

    // Ground terrain (lava) is now blocked on walls; plateau converts the wall and must clear linked echo wall
    const lava = createTerraformCard(state, 'lava');
    state.spire!.terraformHand.push(lava);
    expect(applyTerraformCard(state, lava.uid, owner)).toBe(false);

    const plateau = createTerraformCard(state, 'plateau');
    state.spire!.terraformHand.push(plateau);
    expect(applyTerraformCard(state, plateau.uid, owner)).toBe(true);

    expect(state.tiles[ownerKey]).toBe('plateau');
    expect(state.tiles[echoKey]).toBe('empty');
    expect(state.mirrorWalls?.[echoKey]).toBeUndefined();
    expect(() => assertInvariants(state)).not.toThrow();
  });
});
