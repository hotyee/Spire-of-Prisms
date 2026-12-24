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
  it('excludes vein, chasm, and slate_rift_amp from non-Sculptor drafts and excludes plateau/chasm from Sculptor drafts', () => {
    const tinker = createSpireRunState(3001, { schoolId: 'tinker' });
    for (let i = 0; i < 60; i++) {
      const choices = generateTerraformChoices(tinker, 3);
      for (const c of choices) {
        expect(c.kind).not.toBe('vein');
        expect(c.kind).not.toBe('chasm');
        if (c.kind === 'slate') {
          expect(c.slateId).not.toBe('slate_rift_amp');
        }
      }
    }

    const sculptor = createSpireRunState(3002, { schoolId: 'sculptor' });
    let sawRiftAmp = false;
    for (let i = 0; i < 80; i++) {
      const choices = generateTerraformChoices(sculptor, 3);
      for (const c of choices) {
        expect(c.kind).not.toBe('vein');
        expect(c.kind).not.toBe('chasm');
        expect(c.kind).not.toBe('plateau');
        expect(c.kind).not.toBe('ancient_prism');
        if (c.kind === 'slate' && c.slateId === 'slate_rift_amp') sawRiftAmp = true;
      }
    }
    expect(sawRiftAmp).toBe(true);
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

  it('makes slate_catalyze self-sufficient: applies 2 poison stacks when unpoisoned, then detonates 40% + refreshes', () => {
    const state = createSpireRunState(3004, { schoolId: 'tinker' });
    const pHex = state.path[2]!;
    const nextHex = state.path[3]!;
    const catCard = createTerraformCard(state, 'slate', { slateId: 'slate_catalyze' });
    state.spire!.terraformHand.push(catCard);
    expect(applyTerraformCard(state, catCard.uid, pHex)).toBe(true);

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
    expect(e.poisonStacks).toHaveLength(0);

    stepSimulation(state, FIXED_DT);
    expect(e.poisonStacks).toHaveLength(2);
    expect((e.slateCatalyzeCd ?? 0)).toBeGreaterThan(2.0);

    // Once CD expires, stepping on catalyze detonates 40% remaining poison and adds 1 refresh stack
    e.slateCatalyzeCd = 0;
    const hpBefore = e.hp;
    const stacksBefore = e.poisonStacks.length;
    stepSimulation(state, FIXED_DT);
    expect(e.hp).toBeLessThan(hpBefore - 15);
    expect(e.poisonStacks.length).toBe(stacksBefore + 1);
  });

  it('triggers cryo_shatter and astral_chain when enemies step adjacent to plateau or ancient_prism', () => {
    // 1. cryo_shatter via adjacent plateau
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
    // Step until enemy crosses into h1
    for (let i = 0; i < 180 && !(e1.currentHex.q === h1.q && e1.currentHex.r === h1.r); i++) {
      stepSimulation(s1, FIXED_DT);
    }
    expect(e1.currentHex).toEqual(h1);
    expect(e1.hp).toBeLessThanOrEqual(950); // cryo_shatter deals 5% maxHp (50) true damage

    // 2. astral_chain via adjacent ancient_prism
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
    expect(eMain.hp).toBeLessThan(1000); // astral_chain deals 3% maxHp (30) * vuln
    expect(eNearby.hp).toBeLessThan(500); // chained onto nearby enemy
  });
});
