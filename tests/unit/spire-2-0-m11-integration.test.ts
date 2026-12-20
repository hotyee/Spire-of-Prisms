import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import {
  applySculptorHexStepDamage,
  applyTerraformCard,
  assertInvariants,
  buyShopItem,
  createSpireRunState,
  createTerraformCard,
  dispatchCommand,
  expandSpireBoardToAct,
  grantCheckpointOrOverflow,
  handleSpireWaveClear,
  pickRewardRelic,
  resolveSpireCampfire,
  resolveSpireEvent,
  SPIRE2_EVENTS_BY_ID,
  SPIRE2_FLOORS_PER_ACT,
  SPIRE2_RELICS_BY_ID,
  SPIRE_FLOORS_PER_ACT,
} from '../../src/core/simulation';
import { openSpireRewardDraft } from '../../src/core/waves';
import type { Enemy, GameState } from '../../src/core/types';

function makeTestEnemy(state: GameState, opts?: { isBoss?: boolean; hp?: number }): Enemy {
  const e = spawnEnemy(state, 'SWARM', opts?.hp ?? 1000);
  if (opts?.isBoss) {
    e.isBoss = true;
    e.maxHp = opts.hp ?? 1000;
    e.hp = opts.hp ?? 1000;
  }
  return e;
}

