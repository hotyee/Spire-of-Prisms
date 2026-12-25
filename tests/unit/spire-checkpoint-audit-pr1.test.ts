import { describe, expect, it } from 'vitest';
import {
  createSpireRunState,
  dispatchCommand,
  expandSpireBoardToAct,
  generateSpireActGraph,
  generateTerraformChoices,
} from '../../src/core/simulation';
import { SCHOOL_IDS } from '../../src/core/schools';
import { SPIRE2_EVENTS, resolveSpire2EventChoice } from '../../src/core/spire2-events';
import { SPIRE_EVENTS, resolveSpireEvent } from '../../src/core/spire-events';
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

  it('never grants or clones checkpoint cards/charges from any Spire 2.0 or legacy event choice', () => {
    const countCharges = (hand: ReadonlyArray<{ kind: string; charges?: number }>) =>
      hand.filter((c) => c.kind === 'checkpoint').reduce((sum, c) => sum + (c.charges ?? 1), 0);

    for (const schoolId of ['tinker', 'sculptor'] as const) {
      for (const ev of SPIRE2_EVENTS) {
        for (const choiceIdx of [0, 1]) {
          for (let seed = 3001; seed <= 3006; seed++) {
            const s = createSpireRunState(seed, { schoolId });
            s.gold = 500;
            s.hp = s.maxHp;
            const before = countCharges(s.spire!.terraformHand);
            s.spire!.pendingSpire2EventId = ev.id;
            resolveSpire2EventChoice(s, ev.id, choiceIdx);
            const after = countCharges(s.spire!.terraformHand);
            expect(after, `SPIRE2 event ${ev.id}[${choiceIdx}] (${schoolId}, seed ${seed})`).toBe(before);
          }
        }
      }

      for (const ev of SPIRE_EVENTS) {
        for (let ci = 0; ci < ev.choices.length; ci++) {
          const s = createSpireRunState(3002, { schoolId });
          s.gold = 500;
          s.hp = s.maxHp;
          const before = countCharges(s.spire!.terraformHand);
          s.spire!.pendingEventId = ev.id;
          resolveSpireEvent(s, ci);
          const after = countCharges(s.spire!.terraformHand);
          expect(after, `legacy event ${ev.id}[${ci}] (${schoolId})`).toBe(before);
        }
      }
    }
  });

  it('blocks market copy/upgrade and campfire copy/upgrade on checkpoint cards', async () => {
    const {
      copyTerraformCardInMarket,
      upgradeTerraformCardInMarket,
      resolveSpire2Campfire,
    } = await import('../../src/core/spire2-events');
    const countCharges = (hand: ReadonlyArray<{ kind: string; charges?: number }>) =>
      hand.filter((c) => c.kind === 'checkpoint').reduce((sum, c) => sum + (c.charges ?? 1), 0);

    // Market copy & upgrade reject checkpoint UID
    const s = createSpireRunState(4001, { schoolId: 'tinker' });
    s.gold = 500;
    const cp = s.spire!.terraformHand.find((c) => c.kind === 'checkpoint')!;
    expect(copyTerraformCardInMarket(s, cp.uid)).toBe(false);
    expect(upgradeTerraformCardInMarket(s, cp.uid)).toBe(false);
    expect(countCharges(s.spire!.terraformHand)).toBe(2);

    // Campfire with [checkpoint, checkpoint, slate] upgrades/copies the slate, never the checkpoint
    const slate = s.spire!.terraformHand.find((c) => c.kind === 'slate')!;
    expect(resolveSpire2Campfire(s, 'upgrade')).toBe(true);
    expect(slate.charges).toBe(2);
    expect(countCharges(s.spire!.terraformHand)).toBe(2);
    expect(resolveSpire2Campfire(s, 'copy')).toBe(true);
    expect(countCharges(s.spire!.terraformHand)).toBe(2);

    // Campfire with ONLY [checkpoint] falls back to slate on upgrade and rejects copy
    s.spire!.terraformHand = [cp];
    expect(resolveSpire2Campfire(s, 'copy')).toBe(false);
    expect(resolveSpire2Campfire(s, 'upgrade')).toBe(true);
    expect(countCharges(s.spire!.terraformHand)).toBe(1);
    expect(s.spire!.terraformHand.some((c) => c.kind === 'slate')).toBe(true);
  });
});
