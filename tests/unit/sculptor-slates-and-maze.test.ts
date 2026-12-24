import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  drawSculptorCardChoices,
  generateTerraformChoices,
  previewSculptorWall,
  SCULPTOR_FREE_WALLS_PER_FLOOR,
} from '../../src/core/simulation';
import { resolveSpireEvent } from '../../src/core/spire-events';

function createSculptorPrepState(seed = 101) {
  const state = createSpireRunState(seed, { schoolId: 'sculptor' });
  state.phase = 'PREP';
  drawSculptorCardChoices(state, 3);
  return state;
}

describe('Sculptor Plan B: unified spatial slates & tower building', () => {
  it('drafts only spatial slates and allows all 11 slates for Sculptor', () => {
    const state = createSculptorPrepState(2026);
    for (let i = 0; i < 40; i++) {
      const choices = generateTerraformChoices(state, 3);
      expect(choices).toHaveLength(3);
      for (const c of choices) {
        expect(c.kind).toBe('slate');
      }
    }
    expect(createTerraformCard(state, 'slate', { slateId: 'slate_sniper' }).slateId).toBe('slate_sniper');
    expect(createTerraformCard(state, 'slate', { slateId: 'slate_purity' }).slateId).toBe('slate_purity');
  });

  it('grants spatial slate rewards in shattered_obelisk and prism_spring for Sculptor', () => {
    const s2 = createSculptorPrepState(22);
    s2.phase = 'SPIRE_MAP';
    s2.spire!.pendingEventId = 'shattered_obelisk';
    s2.gold = 100;
    const beforeLen = s2.spire!.terraformHand.length;
    expect(resolveSpireEvent(s2, 0)).toBe(true);
    const added2 = s2.spire!.terraformHand.slice(beforeLen);
    expect(added2.every((c) => c.kind === 'slate')).toBe(true);

    const s3 = createSculptorPrepState(33);
    s3.phase = 'SPIRE_MAP';
    s3.spire!.pendingEventId = 'prism_spring';
    s3.gold = 100;
    const beforeLen3 = s3.spire!.terraformHand.length;
    expect(resolveSpireEvent(s3, 0)).toBe(true);
    const added3 = s3.spire!.terraformHand.slice(beforeLen3);
    expect(added3.some((c) => c.slateId === 'slate_purity')).toBe(true);
  });

  it('retires free Sculptor maze walls in favor of gem towers and spatial slates', () => {
    const state = createSculptorPrepState(404);
    expect(state.spire?.sculptorWallsRemaining).toBe(SCULPTOR_FREE_WALLS_PER_FLOOR);
    expect(SCULPTOR_FREE_WALLS_PER_FLOOR).toBe(0);
    expect(previewSculptorWall(state, state.path[2]!).valid).toBe(false);
    expect(dispatchCommand(state, { type: 'PLACE_SCULPTOR_WALL', coord: state.path[2]! })).toBe(false);
    assertInvariants(state);
  });
});
