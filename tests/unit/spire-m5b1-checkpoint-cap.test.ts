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
} from '../../src/core/simulation';

import { applyTerraformCardsFromHand, countAxisReversals } from '../bots/strategies/base';

describe('Spire Checkpoints: unlimited, plain (no affix), 2 on Act 1, 1 on Act 2 & Act 3 -> 4 total', () => {
  it('allows placing 4+ checkpoints with no cap', () => {
    const state = createSpireRunState(20260521);
    const coords = [
      spireHex(4, 3),
      spireHex(7, 3),
      spireHex(10, 3),
      spireHex(7, 9),
    ];

    for (let i = 0; i < coords.length; i++) {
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
    expect(state.map.checkpoints).toHaveLength(4);
    assertInvariants(state);
  });

  it('excludes checkpoints from random drafts', () => {
    const state = createSpireRunState(20260522);
    const shrineChoices = generateTerraformChoices(state, 3);
    expect(shrineChoices.some((c) => c.kind === 'checkpoint')).toBe(false);
  });

  it('grants 2 checkpoints on Act 1, 1 on Act 2 expansion, and 1 on Act 3 expansion (4 total per run)', () => {
    const state = createSpireRunState(20260523);
    expect(state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint')).toHaveLength(2);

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

    const cpBeforeAct2 = state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
    expect(expandSpireBoardToAct(state, 2, 'ring')).toBe(true);
    const cpAfterAct2 = state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
    expect(cpAfterAct2).toBe(cpBeforeAct2 + 1);

    expect(expandSpireBoardToAct(state, 3, 'ring')).toBe(true);
    const cpAfterAct3 = state.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
    expect(cpAfterAct3).toBe(cpAfterAct2 + 1);
    expect(cpAfterAct3).toBe(4);
  });

  it('Bot checkpoint planner builds a 5-pass zigzag maze ("三進三出") across Acts 1-3 with 0 walls', () => {
    const state = createSpireRunState(20260524, { schoolId: 'tinker' });
    const triedCardUids = new Set<string>();

    // Act 1: 2 checkpoints
    applyTerraformCardsFromHand({ state, seed: 20260524, triedCardUids });
    expect(state.map.checkpoints).toHaveLength(2);

    // Act 2: +1 checkpoint (3 total)
    expect(expandSpireBoardToAct(state, 2, 'ring')).toBe(true);
    applyTerraformCardsFromHand({ state, seed: 20260524, triedCardUids });
    expect(state.map.checkpoints).toHaveLength(3);

    // Act 3: +1 checkpoint (4 total)
    expect(expandSpireBoardToAct(state, 3, 'ring')).toBe(true);
    applyTerraformCardsFromHand({ state, seed: 20260524, triedCardUids });
    expect(state.map.checkpoints).toHaveLength(4);
    expect(state.path.length).toBeGreaterThanOrEqual(60);
    expect(
      countAxisReversals(state.map.start, state.map.checkpoints, state.map.goal),
    ).toBeGreaterThanOrEqual(4);
    assertInvariants(state);
  });
});
