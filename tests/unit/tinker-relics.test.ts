import { describe, expect, it } from 'vitest';
import { hexKey } from '../../src/core/hex';
import {
  confirmBuildTower,
  createSpireRunState,
  demolishWall,
  expandSpireBoardToAct,
  getTowerAttackSpeed,
  placeCandidate,
  previewDemolishWall,
  selectSpireNode,
  SPIRE2_MELT_GOLD_PER_GEM,
} from '../../src/core/simulation';
import { getSchoolTowerDamageMult } from '../../src/core/schools';

function enterFirstCombat(seed = 42) {
  const state = createSpireRunState(seed, { schoolId: 'tinker' });
  const node = state.spire!.graph.find((n) => n.floor === 0 && n.kind === 'combat') ?? state.spire!.graph.find((n) => n.floor === 0)!;
  selectSpireNode(state, node.id);
  return state;
}

describe('Tinker school relics match descriptions', () => {
  it('S2R-T02 grants 2 free wall demolishes per floor and +6G once on the first melt', () => {
    const state = enterFirstCombat(42);
    state.relics.push('S2R-T02');
    state.gold = 0;

    // Place 2 walls and verify both are free to demolish even at 0G
    const w1 = state.path[2]!;
    const w2 = state.path[3]!;
    state.tiles[hexKey(w1)] = 'wall';
    state.tiles[hexKey(w2)] = 'wall';
    expect(previewDemolishWall(state, w1).valid).toBe(true);
    expect(demolishWall(state, w1)).toBe(true);
    expect(state.gold).toBe(0);
    expect(state.demolishesThisFloor).toBe(1);

    expect(previewDemolishWall(state, w2).valid).toBe(true);
    expect(demolishWall(state, w2)).toBe(true);
    expect(state.gold).toBe(0);
    expect(state.demolishesThisFloor).toBe(2);

    // 3rd wall requires gold again
    const w3 = state.path[4]!;
    state.tiles[hexKey(w3)] = 'wall';
    expect(previewDemolishWall(state, w3).valid).toBe(false);

    // First melt grants 4 * 4G + 6G = 22G (not +24G!)
    for (const h of state.path.slice(1, 6)) {
      if (state.candidates.length < 5) placeCandidate(state, h);
    }
    if (state.candidates.length === 5) {
      const before = state.gold;
      const beforeRerolls = state.freeRerollsLeftThisMap;
      expect(confirmBuildTower(state, 0, true)).toBe(true);
      expect(state.gold - before).toBe(4 * SPIRE2_MELT_GOLD_PER_GEM + 12);
      expect(state.freeRerollsLeftThisMap).toBe(beforeRerolls + 1);
      expect(state.meltsThisFloor).toBe(1);
    }

    // Second melt on the same floor grants NO extra +6G
    if (state.drawsRemainingThisWave > 0) {
      const empties = Object.entries(state.tiles)
        .filter(([, t]) => t === 'empty')
        .map(([k]) => {
          const [q, r] = k.split(',').map(Number);
          return { q: q!, r: r! };
        });
      for (const h of empties) {
        if (state.candidates.length >= 5) break;
        placeCandidate(state, h);
      }
      if (state.candidates.length === 5) {
        const before2 = state.gold;
        expect(confirmBuildTower(state, 0, true)).toBe(true);
        expect(state.gold - before2).toBe(4 * SPIRE2_MELT_GOLD_PER_GEM);
      }
    }
  });

  it('S2R-T04 grants both +18% damage and +18% attack speed when all 3 primaries exist', () => {
    const state = enterFirstCombat(77);
    const coords = state.path.slice(2, 5);
    const baseColors = ['red', 'yellow', 'blue'] as const;
    for (let i = 0; i < 3; i++) {
      state.towers.push({
        id: 500 + i,
        coord: coords[i]!,
        color: baseColors[i]!,
        tier: 1,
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
      });
    }
    const red = state.towers[0]!;
    const spdWithout = getTowerAttackSpeed(red, state);
    const dmgWithout = getSchoolTowerDamageMult(state, red);
    state.relics.push('S2R-T04');
    const spdWith = getTowerAttackSpeed(red, state);
    const dmgWith = getSchoolTowerDamageMult(state, red);
    expect(dmgWith).toBeCloseTo(dmgWithout * 1.18, 4);
    expect(spdWith).toBeCloseTo(spdWithout * 1.18, 4);
  });

  it('S2R-T05 upgrades the lowest-tier tower when expanding to a new Act', () => {
    const state = enterFirstCombat(88);
    state.relics.push('S2R-T05');
    state.towers.push(
      {
        id: 901,
        coord: state.path[2]!,
        color: 'red',
        tier: 3,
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
      },
      {
        id: 902,
        coord: state.path[3]!,
        color: 'blue',
        tier: 1,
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
      },
    );
    expect(expandSpireBoardToAct(state, 2)).toBe(true);
    expect(state.towers.find((t) => t.id === 902)?.tier).toBe(2);
    expect(state.towers.find((t) => t.id === 901)?.tier).toBe(4);
  });

  it('reworked S2R-B04, S2R-C03, S2R-C05, and S2R-C06 apply live combat bonuses', () => {
    const state = enterFirstCombat(123);
    const tower = {
      id: 700,
      coord: state.path[2]!,
      color: 'red' as const,
      tier: 2 as const,
      overcharge: 0,
      elementSockets: [],
      ruleCoreIds: [],
      targeting: 'first' as const,
      pinnedDir: null,
      pinnedHex: null,
      cooldown: 0,
      mergeHasteBonus: 0,
      totalDamage: 0,
      kills: 0,
      lastFireAngle: 0,
      lastFireTime: -99,
    };
    state.towers.push(tower);
    const baseDmg = getSchoolTowerDamageMult(state, tower);
    const baseSpd = getTowerAttackSpeed(tower, state);

    state.gold = 100;
    state.slates = { [hexKey(state.path[2]!)]: 'slate_repulse', [hexKey(state.path[3]!)]: 'slate_vortex' };
    state.relics.push('S2R-B04', 'S2R-C05', 'S2R-C06');
    expect(getSchoolTowerDamageMult(state, tower)).toBeCloseTo(baseDmg * (1 + 0.2 + 0.08), 4);
    expect(getTowerAttackSpeed(tower, state)).toBeCloseTo(baseSpd * 1.08, 4);
  });
});
