import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  dispatchCommand,
  expandSpireBoardToAct,
  generateSpireActGraph,
  generateTerraformChoices,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';
import { getSundialAltarSlateMult, getSundialEnemySpeedMult, getSundialSlateCooldownMult } from '../../src/core/spire2-relics';
import { getDistinctSlateHasteBonus } from '../../src/core/spire2-school-relics';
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

  it('applies S2R-S03 distinct-slate haste (+6% per unique slate, cap +36%) and S2R-B02 Endless Sundial', () => {
    const s = createSpireRunState(99, { schoolId: 'sculptor' });
    expect(getDistinctSlateHasteBonus(s)).toBe(0);
    expect(getSundialAltarSlateMult(s)).toBe(1);
    expect(getSundialSlateCooldownMult(s)).toBe(1);
    expect(getSundialEnemySpeedMult(s)).toBe(1);

    s.relics.push('S2R-S03', 'S2R-B02');
    s.slates = {
      '1,1': 'slate_repulse',
      '2,2': 'slate_repulse', // duplicate ignored
      '3,3': 'slate_vortex',
    };
    expect(getDistinctSlateHasteBonus(s)).toBeCloseTo(0.12, 5);
    expect(getSundialAltarSlateMult(s)).toBeCloseTo(1.4, 5);
    expect(getSundialSlateCooldownMult(s)).toBeCloseTo(0.8, 5);
    expect(getSundialEnemySpeedMult(s)).toBe(1.18);

    // Cap at +36% with 6+ distinct slates
    s.slates = {
      '1,1': 'slate_repulse',
      '2,2': 'slate_vortex',
      '3,3': 'slate_stasis',
      '4,4': 'slate_bend',
      '5,5': 'slate_alchemy',
      '6,6': 'slate_sniper',
      '7,7': 'slate_axis',
    };
    expect(getDistinctSlateHasteBonus(s)).toBeCloseTo(0.36, 5);
  });

  it('grants strictly 2 (Act 1) + 1 (Act 2) + 1 (Act 3) = 4 checkpoints across ALL 6 schools', () => {
    for (const schoolId of SCHOOL_IDS) {
      const s = createSpireRunState(404, { schoolId });
      const act1Count = s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
      expect(act1Count, `${schoolId} Act 1`).toBe(2);

      expect(expandSpireBoardToAct(s, 2, 'ring')).toBe(true);
      const act2Count = s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
      expect(act2Count, `${schoolId} Act 2`).toBe(3);

      expect(expandSpireBoardToAct(s, 3, 'ring')).toBe(true);
      const act3Count = s.spire!.terraformHand.filter((c) => c.kind === 'checkpoint').length;
      expect(act3Count, `${schoolId} Act 3`).toBe(4);
    }
  });

  it('never produces a checkpoint card from generateTerraformChoices across all 6 schools', () => {
    for (const schoolId of SCHOOL_IDS) {
      for (let seed = 1; seed <= 30; seed++) {
        const s = createSpireRunState(seed + 1000, { schoolId });
        const choices = generateTerraformChoices(s, 4);
        expect(choices.some((c) => c.kind === 'checkpoint')).toBe(false);
      }
    }
  });

  it('never sells a checkpoint card in Black Market shops across all 6 schools', () => {
    let shopsChecked = 0;
    for (const schoolId of SCHOOL_IDS) {
      for (let seed = 1; seed <= 15; seed++) {
        const s = createSpireRunState(seed + 2000, { schoolId });
        const sp = s.spire!;
        const shopNode = sp.graph.find((n) => n.kind === 'shop');
        if (!shopNode) continue;
        if (shopNode.floor === 0) {
          sp.currentNodeId = null;
        } else {
          const parent = sp.graph.find((n) => n.nextIds.includes(shopNode.id));
          if (!parent) continue;
          sp.currentNodeId = parent.id;
        }
        s.phase = 'SPIRE_MAP';
        expect(dispatchCommand(s, { type: 'SELECT_SPIRE_NODE', nodeId: shopNode.id })).toBe(true);
        const shopItems = s.rewardDraft?.shop?.items ?? [];
        expect(shopItems.some((item) => item.terraformCard?.kind === 'checkpoint')).toBe(false);
        shopsChecked++;
      }
    }
    expect(shopsChecked).toBeGreaterThan(0);
  });
});
