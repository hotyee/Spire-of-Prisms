import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  assertInvariants,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  drawSculptorCardChoices,
  generateTerraformChoices,
  grantCheckpointOrOverflow,
  MAX_SPIRE_CHECKPOINTS,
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

describe('Sculptor slate filtering & free maze walls', () => {
  it('never grants tower-only slates or tower-only terrain cards to Sculptor', () => {
    const state = createSculptorPrepState(2026);
    for (let i = 0; i < 60; i++) {
      const choices = generateTerraformChoices(state, 3);
      for (const c of choices) {
        expect(c.kind).not.toBe('vein');
        expect(c.kind).not.toBe('ancient_prism');
        if (c.kind === 'slate') {
          expect(c.slateId).not.toBe('slate_sniper');
          expect(c.slateId).not.toBe('slate_purity');
        }
      }
    }

    // Even explicit disallowed slateId requests must reroll to a legal slate for Sculptor
    for (let i = 0; i < 20; i++) {
      const sniper = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
      const purity = createTerraformCard(state, 'slate', { slateId: 'slate_purity' });
      expect(sniper.slateId).not.toBe('slate_sniper');
      expect(purity.slateId).not.toBe('slate_purity');
    }

    // Checkpoint overflow reward must also never leak tower-only slates
    state.map.checkpoints = state.path.slice(2, 2 + MAX_SPIRE_CHECKPOINTS);
    for (let i = 0; i < 20; i++) {
      const { card } = grantCheckpointOrOverflow(state);
      expect(card.kind).not.toBe('vein');
      expect(card.kind).not.toBe('ancient_prism');
      expect(card.slateId).not.toBe('slate_sniper');
      expect(card.slateId).not.toBe('slate_purity');
    }
  });

  it('filters meteor_forge, shattered_obelisk, and prism_spring event rewards for Sculptor', () => {
    const s1 = createSculptorPrepState(11);
    s1.phase = 'SPIRE_MAP';
    s1.spire!.pendingEventId = 'meteor_forge';
    s1.hp = 20;
    expect(resolveSpireEvent(s1, 0)).toBe(true);
    for (const c of s1.spire!.terraformHand) {
      expect(c.slateId).not.toBe('slate_sniper');
      expect(c.slateId).not.toBe('slate_purity');
    }

    const s2 = createSculptorPrepState(22);
    s2.phase = 'SPIRE_MAP';
    s2.spire!.pendingEventId = 'shattered_obelisk';
    s2.gold = 100;
    const beforeLen = s2.spire!.terraformHand.length;
    expect(resolveSpireEvent(s2, 0)).toBe(true);
    const added2 = s2.spire!.terraformHand.slice(beforeLen);
    expect(added2.some((c) => c.kind === 'ancient_prism')).toBe(false);
    expect(added2.some((c) => c.kind === 'plateau')).toBe(true);

    const s3 = createSculptorPrepState(33);
    s3.phase = 'SPIRE_MAP';
    s3.spire!.pendingEventId = 'prism_spring';
    s3.gold = 100;
    const beforeLen3 = s3.spire!.terraformHand.length;
    expect(resolveSpireEvent(s3, 0)).toBe(true);
    const added3 = s3.spire!.terraformHand.slice(beforeLen3);
    expect(added3.some((c) => c.slateId === 'slate_purity')).toBe(false);
    expect(added3.some((c) => c.slateId === 'slate_echo')).toBe(true);
  });

  it('grants free maze walls each PREP floor, validates anti-block and terrain rules, and updates path', () => {
    const state = createSculptorPrepState(404);
    expect(state.spire?.sculptorWallsRemaining).toBe(SCULPTOR_FREE_WALLS_PER_FLOOR);

    // Cannot place on start/goal
    expect(previewSculptorWall(state, state.map.start).valid).toBe(false);
    expect(previewSculptorWall(state, state.map.goal).valid).toBe(false);

    // Cannot place on mire/lava terrain
    const target = state.path[2]!;
    state.terrain[hexKey(target)] = 'mire';
    expect(previewSculptorWall(state, target).valid).toBe(false);
    delete state.terrain[hexKey(target)];

    // Can place valid maze walls and decrement remaining count
    let placed = 0;
    for (let attempt = 0; attempt < 20 && placed < SCULPTOR_FREE_WALLS_PER_FLOOR; attempt++) {
      const candidate = state.path.slice(1, -1).find((h) => previewSculptorWall(state, h).valid);
      if (!candidate) break;
      expect(dispatchCommand(state, { type: 'PLACE_SCULPTOR_WALL', coord: candidate })).toBe(true);
      expect(state.tiles[hexKey(candidate)]).toBe('wall');
      placed++;
    }
    expect(placed).toBe(SCULPTOR_FREE_WALLS_PER_FLOOR);
    expect(state.spire?.sculptorWallsRemaining).toBe(0);

    // Cannot place more once exhausted
    const extra = state.path.slice(1, -1).find((h) => state.tiles[hexKey(h)] === 'empty');
    if (extra) {
      expect(dispatchCommand(state, { type: 'PLACE_SCULPTOR_WALL', coord: extra })).toBe(false);
    }
    assertInvariants(state);
  });
});
