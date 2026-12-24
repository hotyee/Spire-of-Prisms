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

  it('excludes ancient_prism from non-prism_lens generic terrain drafts and keeps it in prism_lens drafts', () => {
    const tinker = createSpireRunState(3005, { schoolId: 'tinker' });
    for (let i = 0; i < 60; i++) {
      const choices = generateTerraformChoices(tinker, 3);
      for (const c of choices) {
        expect(c.kind).not.toBe('ancient_prism');
      }
    }

    const lens = createSpireRunState(3006, { schoolId: 'prism_lens' });
    let sawPrism = false;
    for (let i = 0; i < 80; i++) {
      const choices = generateTerraformChoices(lens, 3);
      if (choices.some((c) => c.kind === 'ancient_prism')) {
        sawPrism = true;
        break;
      }
    }
    expect(sawPrism).toBe(true);

    const h = hexNeighbors(lens.path[3]!).find((n) => lens.tiles[hexKey(n)] === 'empty')!;
    const k = hexKey(h);
    lens.terrain[k] = 'lava';
    lens.slates = { [k]: 'slate_vuln' };
    const prismCard = createTerraformCard(lens, 'ancient_prism');
    lens.spire!.terraformHand.push(prismCard);
    expect(applyTerraformCard(lens, prismCard.uid, h)).toBe(true);
    expect(lens.tiles[k]).toBe('ancient_prism');
    expect(lens.terrain[k]).toBeUndefined();
    expect(lens.slates[k]).toBeUndefined();
  });
});
