import { describe, expect, it } from 'vitest';
import { CONFIG_HASH, ECONOMY, POOL_LEVELS, RELIC_IDS, RULE_CORE_IDS, RULE_CORES } from '../../src/core/data';
import {
  assertInvariants,
  buyShopItem,
  checkInvariants,
  countLockedCandidates,
  createRunState,
  deserializeState,
  dispatchCommand,
  getMergeOutcome,
  getNextPoolUpgradeCost,
  getRerollBaseCost,
  getRerollCost,
  hashState,
  listAllMapHexes,
  MAX_LOCKED_CANDIDATES,
  placeCandidate,
  rerollCandidates,
  rerollRewardDraft,
  rerollShop,
  serializeState,
  stepSimulation,
  toggleCandidateLock,
  transmuteCandidate,
  upgradePool,
} from '../../src/core/simulation';
import type { GameState } from '../../src/core/types';

function placeFiveLegalCandidates(state: GameState): void {
  const hexes = listAllMapHexes(state);
  let idx = 0;
  while (state.candidates.length < 5 && idx < hexes.length) {
    placeCandidate(state, hexes[idx]!);
    idx++;
  }
  expect(state.candidates.length).toBe(5);
}

function advanceToMapClearReward(state: GameState): void {
  // Reach W10 Act I Boss intermission cleanly via deterministic combat override
  state.wave = 10;
  state.phase = 'PREP';
  state.candidates = [];
  expect(dispatchCommand(state, { type: 'START_WAVE' })).toBe(true);
  // Spawn all remaining enemies and kill them to trigger genuine map_clear RewardDraft
  state.spawnQueue = [];
  state.enemies = [];
  stepSimulation(state, 1 / 60);
  expect(state.phase).toBe('REWARD');
  expect(state.rewardDraft?.source).toBe('map_clear');
}

