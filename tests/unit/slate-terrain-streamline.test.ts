import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { axialToUnitPixel, hexKey, hexNeighbors } from '../../src/core/hex';
import {
  FIXED_DT,
  applyTerraformCard,
  assertInvariants,
  canPlaceTerraformCard,
  createSpireRunState,
  createTerraformCard,
  generateTerraformChoices,
  getTowerBaseDamage,
  getTowerEffectiveRange,
  stepSimulation,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function makeBasicTower(id: number, coord: { q: number; r: number }): Tower {
  return {
    id,
    coord,
    color: 'red',
    tier: 3,
    overcharge: 0,
    elementSockets: [],
    awakeningId: null,
    masteryLevel: 0,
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
  };
}

describe('Slate & Terrain Streamline', () => {
  it('drafts 100% spatial slates with no duplicates across all schools', () => {
    const tinker = createSpireRunState(3001, { schoolId: 'tinker' });
    for (let i = 0; i < 60; i++) {
      const choices = generateTerraformChoices(tinker, 3);
      expect(choices.length).toBeGreaterThan(0);
      const ids = new Set<string>();
      for (const c of choices) {
        expect(c.kind).toBe('slate');
        expect(c.slateId).toBeTruthy();
        expect(ids.has(c.slateId!)).toBe(false);
        ids.add(c.slateId!);
      }
    }

    const sculptor = createSpireRunState(3002, { schoolId: 'sculptor' });
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const choices = generateTerraformChoices(sculptor, 3);
      expect(choices.length).toBeGreaterThan(0);
      const ids = new Set<string>();
      for (const c of choices) {
        expect(c.kind).toBe('slate');
        expect(c.slateId).toBeTruthy();
        expect(ids.has(c.slateId!)).toBe(false);
        ids.add(c.slateId!);
        seen.add(c.slateId!);
      }
    }
    expect(seen.has('slate_repulse')).toBe(true);
    expect(seen.has('slate_vortex')).toBe(true);
    expect(seen.has('slate_axis')).toBe(true);
  });

  it('allows plateau card to elevate an existing tower directly and preserves tower/slate while rejecting re-elevation', () => {
    const state = createSpireRunState(3003, { schoolId: 'tinker' });
    const coord = state.path[3]!;
    const k = hexKey(coord);
    const tower = makeBasicTower(99, coord);
    state.tiles[k] = 'tower';
    state.towers.push(tower);
    state.slates = { [k]: 'slate_sniper' };
    state.phase = 'PREP';

    const baseDmg = getTowerBaseDamage(tower, state);
    const baseRange = getTowerEffectiveRange(tower, state);

    const platCard = createTerraformCard(state, 'plateau');
    state.spire!.terraformHand.push(platCard);
    expect(canPlaceTerraformCard(state, platCard.uid, coord).valid).toBe(true);
    expect(applyTerraformCard(state, platCard.uid, coord)).toBe(true);

    expect(state.tiles[k]).toBe('tower');
    expect(state.elevation[k]).toBe(1);
    expect(state.slates[k]).toBe('slate_sniper');
    expect(getTowerEffectiveRange(tower, state)).toBe(baseRange + 1);
    expect(getTowerBaseDamage(tower, state)).toBeGreaterThan(baseDmg * 1.09);

    // Reject elevating an already-elevated tower
    expect(canPlaceTerraformCard(state, platCard.uid, coord).valid).toBe(false);
    assertInvariants(state);
  });

  it('makes slate_stasis zero-damage: extends active soft-debuffs on entry and freezes decay without freezing stun/freeze', () => {
    const state = createSpireRunState(3004, { schoolId: 'tinker' });
    const pHex = state.path[2]!;
    const nextHex = state.path[3]!;
    const stasisCard = createTerraformCard(state, 'slate', { slateId: 'slate_stasis' });
    state.spire!.terraformHand.push(stasisCard);
    expect(applyTerraformCard(state, stasisCard.uid, pHex)).toBe(true);

    state.phase = 'COMBAT';
    const px = axialToUnitPixel(pHex);
    const e = spawnEnemy(state, 'GRUNT', 600, {
      x: px.x,
      y: px.y,
      path: [pHex, nextHex],
      pathIndex: 1,
      progress: 0,
      currentHex: pHex,
    });
    e.vulnRemaining = 2.0;
    e.stunRemaining = 1.0;

    const hpBefore = e.hp;
    stepSimulation(state, FIXED_DT);
    expect(e.hp).toBe(hpBefore);
    // Entry extends active soft-debuff by +2.0s (capped at 6.0s) and freezes decay on hex
    expect(e.vulnRemaining).toBeGreaterThanOrEqual(3.9);
    expect((e.stasisExtendCd ?? 0)).toBeGreaterThan(3.0);
    // Hard CC (stun/freeze) continues ticking down to avoid permanent softlock
    expect(e.stunRemaining).toBeLessThan(1.0);
  });

  it('no longer deals hidden cross-terrain reaction damage adjacent to plateau or ancient_prism', () => {
    const s1 = createSpireRunState(3005, { schoolId: 'tinker' });
    const h0 = s1.path[2]!;
    const h1 = s1.path[3]!;
    const h2 = s1.path[4]!;
    const adjPlateau = hexNeighbors(h1).find((n) => s1.tiles[hexKey(n)] === 'empty' && hexKey(n) !== hexKey(h0))!;
    s1.tiles[hexKey(adjPlateau)] = 'plateau';
    s1.elevation[hexKey(adjPlateau)] = 1;
    s1.phase = 'COMBAT';
    const px0 = axialToUnitPixel(h0);
    const e1 = spawnEnemy(s1, 'JUGGER', 1000, {
      x: px0.x,
      y: px0.y,
      path: [h0, h1, h2],
      pathIndex: 1,
      progress: 0,
      currentHex: h0,
    });
    e1.chillRemaining = 3.0;
    e1.chillRatio = 0.4;
    for (let i = 0; i < 180 && !(e1.currentHex.q === h1.q && e1.currentHex.r === h1.r); i++) {
      stepSimulation(s1, FIXED_DT);
    }
    expect(e1.currentHex).toEqual(h1);
    expect(e1.hp).toBe(1000);

    const s2 = createSpireRunState(3006, { schoolId: 'tinker' });
    const b0 = s2.path[2]!;
    const b1 = s2.path[3]!;
    const b2 = s2.path[4]!;
    const adjPrism = hexNeighbors(b1).find((n) => s2.tiles[hexKey(n)] === 'empty' && hexKey(n) !== hexKey(b0))!;
    s2.tiles[hexKey(adjPrism)] = 'ancient_prism';
    s2.restoredPrisms.push(hexKey(adjPrism));
    s2.phase = 'COMBAT';
    const bpx0 = axialToUnitPixel(b0);
    const bpx1 = axialToUnitPixel(b1);
    const eMain = spawnEnemy(s2, 'JUGGER', 1000, {
      x: bpx0.x,
      y: bpx0.y,
      path: [b0, b1, b2],
      pathIndex: 1,
      progress: 0,
      currentHex: b0,
    });
    eMain.vulnRemaining = 3.0;
    const eNearby = spawnEnemy(s2, 'GRUNT', 500, {
      x: bpx1.x,
      y: bpx1.y,
      path: [b1, b2, s2.path[5]!],
      pathIndex: 1,
      progress: 0,
      currentHex: b1,
    });
    for (let i = 0; i < 180 && !(eMain.currentHex.q === b1.q && eMain.currentHex.r === b1.r); i++) {
      stepSimulation(s2, FIXED_DT);
    }
    expect(eMain.currentHex).toEqual(b1);
    expect(eMain.hp).toBe(1000);
    expect(eNearby.hp).toBe(500);
  });
});
