import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  assertInvariants,
  createSpireRunState,
  deserializeState,
  dispatchCommand,
  serializeState,
} from '../../src/core/simulation';

test('M4: Selecting retired event node is rejected, and legacy event saves migrate cleanly to shop', () => {
  const state = createSpireRunState(20260403);
  const f0 = state.spire!.graph.find((n) => n.floor === 0)!;
  f0.kind = 'event';

  assert.equal(dispatchCommand(state, { type: 'SELECT_SPIRE_NODE', nodeId: f0.id }), false);
  assert.equal(state.spire!.totalFloorsCleared, 0);

  // Legacy save with pendingEventId and event node is sanitized on load
  const rawSpire = state.spire as unknown as Record<string, unknown>;
  rawSpire.pendingEventId = 'shattered_obelisk';
  const saved = serializeState(state);
  const restored = deserializeState(saved);
  const restoredRaw = restored.spire as unknown as Record<string, unknown>;
  assert.equal(restoredRaw.pendingEventId, undefined);
  assert.equal(restored.spire?.graph.find((n) => n.id === f0.id)?.kind, 'shop');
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
