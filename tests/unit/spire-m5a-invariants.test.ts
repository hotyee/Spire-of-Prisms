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
  getSelectableSpireNodeIds,
} from '../../src/core/simulation';

describe('Spire M5-A: Spire core invariants & board expansion preservation', () => {
  it('passes invariants on fresh Spire run and preserves towers/walls/slates across Act 1 -> 2 -> 3 expansion', () => {
    const state = createSpireRunState(20260501);
    expect(checkInvariants(state)).toEqual([]);

    // Place a slate and a wall inside Act 1 inner bounds (col=6, row=4 and col=7, row=4)
    const wallCoord = spireHex(6, 4);
    const slateCoord = spireHex(7, 4);
    state.tiles[hexKey(wallCoord)] = 'wall';
    state.slates = { [hexKey(slateCoord)]: 'slate_vuln' };
    state.spire!.terraformHand.push(createTerraformCard(state, 'plateau'));
    assertInvariants(state);

    // Expand Act 1 -> Act 2
    expect(expandSpireBoardToAct(state, 2)).toBe(true);
    expect(state.spire!.act).toBe(2);
    expect(state.mapId).toBe('spire_act_2');
    expect(state.tiles[hexKey(wallCoord)]).toBe('wall');
    expect(state.slates[hexKey(slateCoord)]).toBe('slate_vuln');
    expect(checkInvariants(state)).toEqual([]);

    // Expand Act 2 -> Act 3
    expect(expandSpireBoardToAct(state, 3)).toBe(true);
    expect(state.spire!.act).toBe(3);
    expect(state.mapId).toBe('spire_act_3');
    expect(state.tiles[hexKey(wallCoord)]).toBe('wall');
    expect(state.slates[hexKey(slateCoord)]).toBe('slate_vuln');
    expect(checkInvariants(state)).toEqual([]);
  });

  it('accepts Spire Black Market terraform shop items in invariants', () => {
    const state = createSpireRunState(20260502);
    // Find a shop node on floor 1 by forcing one onto floor 1 for deterministic check
    const firstId = getSelectableSpireNodeIds(state)[0]!;
    const firstNode = state.spire!.graph.find((n) => n.id === firstId)!;
    firstNode.kind = 'shop';
    expect(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: firstId })).toBe(true);
    expect(state.phase).toBe('REWARD');
    expect(state.rewardDraft?.shop?.items.some((i) => i.kind === 'terraform')).toBe(true);
    expect(checkInvariants(state)).toEqual([]);
  });

  it('detects sealed outer hex corruption, orphan checkpoint affixes, and invalid slates', () => {
    const state = createSpireRunState(20260503);
    // Corrupt an Act 1 sealed outer ring hex (col=0, row=0)
    const outerKey = hexKey(spireHex(0, 0));
    state.tiles[outerKey] = 'empty';
    state.checkpointAffixes = { [hexKey(spireHex(5, 5))]: 'frost' };
    state.slates = { [outerKey]: 'slate_sniper' };

    const errs = checkInvariants(state, { verifyPath: false });
    expect(errs.some((e) => e.includes('sealed outer hex'))).toBe(true);
    expect(errs.some((e) => e.includes('Orphan checkpointAffix'))).toBe(true);
    expect(errs.some((e) => e.includes('sits on invalid tile'))).toBe(true);
  });

  it('detects multiple simultaneous non-combat modals and DAG softlock', () => {
    const state = createSpireRunState(20260504);
    state.spire!.pendingCampfire = true;
    state.spire!.pendingEventId = 'meteor_forge';

    const modalErrs = checkInvariants(state, { verifyPath: false });
    expect(modalErrs.some((e) => e.includes('Multiple Spire non-combat modals'))).toBe(true);

    // Clear modals and force a dead-end currentNodeId with empty nextIds
    state.spire!.pendingCampfire = false;
    state.spire!.pendingEventId = undefined;
    const node = state.spire!.graph[0]!;
    node.nextIds = [];
    state.spire!.currentNodeId = node.id;
    state.spire!.visitedNodeIds = [node.id];

    const softlockErrs = checkInvariants(state, { verifyPath: false });
    expect(softlockErrs.some((e) => e.includes('Spire softlock'))).toBe(true);
  });

  it('clears existing slate and elevation when digging a chasm terraform card', () => {
    const state = createSpireRunState(20260505);
    const coord = spireHex(6, 4);
    const key = hexKey(coord);
    const slateCard = createTerraformCard(state, 'slate', { slateId: 'slate_sniper' });
    const chasmCard = createTerraformCard(state, 'chasm');
    state.spire!.terraformHand.push(slateCard, chasmCard);

    expect(dispatchCommand(state, { type: 'APPLY_TERRAFORM_CARD', cardUid: slateCard.uid, coord })).toBe(true);
    expect(state.slates?.[key]).toBe('slate_sniper');

    expect(dispatchCommand(state, { type: 'APPLY_TERRAFORM_CARD', cardUid: chasmCard.uid, coord })).toBe(true);
    expect(state.tiles[key]).toBe('chasm');
    expect(state.slates?.[key]).toBeUndefined();
    expect(state.elevation[key]).toBeUndefined();
    expect(checkInvariants(state)).toEqual([]);
  });
});
