import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  SPIRE_EVENTS,
  SPIRE_EVENT_IDS,
  assertInvariants,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  resolveSpireEvent,
  serializeState,
} from '../../src/core/simulation';

test('M4: All 10 Astral Narrative Events execute both risky and safe choices cleanly', () => {
  assert.equal(SPIRE_EVENTS.length, 10);
  assert.equal(SPIRE_EVENT_IDS.length, 10);

  for (const evId of SPIRE_EVENT_IDS) {
    // Risky / primary choice (index 0)
    const s0 = createSpireRunState(20260401);
    s0.gold = 200;
    s0.hp = 16;
    s0.maxHp = 20;
    s0.spire!.pendingEventId = evId;
    assert.equal(resolveSpireEvent(s0, 0), true, `Event ${evId} choice 0 should succeed`);
    assert.equal(s0.spire!.pendingEventId, undefined);
    assert.equal(s0.spire!.totalFloorsCleared, 1);
    assert.equal(s0.phase, 'SPIRE_MAP');
    assertInvariants(s0);

    // Safe / fallback choice (index 1)
    const s1 = createSpireRunState(20260402);
    s1.hp = 12;
    s1.maxHp = 20;
    s1.spire!.pendingEventId = evId;
    assert.equal(resolveSpireEvent(s1, 1), true, `Event ${evId} choice 1 should succeed`);
    assert.equal(s1.spire!.pendingEventId, undefined);
    assert.equal(s1.spire!.totalFloorsCleared, 1);
    assert.equal(s1.phase, 'SPIRE_MAP');
    assertInvariants(s1);
  }
});

test('M4: Selecting event node opens pendingEventId, enforces resource guards, and survives Save/Load', () => {
  const state = createSpireRunState(20260403);
  const f0 = state.spire!.graph.find((n) => n.floor === 0)!;
  f0.kind = 'event';

  assert.equal(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id }), true);
  assert.ok(state.spire!.pendingSpire2EventId ?? state.spire!.pendingEventId, 'Event node should set pendingSpire2EventId');
  assert.equal(state.spire!.totalFloorsCleared, 0);

  // Force gold-gated event with insufficient gold -> choice 0 rejected
  state.spire!.pendingSpire2EventId = undefined;
  state.spire!.pendingEventId = 'shattered_obelisk';
  state.gold = 10;
  assert.equal(dispatchCommand(state, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: 0 }), false);
  assert.equal(state.spire!.pendingEventId, 'shattered_obelisk');

  // Save/Load round-trip preserves pendingEventId
  const saved = serializeState(state);
  const restored = deserializeState(saved);
  assert.equal(restored.spire?.pendingEventId, 'shattered_obelisk');
  assert.equal(dispatchCommand(restored, { type: 'RESOLVE_SPIRE_EVENT', choiceIndex: 1 }), true);
  assert.equal(restored.gold, 40);
  assert.equal(restored.spire?.totalFloorsCleared, 1);
  assertInvariants(restored);
});

test('M4: Spire Black Market stocks terraform & slate cards, supports purchase, and LEAVE_SPIRE_SHOP returns to SPIRE_MAP', () => {
  const state = createSpireRunState(20260404);
  state.gold = 300;
  const f0 = state.spire!.graph.find((n) => n.floor === 0)!;
  f0.kind = 'shop';

  assert.equal(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id }), true);
  assert.equal(state.phase, 'REWARD');
  const shop = state.rewardDraft?.shop;
  assert.ok(shop, 'Black market shop should be open');

  const tfIndices = shop.items
    .map((it, idx) => (it.kind === 'terraform' ? idx : -1))
    .filter((idx) => idx >= 0);
  assert.equal(tfIndices.length, 2, 'Spire Black Market should stock 2 terraform/slate cards');

  const handBefore = state.spire!.terraformHand.length;
  const goldBefore = state.gold;
  const firstIdx = tfIndices[0]!;
  const price = shop.items[firstIdx]!.price;

  assert.equal(dispatchCommand(state, { type: 'BUY_SHOP_ITEM', slotIndex: firstIdx }), true);
  assert.equal(state.gold, goldBefore - price);
  assert.equal(state.spire!.terraformHand.length, handBefore + 1);
  assert.equal(shop.items[firstIdx]!.purchased, true);

  assert.equal(dispatchCommand(state, { type: 'LEAVE_SPIRE_SHOP' }), true);
  assert.equal(state.phase, 'SPIRE_MAP');
  assert.equal(state.rewardDraft, null);
  assertInvariants(state);
});