describe('M3.5-A: Late-Game Gold Economy 2.0 (Pool Lv.7-8, Lock & Reroll, Between-Map Prism Shop)', () => {
  it('locks M3.5-A economy CONFIG_HASH format and extends Pool Levels to Lv.8 with T4/T5 access', () => {
    expect(CONFIG_HASH).toMatch(/^[0-9a-f]{8}$/);
    expect(POOL_LEVELS.length).toBe(8);
    expect(POOL_LEVELS[6]!.level).toBe(7);
    expect(POOL_LEVELS[6]!.upgradeCost).toBe(320);
    expect(POOL_LEVELS[6]!.odds).toEqual([0, 48, 46, 6, 0]);
    expect(POOL_LEVELS[7]!.level).toBe(8);
    expect(POOL_LEVELS[7]!.upgradeCost).toBe(420);
    expect(POOL_LEVELS[7]!.odds).toEqual([0, 34, 51, 12, 3]);

    const s = createRunState(101);
    s.gold = 2000;
    for (let lvl = 2; lvl <= 8; lvl++) {
      expect(upgradePool(s)).toBe(true);
      expect(s.poolLevel).toBe(lvl);
    }
    expect(getNextPoolUpgradeCost(s)).toBeNull();
    expect(upgradePool(s)).toBe(false);

    // Verify Gambler + A4 multipliers still scale Lv.7/8 accurately
    const sMod = createRunState(102, { lordId: 'gambler', ascension: 4 });
    sMod.poolLevel = 6;
    expect(getNextPoolUpgradeCost(sMod)).toBe(Math.round(320 * 1.15 * 1.15));
    sMod.poolLevel = 7;
    expect(getNextPoolUpgradeCost(sMod)).toBe(Math.round(420 * 1.15 * 1.15));
  });

  it('produces direct T4 at Lv.7 and direct T5 at Lv.8, making Plan A Overcharge reachable', () => {
    let sawT4AtLv7 = false;
    let sawT5AtLv8 = false;

    const s7 = createRunState(7001);
    s7.poolLevel = 7;
    s7.gold = 10000;
    placeFiveLegalCandidates(s7);
    for (let roll = 0; roll < 30; roll++) {
      if (s7.candidates.some((c) => c.tier === 4)) {
        sawT4AtLv7 = true;
        break;
      }
      expect(rerollCandidates(s7)).toBe(true);
    }
    expect(sawT4AtLv7).toBe(true);

    const s8 = createRunState(8001);
    s8.poolLevel = 8;
    s8.gold = 50000;
    placeFiveLegalCandidates(s8);
    for (let roll = 0; roll < 80; roll++) {
      if (s8.candidates.some((c) => c.tier === 5)) {
        sawT5AtLv8 = true;
        break;
      }
      expect(rerollCandidates(s8)).toBe(true);
    }
    expect(sawT5AtLv8).toBe(true);

    // Confirm 4x T5 -> T7+1 and 5x T5 -> T7+2 overcharge from candidate pool
    for (let i = 0; i < 4; i++) {
      s8.candidates[i]!.color = 'purple';
      s8.candidates[i]!.tier = 5;
    }
    s8.candidates[4]!.color = 'red';
    s8.candidates[4]!.tier = 3;
    const oc1 = getMergeOutcome(s8, 0);
    expect(oc1.mergedTier).toBe(7);
    expect(oc1.overcharge).toBe(1);

    s8.candidates[4]!.color = 'purple';
    s8.candidates[4]!.tier = 5;
    const oc2 = getMergeOutcome(s8, 0);
    expect(oc2.mergedTier).toBe(7);
    expect(oc2.overcharge).toBe(2);
  });

  it('enforces Lock & Reroll rules: max 4 locks, +12G surcharge/lock, preserves locked gems exactly', () => {
    // Use alchemist (0 free map rerolls) to check exact base + surcharge math
    const s = createRunState(2026, { lordId: 'alchemist', ascension: 0 });
    s.gold = 500;
    placeFiveLegalCandidates(s);

    expect(countLockedCandidates(s)).toBe(0);
    expect(getRerollBaseCost(s)).toBe(ECONOMY.rerollBaseCost);
    expect(getRerollCost(s)).toBe(ECONOMY.rerollBaseCost);

    // Lock candidates 0, 1, 2, 3 (max 4 allowed)
    expect(dispatchCommand(s, { type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: 0 })).toBe(true);
    expect(dispatchCommand(s, { type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: 1 })).toBe(true);
    expect(countLockedCandidates(s)).toBe(2);
    expect(getRerollCost(s)).toBe(ECONOMY.rerollBaseCost + 2 * ECONOMY.lockRerollSurchargePerGem);

    expect(toggleCandidateLock(s, 2)).toBe(true);
    expect(toggleCandidateLock(s, 3)).toBe(true);
    expect(countLockedCandidates(s)).toBe(MAX_LOCKED_CANDIDATES);
    // 5th lock must be rejected so at least 1 candidate can still be rerolled
    expect(toggleCandidateLock(s, 4)).toBe(false);
    expect(countLockedCandidates(s)).toBe(4);

    // Unlock 2 and 3, leaving 0 and 1 locked
    expect(toggleCandidateLock(s, 2)).toBe(true);
    expect(toggleCandidateLock(s, 3)).toBe(true);
    expect(countLockedCandidates(s)).toBe(2);

    const locked0 = { ...s.candidates[0]! };
    const locked1 = { ...s.candidates[1]! };
    const goldBefore = s.gold;
    const expectedCost = getRerollCost(s);

    expect(dispatchCommand(s, { type: 'REROLL_CANDIDATES' })).toBe(true);
    expect(s.gold).toBe(goldBefore - expectedCost);
    // Locked candidates keep exact color, tier, coord, and locked status
    expect(s.candidates[0]!.color).toBe(locked0.color);
    expect(s.candidates[0]!.tier).toBe(locked0.tier);
    expect(s.candidates[0]!.coord).toEqual(locked0.coord);
    expect(s.candidates[0]!.locked).toBe(true);
    expect(s.candidates[1]!.color).toBe(locked1.color);
    expect(s.candidates[1]!.tier).toBe(locked1.tier);
    expect(s.candidates[1]!.locked).toBe(true);
    assertInvariants(s);

    // Architect free map reroll waives base cost, charging only lock surcharge
    const sArch = createRunState(2027, { lordId: 'architect', ascension: 0 });
    sArch.gold = 100;
    placeFiveLegalCandidates(sArch);
    expect(getRerollCost(sArch)).toBe(0);
    expect(toggleCandidateLock(sArch, 0)).toBe(true);
    expect(getRerollBaseCost(sArch)).toBe(0);
    expect(getRerollCost(sArch)).toBe(ECONOMY.lockRerollSurchargePerGem);
    expect(dispatchCommand(sArch, { type: 'REROLL_CANDIDATES' })).toBe(true);
    expect(sArch.gold).toBe(100 - ECONOMY.lockRerollSurchargePerGem);
    expect(sArch.freeRerollsLeftThisMap).toBe(0);

    // Undoing below 5 candidates clears stale locks
    expect(dispatchCommand(sArch, { type: 'UNDO_LAST_CANDIDATE' })).toBe(true);
    expect(countLockedCandidates(sArch)).toBe(0);
    expect(toggleCandidateLock(sArch, 0)).toBe(false);
    assertInvariants(sArch);
  });

  it('opens Intermission Prism Shop on W10 Boss without duplicating free options, supports buying and refreshing', () => {
    const s = createRunState(3030, { mapId: 'map_2_canyon' });
    s.gold = 600;
    s.hp = s.maxHp - 5;
    advanceToMapClearReward(s);

    const draft = s.rewardDraft!;
    expect(draft.shop).toBeTruthy();
    const shop = draft.shop!;
    expect(shop.items.length).toBe(3);

    const relicItems = shop.items.filter((i) => i.kind === 'relic');
    const healItem = shop.items.find((i) => i.kind === 'heal')!;
    expect(relicItems.length).toBe(2);
    expect(healItem).toBeDefined();

    // Shop offers must not duplicate free draft options
    for (const ri of relicItems) {
      expect(draft.relicOptions).not.toContain(ri.id);
      expect(ri.price).toBe(ECONOMY.shopRelicPrice);
    }
    expect(healItem.price).toBe(ECONOMY.shopHealPrice);

    // Buy Relic #0
    const gold0 = s.gold;
    expect(dispatchCommand(s, { type: 'BUY_SHOP_ITEM', slotIndex: 0 })).toBe(true);
    expect(s.gold).toBe(gold0 - relicItems[0]!.price);
    expect(s.relics).toContain(relicItems[0]!.id);
    expect(shop.items[0]!.purchased).toBe(true);
    // Double-buy must fail
    expect(buyShopItem(s, 0)).toBe(false);

    // Buy Relic #1
    const gold1 = s.gold;
    expect(dispatchCommand(s, { type: 'BUY_SHOP_ITEM', slotIndex: 1 })).toBe(true);
    expect(s.gold).toBe(gold1 - relicItems[1]!.price);
    expect(s.relics).toContain(relicItems[1]!.id);
    expect(shop.items[1]!.purchased).toBe(true);

    // Buy Heal (+3 HP)
    const hpBefore = s.hp;
    const gold2 = s.gold;
    expect(dispatchCommand(s, { type: 'BUY_SHOP_ITEM', slotIndex: 2 })).toBe(true);
    expect(s.gold).toBe(gold2 - healItem.price);
    expect(s.hp).toBe(Math.min(s.maxHp, hpBefore + ECONOMY.shopHealAmount));

    // Refresh Shop deducts shopRerollCost and generates fresh offers
    const gold3 = s.gold;
    expect(dispatchCommand(s, { type: 'REROLL_SHOP' })).toBe(true);
    expect(s.gold).toBe(gold3 - ECONOMY.shopRerollCost);
    expect(s.rewardDraft!.shop!.rerollsUsed).toBe(1);
    const refreshedRelic = s.rewardDraft!.shop!.items.find((i) => i.kind === 'relic');
    if (refreshedRelic) {
      expect(s.relics).not.toContain(refreshedRelic.id);
      expect(draft.relicOptions).not.toContain(refreshedRelic.id);
    }

    // Buying heal at full HP must be rejected cleanly
    s.hp = s.maxHp;
    const healIdx = s.rewardDraft!.shop!.items.findIndex((i) => i.kind === 'heal');
    expect(buyShopItem(s, healIdx)).toBe(false);
    assertInvariants(s);

    // Save/Load roundtrip preserves shop state bit-identically
    const raw = serializeState(s);
    const restored = deserializeState(raw);
    expect(hashState(restored)).toBe(hashState(s));
    expect(restored.rewardDraft?.shop?.rerollsUsed).toBe(1);

    // Completing free reward picks advances to W11 on the SAME MAP cleanly
    expect(dispatchCommand(s, { type: 'PICK_REWARD_RELIC', relicId: s.rewardDraft!.relicOptions[0]! })).toBe(true);
    expect(dispatchCommand(s, { type: 'PICK_BETWEEN_MAP_REST', choice: 'gold' })).toBe(true);
    expect(s.phase).toBe('PLACE_5');
    expect(s.wave).toBe(11);
    expect(s.rewardDraft).toBeNull();
    assertInvariants(s);
  });

  it('does not open Prism Shop on W5 elite reward and handles insufficient gold cleanly', () => {
    const s = createRunState(4040);
    s.wave = 5;
    s.phase = 'PREP';
    s.candidates = [];
    expect(dispatchCommand(s, { type: 'START_WAVE' })).toBe(true);
    s.spawnQueue = [];
    s.enemies = [];
    stepSimulation(s, 1 / 60);

    expect(s.phase).toBe('REWARD');
    expect(s.rewardDraft?.source).toBe('elite');
    expect(s.rewardDraft?.shop).toBeNull();
    expect(buyShopItem(s, 0)).toBe(false);
    expect(rerollShop(s)).toBe(false);
    assertInvariants(s);
  });

  it('Gate 4 regressions: prevents REWARD softlock on all-relic buyout + reroll, preserves shop exclusion, guards owned free picks, and validates invariants', () => {
    // 1. Buying all 16 relics via Prism Shop then triggering REROLL_REWARD must auto-complete pickedRelic without softlocking
    const sAll = createRunState(1234, { mapId: 'map_2_canyon', lordId: 'architect', ascension: 0 });
    sAll.gold = 9999;
    advanceToMapClearReward(sAll);
    sAll.rewardDraft!.rerollsLeft = 1;
    while (sAll.relics.length < RELIC_IDS.length) {
      const shop = sAll.rewardDraft!.shop!;
      const rIdx = shop.items.findIndex((it) => it.kind === 'relic' && !it.purchased);
      if (rIdx >= 0) {
        expect(buyShopItem(sAll, rIdx)).toBe(true);
      } else {
        expect(rerollShop(sAll)).toBe(true);
      }
    }
    expect(sAll.relics.length).toBe(RELIC_IDS.length);
    expect(rerollRewardDraft(sAll)).toBe(true);
    expect(sAll.rewardDraft!.relicOptions).toEqual([]);
    expect(sAll.rewardDraft!.pickedRelic).toBe(true);

    // Completing remaining pick exits REWARD cleanly to W11 (zero softlock)
    expect(dispatchCommand(sAll, { type: 'PICK_BETWEEN_MAP_REST', choice: 'gold' })).toBe(true);
    expect(sAll.phase).toBe('PLACE_5');
    expect(sAll.wave).toBe(11);
    assertInvariants(sAll);

    // 2. REROLL_REWARD preserves shop exclusion & guards against picking already-owned free-draft options
    const sExcl = createRunState(2, { mapId: 'map_2_canyon', lordId: 'architect', ascension: 0 });
    sExcl.relics = RELIC_IDS.slice(0, 6);
    advanceToMapClearReward(sExcl);
    sExcl.rewardDraft!.rerollsLeft = 1;
    const shopRelicIds = sExcl.rewardDraft!.shop!.items.filter((i) => i.kind === 'relic').map((i) => i.id);
    expect(rerollRewardDraft(sExcl)).toBe(true);
    for (const rid of sExcl.rewardDraft!.relicOptions) {
      expect(shopRelicIds).not.toContain(rid);
    }

    const firstRelicOpt = sExcl.rewardDraft!.relicOptions[0]!;
    sExcl.relics.push(firstRelicOpt);
    expect(dispatchCommand(sExcl, { type: 'PICK_REWARD_RELIC', relicId: firstRelicOpt })).toBe(false);
    expect(sExcl.rewardDraft!.pickedRelic).toBe(false);
    const secondRelicOpt = sExcl.rewardDraft!.relicOptions.find((id) => !sExcl.relics.includes(id))!;
    expect(dispatchCommand(sExcl, { type: 'PICK_REWARD_RELIC', relicId: secondRelicOpt })).toBe(true);
    expect(sExcl.rewardDraft!.pickedRelic).toBe(true);
    expect(RULE_CORE_IDS.length).toBe(12);
    expect(Object.keys(RULE_CORES).length).toBe(12);

    // 3. RL-16 bought from Prism Shop applies immediate maxHp -4 effect identically to free pickup
    const sRelicFx = createRunState(5050, { mapId: 'map_2_canyon' });
    sRelicFx.gold = 1000;
    sRelicFx.hp = 20;
    advanceToMapClearReward(sRelicFx);
    const shopFx = sRelicFx.rewardDraft!.shop!;
    shopFx.items[1] = { kind: 'relic', id: 'RL-16', price: ECONOMY.shopRelicPrice, purchased: false };
    expect(buyShopItem(sRelicFx, 1)).toBe(true);
    expect(sRelicFx.maxHp).toBe(16);
    expect(sRelicFx.hp).toBe(16);
    assertInvariants(sRelicFx);

    // 4. Locked candidate save/load roundtrip, transmute on locked gem, and tampered-save invariant checks
    const sLock = createRunState(6060);
    sLock.gold = 500;
    placeFiveLegalCandidates(sLock);
    expect(toggleCandidateLock(sLock, 0)).toBe(true);
    const colorBefore = sLock.candidates[0]!.color;
    const tierBefore = sLock.candidates[0]!.tier;
    expect(transmuteCandidate(sLock, 0)).toBe(true);
    expect(sLock.candidates[0]!.color).not.toBe(colorBefore);
    expect(sLock.candidates[0]!.tier).toBe(tierBefore);
    expect(sLock.candidates[0]!.locked).toBe(true);
    const roundtrip = deserializeState(serializeState(sLock));
    expect(hashState(roundtrip)).toBe(hashState(sLock));
    expect(roundtrip.candidates[0]!.locked).toBe(true);

    // Tampered save checks: lock with < 5 candidates & unknown shop item ID must fail checkInvariants
    roundtrip.candidates.pop();
    expect(checkInvariants(roundtrip).some((e) => e.includes('Locked candidates'))).toBe(true);

    sRelicFx.rewardDraft!.shop!.items[0]!.id = 'RL-INVALID';
    expect(checkInvariants(sRelicFx).some((e) => e.includes('Invalid shop relic id'))).toBe(true);
  });
});
