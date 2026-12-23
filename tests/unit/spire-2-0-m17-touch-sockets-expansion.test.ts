import { describe, expect, it } from 'vitest';
import {
  assertInvariants,
  awakenTower,
  canExpandTowerSlot,
  createSpireRunState,
  expandSpireBoardToAct,
  expandTowerElementSlot,
  getAwakeningMasteryCost,
  getEligibleAwakenings,
  getTowerMaxElementSockets,
  masterAwakeningTower,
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
  it('caps element sockets at 2 and disables 3rd socket expansion in spire2Mode', () => {
    const s2 = createSpireRunState(20261701, { spire2Mode: true, schoolId: 'tinker' });

    expect(getTowerMaxElementSockets(makeTower(5, false), s2)).toBe(2);
    expect(getTowerMaxElementSockets(makeTower(5, true), s2)).toBe(2);
    expect(canExpandTowerSlot(makeTower(4, false), s2)).toBe(false);
  });

  it('disables paid awakenings, mastery upgrades, and 3rd slot expansion in spire2Mode (Plan A)', () => {
    const s = createSpireRunState(20261703, { spire2Mode: true, schoolId: 'tinker' });
    s.gold = 999;
    const t = makeTower(4, false);
    t.elementSockets = [
      { color: 'yellow', tier: 3 },
      { color: 'blue', tier: 3 },
    ];
    s.towers.push(t);

    expect(getEligibleAwakenings(t, s)).toEqual([]);
    expect(getAwakeningMasteryCost(t, s)).toBeNull();
    expect(expandTowerElementSlot(s, t.id)).toBe(false);
    expect(awakenTower(s, t.id, 'AW-RY')).toBe(false);
    expect(awakenTower(s, t.id, 'AW-RBY')).toBe(false);
    t.awakeningId = 'AW-RY';
    expect(getAwakeningMasteryCost(t, s)).toBeNull();
    expect(masterAwakeningTower(s, t.id)).toBe(false);
    expect(s.gold).toBe(999);
  });

  it('keeps expanded Spire 2.0 board clean without random blocking landmarks and grants 2 cards + 30G', () => {
    const s = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    const handBefore = s.spire!.terraformHand.length;
    const goldBefore = s.gold;

    expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(handBefore + 3);
    expect(s.gold).toBe(goldBefore + 30);

    // No random plateau or ancient_prism landmarks spawned on the expanded board
    const blockingLandmarks = Object.values(s.tiles).filter(
      (t) => t === 'plateau' || t === 'ancient_prism',
    );
    expect(blockingLandmarks.length).toBe(0);
    assertInvariants(s);
  });
});
