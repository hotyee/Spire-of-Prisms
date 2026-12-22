import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import { spireHex } from '../helpers/spire-coords';
import {
  assertInvariants,
  checkInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  expandSpireBoardToAct,
  generateTerraformChoices,
  grantCheckpointOrOverflow,
} from '../../src/core/simulation';

describe('Spire Checkpoints: unlimited, plain (no affix), 1 per Act start', () => {
  it('allows placing 4+ checkpoints with no cap and no extra affix attached', () => {
    const state = createSpireRunState(20260521);
    const coords = [
      spireHex(4, 3),
      spireHex(7, 3),
      spireHex(10, 3),
      spireHex(7, 9),
    ];

    for (let i = 0; i < coords.length; i++) {
      const card = createTerraformCard(state, 'checkpoint');
      expect(card.checkpointAffix).toBeUndefined();
      state.spire!.terraformHand.push(card);
      expect(
        dispatchCommand(state, {
          type: 'APPLY_TERRAFORM_CARD',
          cardUid: card.uid,
          coord: coords[i]!,
        }),
      ).toBe(true);
    }
    expect(state.map.checkpoints).toHaveLength(4);
    expect(Object.keys(state.checkpointAffixes ?? {})).toHaveLength(0);
    assertInvariants(state);
  });

  it('never overflows grantCheckpointOrOverflow and excludes checkpoints from random drafts', () => {
    const state = createSpireRunState(20260522);
    const res = grantCheckpointOrOverflow(state);
    expect(res.converted).toBe(false);
    expect(res.card.kind).toBe('checkpoint');
    expect(res.card.checkpointAffix).toBeUndefined();

    const shrineChoices = generateTerraformChoices(state, 3);
    expect(shrineChoices.some((c) => c.kind === 'checkpoint')).toBe(false);
  });

  it('grants 1 plain checkpoint on Act 2 expansion and allows >3 checkpoints in invariants', () => {
    const state = createSpireRunState(20260523);
    const cps = [
      spireHex(4, 3),
      spireHex(7, 3),
      spireHex(10, 3),
      spireHex(7, 9),
    ];
    for (const c of cps) {
      state.tiles[hexKey(c)] = 'checkpoint';
      state.map.checkpoints.push(c);
    }
    expect(checkInvariants(state, { verifyPath: false })).toHaveLength(0);

    const cpBefore = state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
    expect(expandSpireBoardToAct(state, 2, 'ring')).toBe(true);
    const cpAfter = state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
    expect(cpAfter).toBe(cpBefore + 1);
  });
});