describe('Spire 2.0 M11 Live Integration', () => {
  it('generates true 7-floor Acts in spire2Mode (21 total) while legacy stays 9 floors', () => {
    const s2 = createSpireRunState(20261101, { spire2Mode: true, schoolId: 'tinker' });
    const floors1 = new Set(s2.spire!.graph.map((n) => n.floor));
    expect(floors1.size).toBe(SPIRE2_FLOORS_PER_ACT);
    expect(Math.max(...floors1)).toBe(SPIRE2_FLOORS_PER_ACT - 1);
    expect(s2.spire!.graph.some((n) => n.floor === SPIRE2_FLOORS_PER_ACT - 1 && n.kind === 'boss')).toBe(true);

    expandSpireBoardToAct(s2, 2, 'ring');
    const floors2 = new Set(s2.spire!.graph.map((n) => n.floor));
    expect(floors2.size).toBe(SPIRE2_FLOORS_PER_ACT);

    const legacy = createSpireRunState(20261101, { spire2Mode: false, schoolId: 'tinker' });
    const legacyFloors = new Set(legacy.spire!.graph.map((n) => n.floor));
    expect(legacyFloors.size).toBe(SPIRE_FLOORS_PER_ACT);
  });

  it('draws only eligible Spire 2.0 relics in elite draft and black market shop', () => {
    const state = createSpireRunState(20261102, { spire2Mode: true, schoolId: 'mirror' });
    openSpireRewardDraft(state, 'elite');
    const opts = state.rewardDraft!.relicOptions;
    expect(opts.length).toBeGreaterThan(0);
    for (const id of opts) {
      const def = SPIRE2_RELICS_BY_ID[id];
      expect(def).toBeDefined();
      if (def!.pool === 'school') {
        expect(def!.schoolId).toBe('mirror');
      }
    }
    expect(pickRewardRelic(state, opts[0]!)).toBe(true);
    expect(state.relics).toContain(opts[0]!);

    // Shop sells Spire 2.0 relics and accepts purchase
    state.gold = 500;
    openSpireRewardDraft(state, 'shop');
    const shopRelicIdx = state.rewardDraft!.shop!.items.findIndex((it) => it.kind === 'relic');
    expect(shopRelicIdx).toBeGreaterThanOrEqual(0);
    const shopRelicId = state.rewardDraft!.shop!.items[shopRelicIdx]!.id;
    expect(SPIRE2_RELICS_BY_ID[shopRelicId]).toBeDefined();
    expect(buyShopItem(state, shopRelicIdx)).toBe(true);
    expect(state.relics).toContain(shopRelicId);
  });

  it('resolves Spire 2.0 dynamic events cleanly and satisfies invariants', () => {
    const state = createSpireRunState(20261103, { spire2Mode: true, schoolId: 'resonance' });
    state.spire!.pendingSpire2EventId = 's2e_forgotten_anvil';
    expect(SPIRE2_EVENTS_BY_ID['s2e_forgotten_anvil']).toBeDefined();
    assertInvariants(state);

    const prevGold = state.gold;
    const prevFloors = state.spire!.totalFloorsCleared;
    expect(resolveSpireEvent(state, 1)).toBe(true);
    expect(state.spire!.pendingSpire2EventId).toBeUndefined();
    expect(state.spire!.totalFloorsCleared).toBe(prevFloors + 1);
    expect(state.gold).toBe(prevGold + 35);
    expect(state.phase).toBe('SPIRE_MAP');
    assertInvariants(state);
  });

  it('supports Spire 2.0 4-pick-1 campfire including S2R-B01 heal block', () => {
    const state = createSpireRunState(20261104, { spire2Mode: true, schoolId: 'tinker' });
    state.spire!.pendingCampfire = true;
    state.relics.push('S2R-B01');
    expect(resolveSpireCampfire(state, 'rest')).toBe(false);
    expect(state.spire!.pendingCampfire).toBe(true);

    const prevGold = state.gold;
    expect(dispatchCommand(state, { type: 'RESOLVE_SPIRE_CAMPFIRE', choice: 'salvage' })).toBe(true);
    expect(state.gold).toBe(prevGold + 45);
    expect(state.spire!.pendingCampfire).toBe(false);
    expect(state.phase).toBe('SPIRE_MAP');
  });

  it('applies S2R-C05 interest and S2R-B03 wave-clear heal in handleSpireWaveClear', () => {
    const state = createSpireRunState(20261105, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C05', 'S2R-B03');
    state.gold = 100;
    state.hp = 6;
    state.maxHp = 12;
    state.waveStartHp = 8; // took 2 dmg -> not flawless
    const combatNode = state.spire!.graph.find((n) => n.kind === 'combat')!;
    state.spire!.activeNodeId = combatNode.id;

    handleSpireWaveClear(state);
    expect(state.gold).toBe(112); // +12G interest
    expect(state.hp).toBe(8); // +2 HP from S2R-B03
  });

  it('applies Terrain Core mult, pulsed hex bonus, and S2R-S01/S04 for Sculptor', () => {
    const state = createSpireRunState(20261106, { spire2Mode: true, schoolId: 'sculptor' });
    const hex = state.path[2]!;
    const hk = hexKey(hex);
    state.terrain[hk] = 'lava';
    state.terrainCoreLevel = 1;
    const e1 = makeTestEnemy(state, { hp: 2000 });
    const dmgLv1 = applySculptorHexStepDamage(state, e1, hex);

    state.terrainCoreLevel = 4;
    state.pulsedHexes = [hk];
    state.relics.push('S2R-S01', 'S2R-S04');
    const e2 = makeTestEnemy(state, { hp: 2000, isBoss: true });
    const dmgBoosted = applySculptorHexStepDamage(state, e2, hex);
    expect(dmgBoosted).toBeGreaterThan(dmgLv1 * 2);
  });

  it('fuses adjacent lava tiles into magma_core via applyTerraformCard and overflows checkpoints to terrain for Sculptor', () => {
    const state = createSpireRunState(20261107, { spire2Mode: true, schoolId: 'sculptor' });
    const a = state.path[2]!;
    const b = state.path[3]!;
    state.terrain[hexKey(a)] = 'lava';

    const card = createTerraformCard(state, 'lava');
    state.spire!.terraformHand.push(card);
    expect(applyTerraformCard(state, card.uid, b)).toBe(true);
    expect(state.fusedTerrain?.[hexKey(a)]).toBe('magma_core');
    expect(state.fusedTerrain?.[hexKey(b)]).toBe('magma_core');

    // Fill checkpoints to base cap (3) and verify overflow grants a terrain card for Sculptor
    for (let i = 0; i < 3; i++) {
      const cp = state.path[5 + i]!;
      state.tiles[hexKey(cp)] = 'checkpoint';
      state.map.checkpoints.push(cp);
    }
    const overflow = grantCheckpointOrOverflow(state);
    expect(overflow.converted).toBe(true);
    expect(overflow.card.kind).not.toBe('slate');
  });
});
