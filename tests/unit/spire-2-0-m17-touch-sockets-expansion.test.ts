import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  expandSpireBoardToAct,
  getTowerMaxElementSockets,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function makeTower(tier: Tower['tier'], slotLimitBroken = false): Tower {
  return {
    id: 1,
    coord: { q: 5, r: 5 },
    color: 'red',
    tier,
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
    slotLimitBroken,
  };
}

describe('Spire 2.0 M17 — 2-Socket Cap & Clean Expansion Rewards', () => {
  it('caps element sockets at 2 (3 limit-broken) in spire2Mode while preserving legacy caps', () => {
    const s2 = createSpireRunState(20261701, { spire2Mode: true, schoolId: 'tinker' });
    const legacy = createSpireRunState(20261701, { spire2Mode: false, schoolId: 'tinker' });

    expect(getTowerMaxElementSockets(makeTower(5, false), s2)).toBe(2);
    expect(getTowerMaxElementSockets(makeTower(5, true), s2)).toBe(3);

    expect(getTowerMaxElementSockets(makeTower(5, false), legacy)).toBe(3);
    expect(getTowerMaxElementSockets(makeTower(5, true), legacy)).toBe(4);
  });

  it('keeps expanded Spire 2.0 board clean without random blocking landmarks and grants 2 cards + 30G', () => {
    const s = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    const handBefore = s.spire!.terraformHand.length;
    const goldBefore = s.gold;

    expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(handBefore + 2);
    expect(s.gold).toBe(goldBefore + 30);

    // No random plateau or ancient_prism landmarks spawned on the expanded board
    const blockingLandmarks = Object.values(s.tiles).filter(
      (t) => t === 'plateau' || t === 'ancient_prism',
    );
    expect(blockingLandmarks.length).toBe(0);
    assertInvariants(s);
  });
});
