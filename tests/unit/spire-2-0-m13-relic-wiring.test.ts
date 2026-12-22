import { describe, expect, it } from 'vitest';
import { spawnEnemy } from '../../src/core/combat';
import { hexKey } from '../../src/core/hex';
import {
  applySculptorHexStepDamage,
  confirmBuildTower,
  createSpireRunState,
  drawSpireExpansionOptions,
  expandSpireBoardToAct,
  getSchoolTowerDamageMult,
  handleSpireWaveClear,
} from '../../src/core/simulation';
import type { Tower } from '../../src/core/types';

function makeTower(id: number, color: Tower['color'], tier: Tower['tier'], q = 5, r = 5): Tower {
  return {
    id,
    coord: { q, r },
    color,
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
  };
}

describe('Spire 2.0 M13 Live Relic & Checkpoint Potency Wiring', () => {
  it('applies S2R-B02 (+15% speed, +35% trap dmg) and S2R-B04 (+12 armor) in live spawnEnemy & trap step', () => {
    const base = createSpireRunState(20261301, { spire2Mode: true, schoolId: 'sculptor' });
    const eBase = spawnEnemy(base, 'SWARM', 1000);
    const hex = base.path[2]!;
    base.terrain[hexKey(hex)] = 'lava';
    const baseTrap = applySculptorHexStepDamage(base, eBase, hex);

    const boosted = createSpireRunState(20261301, { spire2Mode: true, schoolId: 'sculptor' });
    boosted.relics.push('S2R-B02', 'S2R-B04');
    const eBoost = spawnEnemy(boosted, 'SWARM', 1000);
    expect(eBoost.baseSpeed).toBeCloseTo(eBase.baseSpeed * 1.18, 5);
    expect(eBoost.baseArmor).toBe(eBase.baseArmor + 12);

    boosted.terrain[hexKey(hex)] = 'lava';
    const boostedTrap = applySculptorHexStepDamage(boosted, eBoost, hex);
    expect(boostedTrap).toBeGreaterThan(baseTrap);
    expect(boostedTrap).toBe(Math.round(baseTrap * 1.35));
  });

  it('applies S2R-C03 (4 expansion options), S2R-C09 (+15G extra flawless), and S2R-T05 (upgrade lowest tier)', () => {
    const state = createSpireRunState(20261302, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-C03', 'S2R-C09', 'S2R-T05');
    expect(drawSpireExpansionOptions(state.seed, 1, state.spire!.shapeCells, 4).length).toBe(4);

    const low = makeTower(901, 'red', 1, 4, 4);
    const high = makeTower(902, 'blue', 3, 5, 4);
    state.towers.push(low, high);
    state.gold = 50;
    state.waveStartHp = state.hp; // flawless
    const combatNode = state.spire!.graph.find((n) => n.kind === 'combat')!;
    state.spire!.activeNodeId = combatNode.id;

    handleSpireWaveClear(state);
    expect(state.gold).toBe(80); // +15G flawless + 15G S2R-C09
    expect(low.tier).toBe(1); // S2R-T05 only triggers on new Act expansion
    expect(expandSpireBoardToAct(state, 2)).toBe(true);
    expect(low.tier).toBe(2);
    expect(high.tier).toBe(4);
  });

  it('applies S2R-T01 (+8% per checkpoint) and S2R-T04 (+12% with 3 primaries) in getSchoolTowerDamageMult', () => {
    const state = createSpireRunState(20261303, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-T01', 'S2R-T04');
    const tR = makeTower(1, 'red', 1, 4, 4);
    const tY = makeTower(2, 'yellow', 1, 5, 4);
    const tB = makeTower(3, 'blue', 1, 6, 4);
    state.towers.push(tR, tY, tB);
    state.map.checkpoints.push(state.path[2]!, state.path[3]!);

    expect(getSchoolTowerDamageMult(state, tR)).toBeCloseTo(1.16 * 1.12, 4);
  });

  it('applies S2R-T02 (+6G melt bonus) in confirmBuildTower', () => {
    const state = createSpireRunState(20261304, { spire2Mode: true, schoolId: 'tinker' });
    state.relics.push('S2R-T02');
    state.phase = 'PLACE_5';
    state.gold = 20;
    state.candidates = [0, 1, 2, 3, 4].map((i) => ({
      index: i,
      coord: state.path[2 + i]!,
      color: 'red',
      tier: 1,
      locked: false,
    }));
    expect(confirmBuildTower(state, 0, true)).toBe(true);
    // 4 melted gems * 4G + 12G S2R-T02 = +28G
    expect(state.gold).toBe(48);
  });
});
