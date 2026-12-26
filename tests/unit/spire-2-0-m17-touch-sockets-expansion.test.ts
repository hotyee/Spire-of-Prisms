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
  it('grants 0 sockets on T1-T2, 1 on T3, 2 on T4+, blocks T1-T2 socketing, and migrates old saves', async () => {
    const {
      confirmSocketIntoTower,
      deserializeState,
      equipElementSocketFromBag,
      serializeState,
    } = await import('../../src/core/simulation');
    const s2 = createSpireRunState(20261701, { spire2Mode: true, schoolId: 'tinker' });

    expect(getTowerMaxElementSockets(makeTower(1, false), s2)).toBe(0);
    expect(getTowerMaxElementSockets(makeTower(2, false), s2)).toBe(0);
    expect(getTowerMaxElementSockets(makeTower(3, false), s2)).toBe(1);
    expect(getTowerMaxElementSockets(makeTower(4, false), s2)).toBe(2);
    expect(getTowerMaxElementSockets(makeTower(5, false), s2)).toBe(2);
    expect(getTowerMaxElementSockets(makeTower(5, true), s2)).toBe(2);
    expect(canExpandTowerSlot(makeTower(4, false), s2)).toBe(false);

    // Reject socketing into T2 tower; accept into T3 tower
    const pathSet = new Set(s2.path.map((h) => `${h.q},${h.r}`));
    const emptyKeys = Object.keys(s2.tiles).filter((k) => s2.tiles[k] === 'empty' && !pathSet.has(k));
    const [q2, r2] = emptyKeys[0]!.split(',').map(Number);
    const [q3, r3] = emptyKeys[1]!.split(',').map(Number);
    const t2 = { ...makeTower(2, false), id: 10, coord: { q: q2!, r: r2! } };
    const t3 = { ...makeTower(3, false), id: 11, coord: { q: q3!, r: r3! } };
    s2.tiles[emptyKeys[0]!] = 'tower';
    s2.tiles[emptyKeys[1]!] = 'tower';
    s2.nextEntityId = 12;
    s2.towers.push(t2, t3);
    s2.phase = 'PREP';
    s2.gemBag.push({ color: 'yellow', tier: 1 });
    expect(equipElementSocketFromBag(s2, t2.id, 0)).toBe(false);
    expect(equipElementSocketFromBag(s2, t3.id, 0)).toBe(true);
    expect(t3.elementSockets).toHaveLength(1);

    s2.phase = 'PLACE_5';
    s2.candidates = emptyKeys.slice(2, 7).map((k, idx) => {
      const [cq, cr] = k.split(',').map(Number);
      return {
        index: idx,
        coord: { q: cq!, r: cr! },
        color: 'blue' as const,
        tier: 1 as const,
      };
    });
    expect(confirmSocketIntoTower(s2, 0, t2.id)).toBe(false);

    // Old-save migration: clamp poolLevel=4->3, strip deprecated terrainCoreLevel, pop excess socket from T2 to gemBag
    const raw = JSON.parse(serializeState(s2));
    raw.state.poolLevel = 4;
    raw.state.terrainCoreLevel = 4;
    raw.state.towers[0].elementSockets = [{ color: 'blue', tier: 2 }];
    const migrated = deserializeState(JSON.stringify(raw));
    expect(migrated.poolLevel).toBe(3);
    expect((migrated as unknown as Record<string, unknown>).terrainCoreLevel).toBeUndefined();
    expect(migrated.towers[0]!.elementSockets).toHaveLength(0);
    expect(migrated.gemBag.some((g) => g.color === 'blue' && g.tier === 2)).toBe(true);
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

  it('keeps expanded Spire 2.0 board clean without random blocking landmarks and grants cards without free gold', () => {
    const s = createSpireRunState(20261702, { spire2Mode: true, schoolId: 'tinker' });
    const handBefore = s.spire!.terraformHand.length;
    const goldBefore = s.gold;

    expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
    expect(s.spire!.terraformHand.length).toBe(handBefore + 3);
    expect(s.gold).toBe(goldBefore);

    // No random plateau or ancient_prism landmarks spawned on the expanded board
    const blockingLandmarks = Object.values(s.tiles).filter(
      (t) => t === 'plateau' || t === 'ancient_prism',
    );
    expect(blockingLandmarks.length).toBe(0);
    assertInvariants(s);
  });
});
