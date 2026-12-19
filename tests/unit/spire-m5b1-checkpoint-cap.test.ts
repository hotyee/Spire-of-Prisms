import { describe, expect, it } from 'vitest';
import { hexKey, offsetToAxial } from '../../src/core/hex';
import {
  CHECKPOINT_OVERFLOW_GOLD,
  MAX_SPIRE_CHECKPOINTS,
  assertInvariants,
  canPlaceTerraformCard,
  checkInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  generateTerraformChoices,
  grantCheckpointOrOverflow,
  isAltarSlate,
} from '../../src/core/simulation';

describe('Spire M5-B1: Checkpoint cap (3) & overflow conversion', () => {
  it('enforces MAX_SPIRE_CHECKPOINTS = 3 and rejects placing a 4th checkpoint', () => {
    const state = createSpireRunState(20260521);
    const coords = [
      offsetToAxial(4, 3),
      offsetToAxial(7, 3),
      offsetToAxial(10, 3),
      offsetToAxial(7, 9),
    ];

    for (let i = 0; i < MAX_SPIRE_CHECKPOINTS; i++) {
      const card = createTerraformCard(state, 'checkpoint');
      state.spire!.terraformHand.push(card);
      expect(
        dispatchCommand(state, {
          type: 'APPLY_TERRAFORM_CARD',
          cardUid: card.uid,
          coord: coords[i]!,
        }),
      ).toBe(true);
    }
    expect(state.map.checkpoints).toHaveLength(MAX_SPIRE_CHECKPOINTS);
    assertInvariants(state);

    // 4th checkpoint must be rejected
    const extraCard = createTerraformCard(state, 'checkpoint');
    state.spire!.terraformHand.push(extraCard);
    const check = canPlaceTerraformCard(state, extraCard.uid, coords[3]!);
    expect(check.valid).toBe(false);
    expect(
      dispatchCommand(state, {
        type: 'APPLY_TERRAFORM_CARD',
        cardUid: extraCard.uid,
        coord: coords[3]!,
      }),
    ).toBe(false);
    expect(state.map.checkpoints).toHaveLength(MAX_SPIRE_CHECKPOINTS);
  });

  it('converts overflow checkpoint rewards into an altar slate + 45G and substitutes shrine drafts', () => {
    const state = createSpireRunState(20260522);
    const cps = [offsetToAxial(4, 3), offsetToAxial(7, 3), offsetToAxial(10, 3)];
    for (const c of cps) {
      const card = createTerraformCard(state, 'checkpoint');
      state.spire!.terraformHand.push(card);
      expect(dispatchCommand(state, { type: 'APPLY_TERRAFORM_CARD', cardUid: card.uid, coord: c })).toBe(true);
    }

    const goldBefore = state.gold;
    const res = grantCheckpointOrOverflow(state);
    expect(res.converted).toBe(true);
    expect(res.card.kind).toBe('slate');
    expect(isAltarSlate(res.card.slateId)).toBe(true);
    expect(state.gold).toBe(goldBefore + CHECKPOINT_OVERFLOW_GOLD);

    const shrineChoices = generateTerraformChoices(state, 3);
    expect(shrineChoices.some((c) => c.kind === 'checkpoint')).toBe(false);
    expect(shrineChoices[0]?.kind).toBe('slate');
    expect(isAltarSlate(shrineChoices[0]?.slateId)).toBe(true);
  });

  it('flags invariant violation if a Spire state somehow has > 3 checkpoints', () => {
    const state = createSpireRunState(20260523);
    const cps = [
      offsetToAxial(4, 3),
      offsetToAxial(7, 3),
      offsetToAxial(10, 3),
      offsetToAxial(7, 9),
    ];
    for (const c of cps) {
      state.tiles[hexKey(c)] = 'checkpoint';
      state.map.checkpoints.push(c);
    }
    const errs = checkInvariants(state, { verifyPath: false });
    expect(errs.some((e) => e.includes('exceed cap'))).toBe(true);
  });
});
