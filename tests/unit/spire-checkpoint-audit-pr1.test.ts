import { describe, expect, it } from 'vitest';
import { createSpireRunState, generateSpireActGraph } from '../../src/core/simulation';
import { getSundialEnemySpeedMult, getSundialTerrainMult } from '../../src/core/spire2-relics';
import { getFusedTerrainDamageMult } from '../../src/core/spire2-school-relics';
import relicsData from '../../src/data/spire-v2-relics.json';

describe('Spire checkpoint audit cleanup (PR-1)', () => {
  it('never generates checkpoint rewardKind on any combat or elite node across Acts 1-3', () => {
    for (const act of [1, 2, 3] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        const graph = generateSpireActGraph(seed, act, 0, 7);
        for (const node of graph) {
          expect(node.rewardKind).not.toBe('checkpoint');
        }
      }
    }
  });

  it('has no relic description referencing old checkpoint caps', () => {
    for (const relic of relicsData.relics) {
      expect(relic.description).not.toContain('中繼點上限');
    }
  });

  it('applies S2R-S03 Resonance Notch (+20% per fused hex, cap +80%) and S2R-B02 Endless Sundial (+35% / +18% spd)', () => {
    const s = createSpireRunState(99, { schoolId: 'sculptor' });
    expect(getFusedTerrainDamageMult(s)).toBe(1);
    expect(getSundialTerrainMult(s)).toBe(1);
    expect(getSundialEnemySpeedMult(s)).toBe(1);

    s.relics.push('S2R-S03', 'S2R-B02');
    s.fusedTerrain = { '1,1': 'magma_core', '2,2': 'steam_vent' };
    expect(getFusedTerrainDamageMult(s)).toBeCloseTo(1.4, 5);
    expect(getSundialTerrainMult(s)).toBe(1.35);
    expect(getSundialEnemySpeedMult(s)).toBe(1.18);

    // Cap at +80% (1.8x) with 5+ fused hexes
    s.fusedTerrain = {
      '1,1': 'magma_core',
      '2,2': 'steam_vent',
      '3,3': 'stasis_bog',
      '4,4': 'magma_core',
      '5,5': 'steam_vent',
    };
    expect(getFusedTerrainDamageMult(s)).toBe(1.8);
  });
});
