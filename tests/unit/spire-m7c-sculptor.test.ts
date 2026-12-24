import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  applySculptorRunStartKit,
  assertInvariants,
  checkInvariants,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  drawSculptorCardChoices,
  getSpireCenter,
  hashState,
  isSculptorMode,
  placeCandidate,
  serializeState,
} from '../../src/core/simulation';

describe('Spire M7-C: Sculptor (萬象刻紋師 — Plan B gem towers + spatial slates)', () => {
  it('allows gem tower placement and building normally in Plan B', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    expect(isSculptorMode(s)).toBe(true);
    const c = getSpireCenter();
    s.phase = 'PLACE_5';
    expect(placeCandidate(s, c)).toBe(true);
    assertInvariants(s);
  });

  it('grants starting toolkit (2 spatial slates replacing starter slate) and supports free 3-pick-1 card choice', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    applySculptorRunStartKit(s);
    const slateCards = s.spire!.terraformHand.filter((c) => c.kind === 'slate');
    const cpCards = s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint');
    expect(slateCards).toHaveLength(2);
    expect(cpCards).toHaveLength(1);

    // Draw 3 free spatial slate choices and pick via command (keeps PLACE_5 phase in Plan B)
    s.phase = 'PLACE_5';
    expect(drawSculptorCardChoices(s, 3)).toBe(true);
    expect(s.phase).toBe('PLACE_5');
    expect(s.spire!.pendingSculptorChoices).toHaveLength(3);

    // Invalid indices safely rejected
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: -1 })).toBe(false);
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 99 })).toBe(false);

    const beforePick = s.spire!.terraformHand.length;
    const pickedUid = s.spire!.pendingSculptorChoices![1]!.uid;
    expect(dispatchCommand(s, { type: 'PICK_SCULPTOR_CARD', choiceIndex: 1 })).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(beforePick + 1);
    expect(s.spire!.terraformHand[s.spire!.terraformHand.length - 1]!.uid).toBe(pickedUid);
    expect(s.spire!.pendingSculptorChoices).toBeUndefined();
    assertInvariants(s);
  });

  it('survives bit-exact serialize/deserialize round trips with pending cards', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    applySculptorRunStartKit(s);
    drawSculptorCardChoices(s, 3);
    const restored = deserializeState(serializeState(s));
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.spire!.pendingSculptorChoices).toHaveLength(3);
  });

  it('allows gem towers in Plan B without invariant violations', () => {
    const s = createSpireRunState(42);
    s.schoolId = 'sculptor';
    const c = getSpireCenter();
    s.towers.push({
      id: 1,
      coord: c,
      color: 'red',
      tier: 1,
      overcharge: 0,
      elementSockets: [],
      ruleCoreIds: [],
      targeting: 'first',
      pinnedDir: null,
      pinnedHex: null,
      cooldown: 0,
      mergeHasteBonus: 0,
      totalDamage: 0,
      kills: 0,
      lastFireAngle: 0,
      lastFireTime: -99,
    });
    s.tiles[hexKey(c)] = 'tower';
    expect(checkInvariants(s)).toEqual([]);
  });
});
